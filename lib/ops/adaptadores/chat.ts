// lib/ops/adaptadores/chat.ts
// Adaptador de chat sobre lib/ops (plan MCP axiomático §3.3, M3). El bucle del asistente ve las MISMAS tres
// herramientas que el MCP (dominios, operaciones, ejecutar) y NO conoce ninguna operación concreta: todo sale del
// registro y se resuelve en comun.ts. La procedencia la hace cumplir el núcleo: un id que el modelo no obtuvo de
// una búsqueda del usuario se rechaza, y ese rechazo vuelve al modelo como texto de herramienta.
import { generateText, stepCountIs, tool, type LanguageModel, type ModelMessage, type ToolSet } from 'ai'
import { z } from 'zod'
import type { SesionEmpleado } from '../../auth/session'
import type { DepsOps } from '../ejecutar'
import { ok, ejecutarOperacion, dominiosVisibles, operacionesVisibles } from './comun'

export interface ContextoChat {
  sesion: SesionEmpleado
  nucleo: DepsOps
  /** Conversación del turno: solo se pide cuando el modelo propone una escritura. */
  conversacion: () => Promise<string>
  /** Alcance por dominio (null = sin restricción adicional). */
  dominios?: readonly string[] | null
}

/** Las tres herramientas fijas del chat. Sus descripciones no nombran ninguna operación. */
export function herramientasChat(ctx: ContextoChat): ToolSet {
  const dominios = ctx.dominios ?? null
  const texto = (r: { texto: string }) => r.texto
  return {
    dominios: tool({
      description: 'Lista los dominios a los que puedes acceder. Úsala para orientarte.',
      inputSchema: z.object({}),
      execute: async () => texto(ok(JSON.stringify(dominiosVisibles(ctx.sesion, 'chat', dominios)))),
    }),
    operaciones: tool({
      description: 'Lista las operaciones de un dominio, con su tipo y el esquema de sus argumentos.',
      inputSchema: z.object({ dominio: z.string().trim().min(1).max(60) }),
      execute: async ({ dominio }) => texto(ok(JSON.stringify(operacionesVisibles(dominio, ctx.sesion, 'chat', dominios)))),
    }),
    ejecutar: tool({
      description:
        'Ejecuta una operación de un dominio con sus argumentos. Las de escritura NO se aplican: crean una propuesta que el empleado debe confirmar.',
      inputSchema: z.object({
        dominio: z.string().trim().min(1).max(60),
        operacion: z.string().trim().min(1).max(60),
        argumentos: z.record(z.string(), z.unknown()).optional(),
      }),
      execute: async (entrada) =>
        texto(
          await ejecutarOperacion({
            nombre: `${entrada.dominio}.${entrada.operacion}`,
            argumentos: entrada.argumentos,
            sesion: ctx.sesion,
            superficie: 'chat',
            dominios,
            nucleo: ctx.nucleo,
            conversacion: ctx.conversacion,
          }),
        ),
    }),
  }
}

export interface ParamsBucleChat {
  modelo: LanguageModel
  system: string
  mensajes: ModelMessage[]
  pasosMaximos: number
  ctx: ContextoChat
}

/**
 * Un turno con herramientas: el modelo pide, el adaptador ejecuta por el núcleo y devuelve el resultado, hasta
 * `pasosMaximos` pasos. No reintenta por su cuenta (los reintentos y claves los controla quien llama).
 */
export function bucleChat(p: ParamsBucleChat) {
  return generateText({
    model: p.modelo,
    system: p.system,
    messages: p.mensajes,
    tools: herramientasChat(p.ctx),
    stopWhen: stepCountIs(p.pasosMaximos),
    maxRetries: 0,
  })
}
