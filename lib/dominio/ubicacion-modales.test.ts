// Prueba de ubicación (WS-H, deuda técnica cero): fija qué modales de negocio viven en
// components/negocio/ (no en components/veta/) y que ningún import apunta todavía a la ruta antigua.
// La lista se copió de components/veta/ antes de moverla. Si cambia, es un cambio de arquitectura
// que debe revisarse, no un ajuste para "hacer pasar" la prueba.
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

const MODALES_NEGOCIO = [
  'ModalPresentador', 'asesoria-modal', 'asociar-conversion-modal',
  'cuenta-cobro-modal', 'cuenta-financiera-modal', 'cuentas-bancarias-proveedor-modal',
  'detalle-conversion-modal', 'editar-cliente-modal', 'editar-proyecto-modal',
  'item-descriptor-modal', 'item-editor-modal', 'movimiento-financiero-modal',
  'parametros-financieros-modal', 'producto-form-modal', 'product-sheet-modal',
  'proveedor-form-modal', 'proyecto-rapido-modal', 'reportar-garantia-modal',
  'versiones-propuesta-modal', 'visor-version-propuesta',
]

const listar = (dir: string) => readdirSync(path.join(RAIZ, dir)).filter((f) => statSync(path.join(RAIZ, dir, f)).isFile())

// Negocio contiene exactamente los modales movidos y la prueba misma.
const enNegocio = listar('components/negocio').filter((f) => !f.endsWith('.test.ts')).map((f) => f.replace(/\.tsx$/, ''))
assert.deepEqual([...enNegocio].sort(), [...MODALES_NEGOCIO].sort())

// Ninguno sigue en components/veta/.
for (const nombre of MODALES_NEGOCIO) {
  assert.equal(existsSync(path.join(RAIZ, 'components/veta', `${nombre}.tsx`)), false, `${nombre} sigue en components/veta`)
}

// Ningún archivo fuente importa la ruta antigua.
function recorrer(dir: string, acumulado: string[] = []): string[] {
  for (const entrada of readdirSync(dir)) {
    if (['node_modules', '.next', '.git', '.history', 'arnes', 'public'].includes(entrada)) continue
    const completo = path.join(dir, entrada)
    if (statSync(completo).isDirectory()) recorrer(completo, acumulado)
    else if (/\.(tsx?|mjs|js)$/.test(entrada)) acumulado.push(completo)
  }
  return acumulado
}
const antiguos = MODALES_NEGOCIO.map((n) => new RegExp(`components/veta/${n}['"/]`))
for (const archivo of recorrer(RAIZ)) {
  if (archivo.endsWith('ubicacion-modales.test.ts')) continue
  const texto = readFileSync(archivo, 'utf8')
  for (const re of antiguos) {
    assert.equal(re.test(texto), false, `${path.relative(RAIZ, archivo)} importa la ruta antigua (${re.source})`)
  }
}

console.log('ubicacion-modales.test.ts: OK')
