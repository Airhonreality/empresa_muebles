// lib/ops/busqueda.ts
// Búsqueda común de las operaciones de lectura. Única implementación (antes en lib/asistente/ops/busqueda.ts,
// que ahora la reexporta). Usa lib/search/normalizar.ts: sin acentos, sin orden de palabras, con tolerancia a erratas.
import { coincide, scoreCoincidencia } from '../search/normalizar'

export interface ResultadoBusqueda<T> {
  total: number
  resultados: T[]
}

/**
 * Filtra `items` por el texto (todas las palabras deben aparecer en alguno de los `campos`) y devuelve la página de
 * `limite` resultados que empieza en `desde`, con los mejores primero. Sin texto, devuelve la página tal como viene.
 * `total` es el número de coincidencias completas, no de la página: con `desde` y `total` se pagina toda la lista.
 * Quien llama debe pasar `items` en un orden estable: si no, dos páginas pueden repetir o saltar resultados.
 */
export function buscarEnLista<T>(
  items: readonly T[],
  texto: string | undefined,
  campos: (item: T) => string[],
  limite: number,
  desde = 0,
): ResultadoBusqueda<T> {
  if (!texto || texto.trim() === '') {
    return { total: items.length, resultados: items.slice(desde, desde + limite) }
  }
  const coincidentes = items
    .filter((it) => coincide(texto, campos(it)))
    .map((it) => ({ it, score: scoreCoincidencia(texto, campos(it)) }))
    .sort((a, b) => b.score - a.score)
  return { total: coincidentes.length, resultados: coincidentes.slice(desde, desde + limite).map((c) => c.it) }
}

/** Orden estable para listar: por etiqueta (en español) y, si empatan, por id. Así cada página ve el mismo orden. */
export function ordenEstablePorEtiqueta<T>(etiqueta: (item: T) => string, id: (item: T) => string): (a: T, b: T) => number {
  return (a, b) => etiqueta(a).localeCompare(etiqueta(b), 'es') || id(a).localeCompare(id(b))
}

/** Texto para la descripción de una búsqueda que también lista: cómo pedir la página siguiente. */
export const DESCRIPCION_PAGINA_BUSQUEDA =
  'Sin texto, lista todos en orden alfabético. Para la página siguiente, pide desde con los resultados que ya tienes; total indica cuántos hay.'
