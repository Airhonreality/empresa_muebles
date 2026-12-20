// lib/ops/entidades/productos.ts
// Maestro de productos de catálogo (plan M4, regla B). Solo se genera `catalogo.producto_crear`: la búsqueda de
// productos ya existe como catalogo.productos_buscar (catalogo.ts) y no se duplica.
// Reglas de la acción vigente lib/data/actions/core.ts (crearProductoCatalogoAction): precios no negativos,
// precio de referencia directo <= precio público, SKU generado en el servidor (lib/data/skus.ts).
// Regla de esta fase (decisión del director): el precio público es obligatorio y mayor que cero, porque sin precio
// el producto no se puede cotizar (catalogo.productos_buscar filtra por precio público).
// Superficie: solo admin, y solo chat y mcp (decisión del director: restricción por rol como regla de la entidad).
// El proveedor no entra en el alta: se asigna con catalogo.producto_proveedor, que exige procedencia de proveedores.buscar.
import { z } from 'zod'
import * as s from '@/lib/db/schema'
import type { Ejecutor } from '../repositorio'
import { generarSkuUnico } from '../../data/skus'
import { formatoPesos } from './cotizacion-logica'
import {
  MENSAJE_PUBLICAR_SIN_PRECIO_O_IMAGEN,
  TIPOS_PRODUCTO,
  validarImagenesProducto,
  validarPreciosProducto,
} from '@/lib/validacion/productos-reglas'
import { esquemaArchivosCampoMcp, esquemaFotosCampoMcp } from '@/lib/validacion/imagen-mcp'
import { SLOT_PRODUCTO_GALERIA } from '@/lib/imagen/slots/catalogo'
import { galeriaAGuardar } from '@/lib/imagen/galerias'
import { PREFIJO_CATALOGO_FICHA_TECNICA, PREFIJO_CATALOGO_PRODUCTO_IMAGEN } from '@/lib/r2/prefijos'
import { definirOperacionesMaestro, type EspecificacionMaestro } from './especificacion'

const PRECIO = /^\d{1,12}(\.\d{1,2})?$/
const MENSAJE_PRECIO = 'el precio debe ser un número mayor o igual que cero, con hasta 2 decimales (texto, sin separadores)'

/**
 * Campos personalizados del producto: clave y valor de texto, como los guarda la pantalla (productos_catalogo.campos_personalizados).
 * A diferencia de la pantalla, que descarta en silencio las filas vacías, aquí una fila sin clave o sin valor se rechaza.
 */
export const esquemaCamposPersonalizadosMcp = z
  .array(
    z.object({
      clave: z.string().trim().min(1, 'Cada campo personalizado necesita una clave').max(80),
      valor: z.string().trim().min(1, 'Cada campo personalizado necesita un valor').max(300),
    }),
    { error: 'camposPersonalizados debe ser una lista de objetos con clave y valor.' },
  )
  .max(30, 'Máximo 30 campos personalizados por producto.')

/** Alta de producto. El precio público es obligatorio; el SKU lo genera el sistema, no quien llama. */
export const esquemaProductoCrear = z.object({
  descripcion: z.string().trim().min(1, 'La descripción del producto no puede estar vacía').max(200),
  unidadMedida: z.string().trim().min(1).max(20).optional(),
  categoriaComercial: z.string().trim().min(1).max(80).optional(),
  tipo: z.enum(TIPOS_PRODUCTO, { error: 'tipo debe ser producto_fijo, insumo, herraje o servicio.' }).optional(),
  precioPublico: z.string().regex(PRECIO, MENSAJE_PRECIO),
  precioDirecto: z.string().regex(PRECIO, MENSAJE_PRECIO).optional(),
  stockActual: z
    .number({ error: 'stockActual debe ser un número.' })
    .int('stockActual debe ser un número entero.')
    .min(0, 'El stock no puede ser negativo')
    .max(1_000_000, 'El stock es demasiado grande.')
    .optional(),
  publicadoWeb: z.boolean({ error: 'publicadoWeb debe ser true o false.' }).optional(),
  camposPersonalizados: esquemaCamposPersonalizadosMcp.optional(),
  imagenes: esquemaFotosCampoMcp(SLOT_PRODUCTO_GALERIA, PREFIJO_CATALOGO_PRODUCTO_IMAGEN).describe(
    'Imágenes del producto. La primera es la principal (sin texto alternativo ni pie); las demás, la galería. Cada url viene de archivos.subir con destino producto_imagen.',
  ),
  fichaTecnicaUrls: esquemaArchivosCampoMcp(PREFIJO_CATALOGO_FICHA_TECNICA).describe(
    'Ficha técnica del producto: PDF, planos DWG o DXF, documentos o ZIP. Cada url viene de archivos.subir con destino producto_ficha_tecnica.',
  ),
})

