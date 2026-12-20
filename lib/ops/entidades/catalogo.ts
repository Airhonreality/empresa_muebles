// lib/ops/entidades/catalogo.ts
// Operaciones de catálogo (plan M2): catalogo.espacios y catalogo.productos_buscar (solo lectura).
// Portadas desde lib/asistente/ops/catalogo.ts y su adaptador de lectura (operaciones/catalogo-produccion.ts).
import { z } from 'zod'
import { and, eq, isNotNull } from 'drizzle-orm'
import * as s from '@/lib/db/schema'
import { TIPOS_ESPACIO } from '../../catalogos/tipos-espacio'
import { definir } from '../definir'
import { DESCRIPCION_PAGINA_BUSQUEDA, buscarEnLista, ordenEstablePorEtiqueta } from '../busqueda'
import { esquemaLimite, limiteDe } from '../limites'

export const catalogoEspacios = definir({
  nombre: 'catalogo.espacios',
  descripcion: `Lista los tipos de espacio válidos (valor y nombre). Usa el valor en tipoEspacio al crear una cotización.`,
  dominio: 'catalogo',
  tipo: 'lectura',
  permiso: 'catalogo:leer',
  superficies: ['chat', 'mcp'],
  entrada: z.strictObject({}),
  salida: z.object({ espacios: z.array(z.object({ valor: z.string(), etiqueta: z.string() })) }),
  ejecutar: async () => ({ espacios: TIPOS_ESPACIO.map((t) => ({ valor: t.codigo, etiqueta: t.label })) }),
})

export const catalogoProductosBuscar = definir({
  nombre: 'catalogo.productos_buscar',
  descripcion:
    'Busca productos del catálogo por nombre, referencia o categoría. Devuelve id, nombre, categoría, precio público y unidad. Usa el id como productoId; el precio lo pone el sistema. ' +
    'Solo lista productos vigentes con precio público (los que se pueden cotizar). ' +
    DESCRIPCION_PAGINA_BUSQUEDA,
  dominio: 'catalogo',
  tipo: 'lectura',
  permiso: 'catalogo:leer',
  superficies: ['chat', 'mcp'],
  produce: ['productos'],
  entrada: z.strictObject({
    texto: z.string().trim().min(1, 'Escribe el nombre del producto').max(80).optional(),
    limite: esquemaLimite.optional(),
    desde: z.number().int().min(0).max(100000).optional(),
  }),
  salida: z.object({
    total: z.number(),
    resultados: z.array(
      z.object({
        id: z.string(),
        etiqueta: z.string(),
        categoria: z.string().nullable(),
        precioPublico: z.string(),
        unidad: z.string().nullable(),
      }),
    ),
  }),
  ejecutar: async ({ texto, limite, desde }, ctx) => {
    // Vigente = no anulado y con precio público (sin precio no se puede cotizar).
    const productos = await ctx.ex
      .select({
        id: s.productosCatalogo.id,
        descripcion: s.productosCatalogo.descripcion,
        sku: s.productosCatalogo.sku,
        categoria: s.productosCatalogo.categoriaComercial,
        precioPublico: s.productosCatalogo.precioPublico,
        unidad: s.productosCatalogo.unidadMedida,
      })
      .from(s.productosCatalogo)
      .where(and(eq(s.productosCatalogo.anulado, false), isNotNull(s.productosCatalogo.precioPublico)))
      .then((filas) => filas.map((f) => ({ ...f, precioPublico: f.precioPublico ?? '0' })))
      .then((filas) => filas.sort(ordenEstablePorEtiqueta((p) => p.descripcion, (p) => p.id)))
    const { total, resultados } = buscarEnLista(productos, texto, (p) => [p.descripcion, p.sku, p.categoria ?? ''], limiteDe(limite), desde ?? 0)
    for (const p of resultados) await ctx.producir('productos', p.id)
    return {
      total,
      resultados: resultados.map((p) => ({
        id: p.id,
        etiqueta: p.descripcion,
        categoria: p.categoria,
        precioPublico: p.precioPublico,
        unidad: p.unidad,
      })),
    }
  },
})
