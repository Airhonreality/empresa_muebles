// Prueba de coincidencia (F4): el módulo generado debe reflejar exactamente los .md de conocimiento/asistente.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DOCUMENTOS_CONOCIMIENTO, INDICE_CONOCIMIENTO } from './conocimiento-generado'
import { cargarDocumentosDe } from './conocimiento'
import { generarModulo, leerFuente, RAIZ_CONOCIMIENTO, SALIDA_GENERADA } from '../../scripts/generar-conocimiento'

const casos: Array<[string, () => void]> = [
  ['el archivo generado coincide con los .md regenerados en memoria', () => {
    const { documentos, indice } = leerFuente(RAIZ_CONOCIMIENTO)
    const esperado = generarModulo(documentos, indice)
    const enDisco = readFileSync(SALIDA_GENERADA, 'utf8')
    assert.ok(enDisco === esperado, 'lib/asistente/conocimiento-generado.ts no coincide con conocimiento/asistente: ejecuta scripts/generar-conocimiento.ts')
  }],
  ['las constantes exportadas tienen los mismos documentos y el mismo índice que el disco', () => {
    const { documentos, indice } = leerFuente(RAIZ_CONOCIMIENTO)
    assert.deepEqual([...DOCUMENTOS_CONOCIMIENTO], documentos)
    assert.equal(INDICE_CONOCIMIENTO, indice)
  }],
  ['los documentos generados son válidos (encabezado completo)', () => {
    const docs = cargarDocumentosDe(DOCUMENTOS_CONOCIMIENTO)
    assert.equal(docs.length, DOCUMENTOS_CONOCIMIENTO.length, 'todo documento generado debe tener encabezado válido')
    assert.ok(docs.length > 0)
  }],
]

let fallos = 0
for (const [nombre, fn] of casos) {
  try {
    fn()
    console.log(`ok - ${nombre}`)
  } catch (err) {
    fallos++
    console.error(`FALLO - ${nombre}:`, err)
  }
}
if (fallos > 0) process.exit(1)
console.log(`${casos.length} casos ok`)
