// Prueba unitaria de la resolución de tarifas por hora de la propuesta pública (sin base de datos).
// Distingue: parámetro AUSENTE (default legítimo) vs. parámetro PRESENTE e inválido (error).
import assert from 'node:assert/strict'
import { PARAMETROS_DEFAULT } from '@/lib/modules/finanzas'
import { resolverTarifasPublicas, resolverValorTarifa, type FilaParametroTarifa } from './tarifas-publicas'

const fila = (valorNumeric: string | null, valorTexto: string | null = null): FilaParametroTarifa => ({ valorNumeric, valorTexto })

// --- 1) Parámetro AUSENTE: default legítimo (PARAMETROS_DEFAULT), no es error. ---
assert.deepEqual(resolverValorTarifa('valor_hora_desarrollador', 'desarrollador', undefined), {
  ok: true,
  valor: Number(PARAMETROS_DEFAULT.jornadas.valorHoraPorRol.desarrollador),
})
assert.deepEqual(resolverTarifasPublicas({}), { ok: true, tarifas: { tarifaDev: 0, tarifaAssembly: 0, tarifaInstall: 0 } })

// --- 2) Parámetro PRESENTE y VÁLIDO: mismo valor que la lectura anterior (Number(numeric ?? texto)). ---
assert.deepEqual(resolverValorTarifa('k', 'desarrollador', fila('120000.00')), { ok: true, valor: 120000 })
assert.deepEqual(resolverValorTarifa('k', 'desarrollador', fila('95000.50')), { ok: true, valor: 95000.5 })
assert.deepEqual(resolverValorTarifa('k', 'desarrollador', fila('0.00')), { ok: true, valor: 0 })
assert.deepEqual(resolverValorTarifa('k', 'desarrollador', fila(null, '80000')), { ok: true, valor: 80000 })
// valorTexto tiene precedencia sobre valorNumeric (igual que el panel de Finanzas y el cotizador; ver el bloque de precedencia al final).
assert.deepEqual(resolverValorTarifa('k', 'desarrollador', fila('100.00', '999')), { ok: true, valor: 999 })

const tarifasValidas = resolverTarifasPublicas({
  valor_hora_desarrollador: fila('120000.00'),
  valor_hora_carpintero: fila('95000.50'),
  valor_hora_auxiliar: fila('60000.00'),
})
assert.deepEqual(tarifasValidas, { ok: true, tarifas: { tarifaDev: 120000, tarifaAssembly: 95000.5, tarifaInstall: 60000 } })

// Una tarifa ausente y las otras válidas: solo la ausente cae al default (0); no hay error.
assert.deepEqual(
  resolverTarifasPublicas({ valor_hora_carpintero: fila('80000.00') }),
  { ok: true, tarifas: { tarifaDev: 0, tarifaAssembly: 80000, tarifaInstall: 0 } },
)

// --- 3) Parámetro PRESENTE e INVÁLIDO: error explícito, NUNCA default silencioso. ---
const invalidos: Array<[string, FilaParametroTarifa]> = [
  ['texto no numérico', fila(null, 'abc')],
  ['símbolo de moneda', fila(null, '$120000')],
  ['negativo', fila(null, '-5000')],
  ['sin valor (ambos null)', fila(null, null)],
  ['texto vacío', fila(null, '')],
  ['texto de espacios', fila(null, '   ')],
]
for (const [nombre, f] of invalidos) {
  const r = resolverValorTarifa('valor_hora_auxiliar', 'auxiliar', f)
  assert.equal(r.ok, false, `debe ser error: ${nombre}`)
}

// Coma decimal es-CO es VÁLIDA (regla del cotizador): "65000,75" -> 65000.75, no 0 ni error.
assert.deepEqual(resolverValorTarifa('k', 'auxiliar', fila(null, '65000,75')), { ok: true, valor: 65000.75 })

// Un inválido no se oculta por tener otras tarifas válidas: el resultado total es error.
const mixto = resolverTarifasPublicas({
  valor_hora_desarrollador: fila('120000.00'),
  valor_hora_carpintero: fila(null, 'no es monto'),
})
assert.equal(mixto.ok, false)
if (!mixto.ok) {
  assert.equal(mixto.errores.length, 1)
  assert.match(mixto.errores[0] ?? '', /valor_hora_carpintero="no es monto" no es un monto válido/)
}

// Error acumula todas las tarifas inválidas.
const dosInvalidos = resolverTarifasPublicas({
  valor_hora_desarrollador: fila(null, '-1'),
  valor_hora_auxiliar: fila(null, ''),
})
assert.equal(dosInvalidos.ok, false)
if (!dosInvalidos.ok) assert.equal(dosInvalidos.errores.length, 2)

console.log('tarifas-publicas.test.ts: OK')

// Precedencia (integración cero deuda): si ambas columnas tienen valor, gana valorTexto, como en el
// panel de Finanzas (que escribe valorTexto) y en el cotizador. Antes la propuesta leía valorNumeric
// primero y el cliente veía un valor distinto al del cotizador.
assert.deepEqual(resolverValorTarifa('valor_hora_desarrollador', 'desarrollador', fila('100000', '200000')), { ok: true, valor: 200000 })
console.log('tarifas-publicas precedencia: ok')
