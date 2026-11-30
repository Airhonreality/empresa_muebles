// lib/ops/entidades/productos.ts
// Maestro de productos de catálogo (plan M4, regla B). Solo se genera `catalogo.producto_crear`: la búsqueda de
// productos ya existe como catalogo.productos_buscar (catalogo.ts) y no se duplica.
// Reglas de la acción vigente lib/data/actions/core.ts (crearProductoCatalogoAction): precios no negativos,
// precio de referencia directo <= precio público, SKU generado en el servidor (lib/data/skus.ts).
// Regla de esta fase (decisión del director): el precio público es obligatorio y mayor que cero, porque sin precio
// el producto no se puede cotizar (catalogo.productos_buscar filtra por precio público).
// Superficie: solo admin, y solo chat y mcp (decisión del director: restricción por rol como regla de la entidad).
import { z } from 'zod'
import * as s from '@/lib/db/schema'
import type { Ejecutor } from '../repositorio'
import { generarSkuUnico } from '../../data/skus'
import { formatoPesos } from './cotizacion-logica'
import { definirOperacionesMaestro, type EspecificacionMaestro } from './especificacion'

const PRECIO = /^\d{1,12}(\.\d{1,2})?$/
const MENSAJE_PRECIO = 'el precio debe ser un número mayor o igual que cero, con hasta 2 decimales (texto, sin separadores)'

/** Alta de producto. El precio público es obligatorio; el SKU lo genera el sistema, no quien llama. */
export const esquemaProductoCrear = z.object({
  descripcion: z.string().trim().min(1, 'La descripción del producto no puede estar vacía').max(200),
  unidadMedida: z.string().trim().min(1).max(20).optional(),
  categoriaComercial: z.string().trim().min(1).max(80).optional(),
  precioPublico: z.string().regex(PRECIO, MENSAJE_PRECIO),
  precioDirecto: z.string().regex(PRECIO, MENSAJE_PRECIO).optional(),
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
    crear: `Crea un producto nuevo en el catálogo con precio público (obligatorio, mayor que cero) y, si hay, precio directo, unidad y categoría. Cambia lo que ven las cotizaciones nuevas. Requiere confirmación. Solo administradores.`,
    consultar: `Devuelve un producto del catálogo por su id.`,
  },
  resumenAlta: (e) => {
    const directo = e.precioDirecto ? `, precio directo ${formatoPesos(Number(e.precioDirecto))}` : ''
    return `Crear producto "${e.descripcion}" a precio público ${formatoPesos(Number(e.precioPublico))}${directo}.`
  },
  claveIdAlta: 'productoId',
  reglas: {
    validar: (e) => {
      if (Number(e.precioPublico) <= 0) return 'El precio público debe ser mayor que cero.'
      if (e.precioDirecto !== undefined && Number(e.precioDirecto) > Number(e.precioPublico)) {
        return 'El precio directo no puede ser mayor que el precio público.'
      }
      return null
    },
  },
  insertar: async (tx: Ejecutor, e: z.infer<typeof esquemaProductoCrear>) => {
    // SKU único contra los existentes, dentro de la transacción (mismo criterio que crearProductoCatalogoAction).
    const existentes = await tx.select({ sku: s.productosCatalogo.sku }).from(s.productosCatalogo)
    const sku = generarSkuUnico(e.descripcion, new Date(), existentes.map((r) => r.sku))
    const [f] = await tx
      .insert(s.productosCatalogo)
      .values({
        sku,
        descripcion: e.descripcion,
        unidadMedida: e.unidadMedida ?? 'ud',
        categoriaComercial: e.categoriaComercial ?? null,
        precioPublico: e.precioPublico,
        precioDirecto: e.precioDirecto ?? null,
        publicadoWeb: false,
        anulado: false,
      })
      .returning({ id: s.productosCatalogo.id })
    return f.id
  },
} satisfies EspecificacionMaestro<'productos', typeof esquemaProductoCrear>

const operaciones = definirOperacionesMaestro(productos, { buscar: false, consultar: false, crear: 'producto_crear' })
export const catalogoProductoCrear = operaciones.find((o) => o.nombre === 'catalogo.producto_crear')!
export const ESPECIFICACION_PRODUCTOS = productos
