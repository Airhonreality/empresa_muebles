// lib/ops/entidades/propuestas.ts
// Operaciones sobre propuestas (plan M2, decisión D1): propuestas.listar (lectura), y propuestas.confirmar y
// propuestas.cancelar (acciones: ejecutan directo, sin propuesta, con permiso y registro). Portadas desde
// lib/asistente/ops/propuestas.ts. Confirmar y cancelar llaman al ciclo del núcleo (lib/ops/escrituras.ts), que
// revisa dueño y estado. Confirmar una propuesta ya resuelta responde el estado actual con sinCambios: true (idempotente).
// Cancelar una propuesta ya ejecutada, fallida o vencida lanza ConflictoEstado (decisión del orquestador).
import { z } from 'zod'
import { and, desc, eq, gt, inArray } from 'drizzle-orm'
import * as s from '@/lib/db/schema'
import { definir } from '../definir'
import type { Ejecutor } from '../repositorio'
import { cancelar, confirmar } from '../escrituras'
import { PropuestaNoPendiente } from '../errores'

/** Estados que expone la operación listar. `vencida` existe en el núcleo pero no se lista (decisión D9). */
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
    // Solo las propias del usuario de la sesión, las más recientes primero. Las pendientes vencidas (venceEn ≤ ahora)
    // no se listan: se filtran en lectura, sin tocar la base (decisión D9).
    const vigente = filtro === 'pendiente' ? [gt(s.propuestasAsistente.venceEn, ctx.ahora().toISOString())] : []
    const filas = await ctx.ex
      .select()
      .from(s.propuestasAsistente)
      .where(and(eq(s.propuestasAsistente.usuarioId, ctx.usuario.usuarioId), inArray(s.propuestasAsistente.estado, [filtro]), ...vigente))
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
  tipo: 'accion',
  permiso: 'erp:acceso',
  superficies: ['chat', 'mcp'],
  entrada: esquemaId,
  salida: z.object({ estado: z.string(), resultado: z.unknown().nullable(), sinCambios: z.boolean() }),
  ejecutar: async ({ id }, ctx) => {
    try {
      const r = await confirmar(id, ctx.usuario, ctx.superficie, ctx.ciclo)
      return { estado: r.estado, resultado: r.salida ?? null, sinCambios: r.sinCambios }
    } catch (error) {
      // Ya resuelta (cancelada, fallida o vencida): no es un error para el llamador. Cualquier otro conflicto,
      // como una regla de negocio que falla dentro de aplicar, se propaga con su motivo.
      if (error instanceof PropuestaNoPendiente) return { estado: await estadoActual(ctx, id), resultado: null, sinCambios: true }
      throw error
    }
  },
})

export const propuestasCancelar = definir({
  nombre: 'propuestas.cancelar',
  descripcion: `Cancela una propuesta tuya pendiente. Idempotente.`,
  dominio: 'propuestas',
  tipo: 'accion',
  permiso: 'erp:acceso',
  superficies: ['chat', 'mcp'],
  entrada: esquemaId,
  salida: z.object({ estado: z.string(), sinCambios: z.boolean() }),
  // Decisión (orquestador, ronda de cierre): cancelar una propuesta ya ejecutada, fallida o vencida es un error
  // explícito (ConflictoEstado, HTTP 409), no una respuesta "sin cambios". Cancelar una ya cancelada sigue siendo
  // idempotente: lo resuelve el núcleo (sinCambios: true).
  ejecutar: async ({ id }, ctx) => {
    const r = await cancelar(id, ctx.usuario, ctx.ciclo)
    return { estado: r.estado, sinCambios: r.sinCambios }
  },
})
