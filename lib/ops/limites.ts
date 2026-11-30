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

/** Caracteres máximos del resultado que se devuelve a un adaptador (chat o MCP). Constante fija. */
export const MAX_CARACTERES_RESULTADO = 8000

/** Elementos máximos de cualquier lista de primer nivel de un resultado de lectura. */
export const MAX_ELEMENTOS_RESULTADO = 20

/**
 * Recorta a `max` cada lista de primer nivel de un resultado JSON. Si el texto no es JSON, lo devuelve tal cual.
 * Lo usan todos los adaptadores (MCP y chat): un solo lugar para el límite de elementos.
 */
export function acotarElementos(texto: string, max: number = MAX_ELEMENTOS_RESULTADO): string {
  let valor: unknown
  try {
    valor = JSON.parse(texto)
  } catch {
    return texto
  }
  let recortado = false
  const recortar = (lista: unknown[]) => {
    if (lista.length <= max) return lista
    recortado = true
    return lista.slice(0, max)
  }
  if (Array.isArray(valor)) {
    valor = recortar(valor)
  } else if (valor && typeof valor === 'object') {
    for (const clave of Object.keys(valor)) {
      const v = (valor as Record<string, unknown>)[clave]
      if (Array.isArray(v)) (valor as Record<string, unknown>)[clave] = recortar(v)
    }
  }
  return recortado ? JSON.stringify(valor) : texto
}

/** Recorta un texto a `max` caracteres y avisa al modelo cuando se corta. Lo usa la base de conocimiento. */
export function truncarResultado(texto: string, max: number = MAX_CARACTERES_RESULTADO): string {
  if (texto.length <= max) return texto
  const aviso = `\n[RESULTADO TRUNCADO: se muestran ${max} de ${texto.length} caracteres. Pide un filtro más preciso.]`
  return texto.slice(0, max - aviso.length) + aviso
}
