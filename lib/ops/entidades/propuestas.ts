// lib/ops/entidades/propuestas.ts
// Operaciones sobre propuestas (plan M2): propuestas.listar (lectura), propuestas.confirmar y propuestas.cancelar.
// Portadas desde lib/asistente/ops/propuestas.ts. Confirmar y cancelar llaman al ciclo del núcleo
// (lib/ops/escrituras.ts). La forma de salida se conserva: en la versión anterior, pedir confirmar o cancelar una
// propuesta que ya no está pendiente NO es un error, responde el estado actual con sinCambios: true.
import { z } from 'zod'
import { and, desc, eq, inArray } from 'drizzle-orm'
import * as s from '@/lib/db/schema'
import { definir } from '../definir'
import type { Ejecutor } from '../repositorio'
import { cancelar, confirmar } from '../escrituras'
import { ConflictoEstado } from '../errores'

/** Estados que expone la operación listar. `vencida` existe en el núcleo pero no se lista. */
export const ESTADOS_LISTABLES = ['pendiente', 'ejecutada', 'cancelada', 'fallida'] as const
const LIMITE_LISTA = 20

export const propuestasListar = definir({
  nombre: 'propuestas.listar',
  descripcion: `Lista tus propuestas por estado (por defecto, las pendientes de confirmar). Solo muestra las tuyas.`,
  dominio: 'propuestas',
  tipo: 'lectura',
  permiso: 'erp:acceso',
  superficies: ['chat', 'mcp'],
  entrada: z.strictObject({ estado: z.enum(ESTADOS_LISTABLES).optional() }),
  salida: z.object({
    resultados: z.array(z.object({ id: z.string(), herramienta: z.string(), resumen: z.string(), estado: z.string(), venceEn: z.string() })),
  }),
  ejecutar: async ({ estado }, ctx) => {
    const filtro = estado ?? 'pendiente'
    // Solo las propias del usuario de la sesión, las más recientes primero.
    const filas = await ctx.ex
      .select()
      .from(s.propuestasAsistente)
      .where(and(eq(s.propuestasAsistente.usuarioId, ctx.usuario.usuarioId), inArray(s.propuestasAsistente.estado, [filtro])))
      .orderBy(desc(s.propuestasAsistente.creadaEn))
      .limit(LIMITE_LISTA)
    return {
      resultados: filas.map((f) => ({
        id: f.id,
        herramienta: f.herramienta,
        resumen: f.resumen,
        estado: f.estado,
        venceEn: new Date(f.venceEn).toISOString(),
      })),
    }
  },
})

const esquemaId = z.strictObject({ id: z.uuid('id debe ser un identificador válido') })

/** Estado actual de la propuesta, para responder "sin cambios" a una confirmación o cancelación repetida. */
async function estadoActual(ctx: { ex: Ejecutor }, id: string): Promise<string> {
  const [f] = await ctx.ex.select({ estado: s.propuestasAsistente.estado }).from(s.propuestasAsistente).where(eq(s.propuestasAsistente.id, id))
  return f?.estado ?? 'desconocido'
}

export const propuestasConfirmar = definir({
  nombre: 'propuestas.confirmar',
  descripcion: `Confirma una propuesta tuya y ejecuta la escritura (revalida antes). Idempotente: confirmar dos veces no escribe dos veces.`,
  dominio: 'propuestas',
  tipo: 'lectura',
  permiso: 'erp:acceso',
  superficies: ['chat', 'mcp'],
  entrada: esquemaId,
  salida: z.object({ estado: z.string(), resultado: z.unknown().nullable(), sinCambios: z.boolean() }),
  ejecutar: async ({ id }, ctx) => {
    try {
      const r = await confirmar(id, ctx.usuario, 'mcp', ctx.ciclo)
      return { estado: r.estado, resultado: r.salida ?? null, sinCambios: r.sinCambios }
    } catch (error) {
      // Ya resuelta (cancelada, fallida o vencida): no es un error para el llamador.
      if (error instanceof ConflictoEstado) return { estado: await estadoActual(ctx, id), resultado: null, sinCambios: true }
      throw error
    }
  },
})

export const propuestasCancelar = definir({
  nombre: 'propuestas.cancelar',
  descripcion: `Cancela una propuesta tuya pendiente. Idempotente.`,
  dominio: 'propuestas',
  tipo: 'lectura',
  permiso: 'erp:acceso',
  superficies: ['chat', 'mcp'],
  entrada: esquemaId,
  salida: z.object({ estado: z.string(), sinCambios: z.boolean() }),
  ejecutar: async ({ id }, ctx) => {
    try {
      const r = await cancelar(id, ctx.usuario, ctx.ciclo)
      return { estado: r.estado, sinCambios: r.sinCambios }
    } catch (error) {
      if (error instanceof ConflictoEstado) return { estado: await estadoActual(ctx, id), sinCambios: true }
      throw error
    }
  },
})
