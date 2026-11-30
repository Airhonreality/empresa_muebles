// scripts/generar-conocimiento.ts
// Genera lib/asistente/conocimiento-generado.ts desde conocimiento/asistente/**/*.md (decisión D-K).
// El asistente NO lee disco en tiempo de ejecución: el procedimiento y el índice salen del módulo generado.
// Uso: npx tsx scripts/generar-conocimiento.ts   (regenerar cada vez que cambie un .md)
// Lo verifica lib/asistente/conocimiento-generado.test.ts: si el archivo generado no coincide, el test falla.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

export interface EntradaConocimiento {
  /** Ruta relativa a la carpeta raíz, con "/" (ej. cotizaciones/estados.md). */
  ruta: string
  texto: string
}

export const RAIZ_CONOCIMIENTO = resolve(__dirname, '..', 'conocimiento', 'asistente')
export const SALIDA_GENERADA = resolve(__dirname, '..', 'lib', 'asistente', 'conocimiento-generado.ts')
const NOMBRE_INDICE = 'INDICE.md'

/** Lee los .md de `raiz` en orden alfabético de ruta. El índice se devuelve aparte. */
export function leerFuente(raiz: string): { documentos: EntradaConocimiento[]; indice: string } {
  const rutas = (readdirSync(raiz, { recursive: true }) as string[])
    .map((r) => r.split('\\').join('/'))
    .filter((r) => r.endsWith('.md') && r !== NOMBRE_INDICE)
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
  const documentos = rutas.map((ruta) => ({ ruta, texto: readFileSync(join(raiz, ruta), 'utf8') }))
  return { documentos, indice: readFileSync(join(raiz, NOMBRE_INDICE), 'utf8') }
}

/** Contenido completo del módulo generado. Pura: no toca disco. */
export function generarModulo(documentos: readonly EntradaConocimiento[], indice: string): string {
  const docs = documentos
    .map((d) => `  {\n    ruta: ${JSON.stringify(d.ruta)},\n    texto: ${JSON.stringify(d.texto)},\n  },`)
    .join('\n')
  return [
    '// lib/asistente/conocimiento-generado.ts',
    '// GENERADO por scripts/generar-conocimiento.ts desde conocimiento/asistente/**/*.md. No editar a mano.',
    '// Para actualizarlo: npx tsx scripts/generar-conocimiento.ts',
    '',
    'export const DOCUMENTOS_CONOCIMIENTO: ReadonlyArray<{ readonly ruta: string; readonly texto: string }> = [',
    docs,
    ']',
    '',
    `export const INDICE_CONOCIMIENTO: string = ${JSON.stringify(indice)}`,
    '',
  ].join('\n')
}

// Solo se ejecuta al correr el script directamente, no al importar desde un test.
if (process.argv[1] && /generar-conocimiento\.ts$/.test(process.argv[1])) {
  const { documentos, indice } = leerFuente(RAIZ_CONOCIMIENTO)
  writeFileSync(SALIDA_GENERADA, generarModulo(documentos, indice))
  console.log(`conocimiento generado: ${documentos.length} documentos -> ${SALIDA_GENERADA}`)
}
