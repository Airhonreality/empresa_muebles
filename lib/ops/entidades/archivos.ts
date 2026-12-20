// lib/ops/entidades/archivos.ts
// Operación MCP para subir un archivo a R2 y devolver su URL pública. La URL se usa después en otra operación que
// guarda el archivo (portafolio, renders, comprobantes, fichas de artefacto...). Es una acción directa, sin propuesta:
// subir no cambia ningún dato del negocio hasta que otra operación use la URL.
//
// Permiso por destino: cada destino exige el mismo permiso que la acción del ERP que guarda ese archivo. Quien no puede
// guardar un render no puede subir su imagen por esta vía. El formato se decide por el contenido (lib/archivos/subida.ts),
// nunca por el nombre ni por el tipo que declara quien llama, y cada destino acepta solo sus formatos. La carpeta no la
// elige el modelo: sale del destino.
import { z } from 'zod'
import type { Permiso } from '../../auth/permisos'
import {
  FORMATOS_BASE,
  FORMATOS_PLANOS,
  LIMITE_BASE64_CARACTERES,
  LIMITE_BYTES_SUBIDA_MCP,
  TIPOS_ARCHIVO,
  type TipoArchivo,
  decodificarBase64Canonico,
  identificarArchivo,
  listarFormatos,
  nombreSeguro,
} from '../../archivos/subida'
import {
  PREFIJO_CATALOGO_ACABADO_FOTO,
  PREFIJO_CATALOGO_FICHA_TECNICA,
  PREFIJO_CATALOGO_PRODUCTO_IMAGEN,
  PREFIJO_COTIZADOR_ARTEFACTO_ARCHIVOS,
  PREFIJO_COTIZADOR_ARTEFACTO_FOTOS,
  PREFIJO_COTIZADOR_ESPACIO_DISENIO,
  PREFIJO_COTIZADOR_ESPACIO_FOTOS,
  PREFIJO_COTIZADOR_ESPACIO_REFERENCIA,
  PREFIJO_COTIZADOR_ITEM_IMAGEN,
  PREFIJO_FINANZAS_COMPROBANTES,
  PREFIJO_PORTAFOLIO_FICHA,
  PREFIJO_PORTAFOLIO_RENDERS,
} from '../../r2/prefijos'
import { definir } from '../definir'
import { tienePermiso } from '../autorizar'
import { ConfiguracionInvalida, EntradaInvalida, NoAutorizado } from '../errores'

interface DestinoArchivo {
  /** Carpeta de R2 que usa el ERP para este uso. Las URLs ya guardadas apuntan ahí: no se cambia. */
  prefijo: string
  /** Permiso de la acción del ERP que guarda este archivo. */
  permiso: Permiso
  /** Para qué sirve, en español, para el modelo. */
  uso: string
  /** Formatos que acepta este destino. */
  formatos: readonly TipoArchivo[]
}

/** Destinos que el MCP puede usar. La clave es lo que escribe el modelo; nunca una carpeta libre. */
export const DESTINOS_ARCHIVO = {
  espacio_foto: { prefijo: PREFIJO_COTIZADOR_ESPACIO_FOTOS, permiso: 'proyectos:escribir', uso: 'foto real del espacio, tomada en visita', formatos: FORMATOS_BASE },
  espacio_diseno: { prefijo: PREFIJO_COTIZADOR_ESPACIO_DISENIO, permiso: 'proyectos:escribir', uso: 'render o boceto de diseño del espacio', formatos: FORMATOS_BASE },
  espacio_referencia: { prefijo: PREFIJO_COTIZADOR_ESPACIO_REFERENCIA, permiso: 'proyectos:escribir', uso: 'referencia visual del cliente para el espacio', formatos: FORMATOS_BASE },
  artefacto_foto: { prefijo: PREFIJO_COTIZADOR_ARTEFACTO_FOTOS, permiso: 'proyectos:escribir', uso: 'foto de un artefacto (mueble o pieza) del espacio', formatos: FORMATOS_BASE },
  artefacto_archivo: {
    prefijo: PREFIJO_COTIZADOR_ARTEFACTO_ARCHIVOS,
    permiso: 'proyectos:escribir',
    uso: 'ficha técnica o plano de un artefacto (PDF, planos DWG o DXF, documentos de Word o Excel, o ZIP)',
    formatos: [...FORMATOS_BASE, ...FORMATOS_PLANOS],
  },
  item_imagen: { prefijo: PREFIJO_COTIZADOR_ITEM_IMAGEN, permiso: 'proyectos:escribir', uso: 'imagen de una partida del cotizador', formatos: FORMATOS_BASE },
  producto_imagen: { prefijo: PREFIJO_CATALOGO_PRODUCTO_IMAGEN, permiso: 'catalogo:escribir', uso: 'imagen o foto de un producto del catálogo', formatos: FORMATOS_BASE },
  producto_ficha_tecnica: { prefijo: PREFIJO_CATALOGO_FICHA_TECNICA, permiso: 'catalogo:escribir', uso: 'ficha técnica de un producto (PDF u otro documento)', formatos: FORMATOS_BASE },
  acabado_foto: { prefijo: PREFIJO_CATALOGO_ACABADO_FOTO, permiso: 'tienda:escribir', uso: 'muestra de un acabado del catálogo', formatos: FORMATOS_BASE },
  portafolio_imagen: { prefijo: PREFIJO_PORTAFOLIO_FICHA, permiso: 'marketing:escribir', uso: 'imagen de portada o de galería de un proyecto del portafolio', formatos: FORMATOS_BASE },
  render_imagen: { prefijo: PREFIJO_PORTAFOLIO_RENDERS, permiso: 'marketing:escribir', uso: 'render conceptual de la galería del portafolio', formatos: FORMATOS_BASE },
  comprobante_financiero: { prefijo: PREFIJO_FINANZAS_COMPROBANTES, permiso: 'finanzas:escribir', uso: 'soporte o comprobante de un movimiento financiero', formatos: FORMATOS_BASE },
} as const satisfies Record<string, DestinoArchivo>