const productos = {
  entidad: 'productos',
  dominio: 'catalogo',
  campos: esquemaProductoCrear,
  permiso: { leer: 'catalogo:leer', escribir: 'catalogo:escribir' },
  superficies: ['chat', 'mcp'],
  disponible: (usuario) => usuario.rol === 'admin',
  buscarPor: ['descripcion', 'sku', 'categoriaComercial'],
  mensajeTextoBuscar: 'Escribe el nombre del producto',
  etiqueta: (p) => p.descripcion,
  proyectar: (p) => ({ categoria: p.categoriaComercial, precioPublico: p.precioPublico, unidad: p.unidadMedida }),
  salidaFila: z.object({ categoria: z.string().nullable(), precioPublico: z.string().nullable(), unidad: z.string().nullable() }),
  descripciones: {
    buscar: `Busca productos del catálogo por nombre, referencia o categoría.`,
    crear: `Crea un producto nuevo en el catálogo con precio público (obligatorio, mayor que cero) y, si hay, precio directo, unidad, categoría, tipo, stock, imágenes (la primera es la principal), ficha técnica, campos personalizados y publicación en la web (publicar exige imagen). Cambia lo que ven las cotizaciones nuevas. Requiere confirmación. Solo administradores. El proveedor se asigna después con catalogo.producto_proveedor.`,
    consultar: `Devuelve un producto del catálogo por su id.`,
  },
  resumenAlta: (e) => {
    const directo = e.precioDirecto ? `, precio directo ${formatoPesos(Number(e.precioDirecto))}` : ''
    const stock = e.stockActual !== undefined ? `, stock ${e.stockActual}` : ''
    const imagenes = e.imagenes?.length ? `, ${e.imagenes.length} imagen(es)` : ''
    const ficha = e.fichaTecnicaUrls?.length ? `, ficha técnica (${e.fichaTecnicaUrls.length})` : ''
    const web = e.publicadoWeb ? ', publicado en la web' : ''
    return `Crear producto "${e.descripcion}" a precio público ${formatoPesos(Number(e.precioPublico))}${directo}${stock}${imagenes}${ficha}${web}.`
  },
  claveIdAlta: 'productoId',
  reglas: {
    validar: (e) =>
      validarPreciosProducto({ precioPublico: e.precioPublico, precioDirecto: e.precioDirecto, stock: e.stockActual }) ??
      validarImagenesProducto(e.imagenes) ??
      (e.publicadoWeb && !e.imagenes?.length ? MENSAJE_PUBLICAR_SIN_PRECIO_O_IMAGEN : null),
  },
  insertar: async (tx: Ejecutor, e: z.infer<typeof esquemaProductoCrear>) => {
    // SKU único contra los existentes, dentro de la transacción (mismo criterio que crearProductoCatalogoAction).
    const existentes = await tx.select({ sku: s.productosCatalogo.sku }).from(s.productosCatalogo)
    const sku = generarSkuUnico(e.descripcion, new Date(), existentes.map((r) => r.sku))
    // La primera imagen es la principal (imagenUrl, que guarda solo la URL); las demás van en la galería con su alt y pie.
    const [principal, ...galeria] = e.imagenes ?? []
    const [f] = await tx
      .insert(s.productosCatalogo)
      .values({
        sku,
        descripcion: e.descripcion,
        unidadMedida: e.unidadMedida ?? 'ud',
        categoriaComercial: e.categoriaComercial ?? null,
        tipo: e.tipo ?? null,
        precioPublico: e.precioPublico,
        precioDirecto: e.precioDirecto ?? null,
        stockActual: e.stockActual ?? 0,
        imagenUrl: principal?.url ?? null,
        galeriaImagenesUrl: galeriaAGuardar(galeria),
        fichaTecnicaUrls: e.fichaTecnicaUrls ?? [],
        camposPersonalizados: e.camposPersonalizados ?? [],
        publicadoWeb: e.publicadoWeb ?? false,
        anulado: false,
      })
      .returning({ id: s.productosCatalogo.id })
    return f.id
  },
} satisfies EspecificacionMaestro<'productos', typeof esquemaProductoCrear>

const operaciones = definirOperacionesMaestro(productos, { buscar: false, consultar: false, crear: 'producto_crear' })
export const catalogoProductoCrear = operaciones.find((o) => o.nombre === 'catalogo.producto_crear')!
