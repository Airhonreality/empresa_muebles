// lib/ops/entidades/archivos.ts
// Operación MCP para subir un archivo a R2 y devolver su URL pública. La URL se usa después en otra operación que
// guarda el archivo (portafolio, renders, comprobantes, fichas de artefacto...). Es una acción directa, sin propuesta:
// subir no cambia ningún dato del negocio hasta que otra operación use la URL.
//
// Permiso por destino: cada destino exige el mismo permiso que la acción del ERP que guarda ese archivo. Quien no puede
// guardar un render no puede subir su imagen por esta vía. El formato se decide por el contenido (lib/archivos/subida.ts),
// nunca por el nombre ni por el tipo que declara quien llama, y cada destino acepta solo sus formatos. La carpeta no la
// elige el modelo: sale del destino. La tabla de destinos es la misma que usa el ERP (lib/archivos/destinos.ts).
import { z } from 'zod'
import {
  FORMATOS_BASE,
  FORMATOS_PLANOS,
  LIMITE_BASE64_CARACTERES,
  LIMITE_BYTES_SUBIDA_MCP,
  TIPOS_ARCHIVO,
  decodificarBase64Canonico,
  identificarArchivo,
  listarFormatos,
  nombreSeguro,
} from '../../archivos/subida'
import { DESTINOS_ARCHIVO, resolverArchivoPorUrl, type ClaveDestino } from '../../archivos/destinos'
import { definir } from '../definir'
import { tienePermiso } from '../autorizar'
import { ConfiguracionInvalida, EntradaInvalida, NoAutorizado } from '../errores'

export { DESTINOS_ARCHIVO } from '../../archivos/destinos'

const CLAVES_DESTINO = Object.keys(DESTINOS_ARCHIVO) as [ClaveDestino, ...ClaveDestino[]]

const FORMATOS_DESCRIPCION = `${listarFormatos(FORMATOS_BASE)} en todos los destinos; en fichas técnicas de artefacto y de producto, también ${listarFormatos(FORMATOS_PLANOS)}`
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

/**
 * Borra de R2 un archivo de un destino registrado. La URL tiene que ser un archivo registrado (hijo directo de la carpeta de
 * un destino, de nuestro bucket); cualquier otra se rechaza sin tocar R2. El permiso es el del destino: quien no puede
 * guardar un render no puede borrarlo. Borrar no quita la URL de los registros que la usan: la referencia se quita antes
 * con la operación que guarda ese registro.
 */
export const archivosBorrar = definir({
  nombre: 'archivos.borrar',
  dominio: 'archivos',
  descripcion:
    'Borra de R2 un archivo subido a un destino (por ejemplo una foto de espacio o un render). Recibe su URL pública. ' +
    'Solo acepta URLs de archivos de nuestro bucket en una carpeta de destino; cualquier otra se rechaza sin borrar nada. ' +
    'El permiso es el del destino del archivo. Borrar el archivo no quita la URL de los registros que la usan: ' +
    'quítala primero con la operación que guarda ese registro (si no, el ERP mostrará un enlace roto).',
  permiso: 'erp:acceso',
  superficies: ['mcp'],
  tipo: 'accion',
  entrada: z.strictObject({
    url: z.url().max(500).describe('URL pública del archivo, tal como la devolvió archivos.subir o la guardó el ERP.'),
  }),
  salida: z.object({
    borrado: z.literal(true),
    url: z.url().max(500),
    destino: z.enum(CLAVES_DESTINO),
  }),
  async ejecutar(entrada, ctx) {
    const archivo = resolverArchivoPorUrl(entrada.url)
    if (!archivo) throw new EntradaInvalida('La URL no es de un archivo registrado en un destino de nuestro bucket. No se borró nada.')
    if (!tienePermiso(ctx.usuario, archivo.destino.permiso)) throw new NoAutorizado(archivo.destino.permiso)
    if (!ctx.archivos) throw new ConfiguracionInvalida('archivos.borrar: no hay almacén de archivos configurado; el borrado no se ejecuta')
    await ctx.archivos.borrar({ clave: archivo.objeto })
    return { borrado: true as const, url: entrada.url, destino: archivo.clave }
  },
})

export const DOMINIO_ARCHIVOS: Readonly<Record<string, { nombre: string; descripcion: string }>> = {
  archivos: {
    nombre: 'Archivos',
    descripcion: `Subir y borrar archivos de R2 (${FORMATOS_DESCRIPCION}; máximo ${LIMITE_MB} MB). Subir devuelve la URL para usarla en la operación que guarda el archivo; borrar recibe esa URL.`,
  },
}

export const OPERACIONES_ARCHIVOS = [archivosSubir, archivosBorrar] as const
