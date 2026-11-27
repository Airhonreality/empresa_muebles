// Nombre de plantilla de espacio (puro: sin DB, sin React).
// Dos plantillas no pueden llamarse igual: la comparación ignora mayúsculas y espacios sobrantes.
// Las plantillas no se fusionan: un nombre repetido se rechaza con un mensaje claro.

/** Forma canónica para comparar: sin espacios en los bordes, espacios internos colapsados, minúsculas. */
export function normalizarNombrePlantilla(nombre: string): string {
  return nombre.trim().replace(/\s+/g, ' ').toLocaleLowerCase('es')
}

/** true si `nombre` ya lo usa otra plantilla. `ignorar` es el nombre actual de la plantilla que se
 *  renombra: sus propias filas no cuentan como duplicado (permite cambiar solo mayúsculas). */
export function nombreDePlantillaDuplicado(nombre: string, existentes: readonly string[], ignorar?: string): boolean {
  const buscado = normalizarNombrePlantilla(nombre)
  const propio = ignorar === undefined ? null : normalizarNombrePlantilla(ignorar)
  return existentes.some((existente) => {
    const canonico = normalizarNombrePlantilla(existente)
    return canonico === buscado && canonico !== propio
  })
}

export function mensajeNombrePlantillaDuplicado(nombre: string): string {
  return `Ya existe otra plantilla llamada "${nombre.trim()}". Elige otro nombre; las plantillas no se fusionan.`
}