type ClaveDestino = keyof typeof DESTINOS_ARCHIVO
const CLAVES_DESTINO = Object.keys(DESTINOS_ARCHIVO) as [ClaveDestino, ...ClaveDestino[]]

const FORMATOS_DESCRIPCION = `${listarFormatos(FORMATOS_BASE)} en todos los destinos; en fichas de artefacto, también ${listarFormatos(FORMATOS_PLANOS)}`
const LIMITE_MB = LIMITE_BYTES_SUBIDA_MCP / 1024 / 1024

export const archivosSubir = definir({
  nombre: 'archivos.subir',
  dominio: 'archivos',
  descripcion:
    `Sube un archivo a R2 y devuelve su URL pública en el campo url. Formatos: ${FORMATOS_DESCRIPCION}. Máximo ${LIMITE_MB} MB. ` +
    'El contenido va en base64 estándar, sin prefijo data:. El formato se decide por el contenido, no por el nombre. ' +
    'Las imágenes se guardan optimizadas en WebP. Usa la URL en la operación que guarda el archivo (por ejemplo marketing.render_crear). ' +
    `Destinos: ${Object.entries(DESTINOS_ARCHIVO).map(([clave, d]) => `${clave} (${d.uso})`).join('; ')}. ` +
    'Cada destino exige el permiso de su área; sin él, la subida se rechaza.',
  permiso: 'erp:acceso',
  superficies: ['mcp'],
  tipo: 'accion',
  entrada: z.object({
    destino: z.enum(CLAVES_DESTINO).describe('Uso del archivo. Define la carpeta, el permiso que se exigen y los formatos que acepta.'),
    nombre: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .describe(
        'Nombre original del archivo, con su extensión. Solo se conservan letras, números, guion y guion bajo. ' +
          'Para ZIP, DOC o XLS, la extensión (.docx, .xlsx, .zip, .doc, .xls) debe coincidir con el contenido.',
      ),
    contenidoBase64: z
      .string()
      .min(1)
      .max(LIMITE_BASE64_CARACTERES)
      .describe(`Contenido del archivo en base64 estándar, sin prefijo data:. Máximo ${LIMITE_MB} MB decodificado.`),
  }),
  salida: z.object({
    url: z.url().max(500),
    tipo: z.enum(TIPOS_ARCHIVO),
    bytes: z.number().int().positive(),
  }),
  async ejecutar(entrada, ctx) {
    const destino = DESTINOS_ARCHIVO[entrada.destino]
    if (!tienePermiso(ctx.usuario, destino.permiso)) throw new NoAutorizado(destino.permiso)
    if (!ctx.archivos) throw new ConfiguracionInvalida('archivos.subir: no hay almacén de archivos configurado; la subida no se ejecuta')
    const decodificado = decodificarBase64Canonico(entrada.contenidoBase64)
    if (!decodificado.ok) throw new EntradaInvalida(decodificado.motivo)
    const identificado = identificarArchivo(decodificado.bytes, entrada.nombre)
    if (!identificado.ok) throw new EntradaInvalida(identificado.motivo)
    const formato = identificado.formato
    if (!destino.formatos.includes(formato.tipo)) {
      throw new EntradaInvalida(`Este destino solo admite ${listarFormatos(destino.formatos)}. El contenido es ${formato.tipo.toUpperCase()}.`)
    }
    const url = await ctx.archivos.persistir({
      rawBuffer: decodificado.bytes,
      mime: formato.mime,
      prefix: destino.prefijo,
      fileName: nombreSeguro(entrada.nombre, formato.extension),
    })
    return { url, tipo: formato.tipo, bytes: decodificado.bytes.length }
  },
})

export const DOMINIO_ARCHIVOS: Readonly<Record<string, { nombre: string; descripcion: string }>> = {
  archivos: {
    nombre: 'Archivos',
    descripcion: `Subir archivos a R2 (${FORMATOS_DESCRIPCION}; máximo ${LIMITE_MB} MB). Devuelve la URL para usarla en la operación que guarda el archivo.`,
  },
}

export const OPERACIONES_ARCHIVOS = [archivosSubir] as const
