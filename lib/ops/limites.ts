// lib/ops/limites.ts
// Límites de búsqueda (enum cerrado: 5, 10 o 20). Única implementación; lib/asistente/ops/limites.ts la reexporta.
import { z } from 'zod'

export const LIMITES_BUSQUEDA = [5, 10, 20] as const
export const LIMITE_POR_DEFECTO = 10

export const esquemaLimite = z.union(
  LIMITES_BUSQUEDA.map((v) => z.literal(v)) as unknown as [z.ZodLiteral<5>, z.ZodLiteral<10>, z.ZodLiteral<20>],
)

/** Valor del límite o el por defecto si el modelo no lo envió. */
export function limiteDe(valor: number | undefined): number {
  return valor ?? LIMITE_POR_DEFECTO
}

/** Presupuesto de una respuesta de lectura según quién la pide. El chat tiene poco contexto; el MCP lo tiene de sobra
 *  y necesita la cotización completa (ítems, mano de obra) para trabajar. Cada superficie elige el suyo. */
export interface PresupuestoSalida {
  /** Caracteres máximos de la respuesta serializada. */
  readonly caracteres: number
  /** Elementos máximos de cada lista de primer nivel. Lo que pasa de aquí queda anotado en `_recortes`. */
  readonly elementos: number
}

/** El MCP va hasta 60.000 caracteres (~20.000 tokens de JSON): por debajo del tope por defecto de 25.000 tokens por
 *  respuesta de herramienta del cliente (Claude Code, variable MAX_MCP_OUTPUT_TOKENS). Por encima, el cliente la rechaza. */
export const PRESUPUESTO_SALIDA: Readonly<Record<'ui' | 'chat' | 'mcp', PresupuestoSalida>> = Object.freeze({
  ui: { caracteres: 8_000, elementos: 20 }, // esta superficie no pasa por este adaptador: igual que el chat
  chat: { caracteres: 8_000, elementos: 20 },
  mcp: { caracteres: 60_000, elementos: 500 },
})

/** Caracteres máximos del resultado para el chat. Se conserva por compatibilidad con quien lo importa. */
export const MAX_CARACTERES_RESULTADO = PRESUPUESTO_SALIDA.chat.caracteres

/** Elementos máximos de una lista de primer nivel para el chat. Se conserva por compatibilidad. */
export const MAX_ELEMENTOS_RESULTADO = PRESUPUESTO_SALIDA.chat.elementos

/**
 * Prepara la salida de una operación para un adaptador. Garantías:
 *  1. Siempre devuelve JSON válido: nunca corta el texto a la mitad.
 *  2. Nunca quita datos en silencio: cada lista recortada queda en `_recortes` con su total y lo que se muestra.
 *  3. Si la respuesta aún excede el presupuesto de caracteres, recorta a la mitad la lista de primer nivel más grande,
 *     una y otra vez, hasta que quepa (anotado igual). Si nada más puede recortarse, devuelve un sobre JSON `_truncado`
 *     con el motivo, en vez de texto cortado.
 * Sin recorte, devuelve el texto original sin tocarlo.
 */
export function acotarSalida(texto: string, presupuesto: PresupuestoSalida = PRESUPUESTO_SALIDA.chat): string {
  let valor: unknown
  try {
    valor = JSON.parse(texto)
  } catch {
    return truncarResultado(texto, presupuesto.caracteres)
  }
  if (valor === null || typeof valor !== 'object') return texto

  // Una lista en la raíz se envuelve en `datos` solo para poder anotar el recorte.
  const esLista = Array.isArray(valor)
  const raiz: Record<string, unknown> = esLista ? { datos: valor } : { ...(valor as Record<string, unknown>) }
  const recortes: Record<string, { total: number; mostrados: number }> = {}
  const serializar = (): string =>
    Object.keys(recortes).length === 0 ? texto : JSON.stringify({ ...raiz, _recortes: recortes })

  for (const clave of Object.keys(raiz)) {
    const lista = raiz[clave]
    if (Array.isArray(lista) && lista.length > presupuesto.elementos) {
      recortes[clave] = { total: lista.length, mostrados: presupuesto.elementos }
      raiz[clave] = lista.slice(0, presupuesto.elementos)
    }
  }

  let salida = serializar()
  while (salida.length > presupuesto.caracteres) {
    const candidatas = Object.keys(raiz).filter((k) => Array.isArray(raiz[k]) && (raiz[k] as unknown[]).length > 0)
    if (candidatas.length === 0) break
    const mayor = candidatas.reduce((a, b) => ((raiz[a] as unknown[]).length >= (raiz[b] as unknown[]).length ? a : b))
    const lista = raiz[mayor] as unknown[]
    const mitad = Math.floor(lista.length / 2)
    recortes[mayor] = { total: recortes[mayor]?.total ?? lista.length, mostrados: mitad }
    raiz[mayor] = lista.slice(0, mitad)
    salida = serializar()
  }

  if (salida.length > presupuesto.caracteres) {
    return JSON.stringify({
      _truncado: true,
      _caracteres: salida.length,
      _presupuesto: presupuesto.caracteres,
      _aviso: 'La respuesta supera el presupuesto aun recortando listas. Pide una operación más específica o un filtro.',
      _claves: Object.keys(raiz),
    })
  }
  return salida
}

/**
 * Recorta a `max` cada lista de primer nivel, sin límite de caracteres. Se conserva por compatibilidad: usa
 * `acotarSalida`, así que el resultado es JSON válido y anota lo recortado en `_recortes`.
 */
export function acotarElementos(texto: string, max: number = MAX_ELEMENTOS_RESULTADO): string {
  return acotarSalida(texto, { caracteres: Number.MAX_SAFE_INTEGER, elementos: max })
}

/** Recorta un texto a `max` caracteres y avisa al modelo cuando se corta. Lo usa la base de conocimiento. */
export function truncarResultado(texto: string, max: number = MAX_CARACTERES_RESULTADO): string {
  if (texto.length <= max) return texto
  const aviso = `\n[RESULTADO TRUNCADO: se muestran ${max} de ${texto.length} caracteres. Pide un filtro más preciso.]`
  return texto.slice(0, max - aviso.length) + aviso
}
