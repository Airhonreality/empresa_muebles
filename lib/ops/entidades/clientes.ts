// lib/ops/entidades/clientes.ts
// Operaciones de clientes (plan M2). clientes.buscar portada desde lib/asistente/ops/clientes.ts con la misma
// entrada, salida y efectos (ver evidencia M2).
import { z } from 'zod'
import * as s from '@/lib/db/schema'
import { definir } from '../definir'
import { buscarEnLista } from '../busqueda'
import { esquemaLimite, limiteDe } from '../limites'

export const clientesBuscar = definir({
  nombre: 'clientes.buscar',
  dominio: 'clientes',
  tipo: 'lectura',
  permiso: 'clientes:leer',
  superficies: ['chat', 'mcp'],
  produce: ['clientes'],
  entrada: z.strictObject({
    texto: z.string().trim().min(1, 'Escribe el nombre o el documento del cliente').max(80),
    limite: esquemaLimite.optional(),
  }),
  salida: z.object({
    total: z.number(),
    resultados: z.array(z.object({ id: z.string(), etiqueta: z.string(), documento: z.string().nullable(), telefono: z.string().nullable() })),
  }),
  ejecutar: async ({ texto, limite }, ctx) => {
    const clientes = await ctx.ex
      .select({ id: s.clientes.id, nombre: s.clientes.nombre, documento: s.clientes.documento, telefono: s.clientes.telefono })
      .from(s.clientes)
    const { total, resultados } = buscarEnLista(clientes, texto, (c) => [c.nombre, c.documento ?? ''], limiteDe(limite))
    for (const c of resultados) await ctx.producir('clientes', c.id)
    return {
      total,
      resultados: resultados.map((c) => ({
        id: c.id,
        etiqueta: c.documento ? `${c.nombre} (${c.documento})` : c.nombre,
        documento: c.documento,
        telefono: c.telefono,
      })),
    }
  },
})
