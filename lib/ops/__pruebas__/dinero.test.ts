// El módulo de dinero de lib/ops re-exporta la función única del cotizador: misma referencia, no copia.
import assert from 'node:assert/strict'
import * as ops from '../dinero'
import * as cotizador from '../../dinero/calculo'

const casos: Array<[string, () => void]> = [
  ['calcularTotalesCotizacion es la misma función que la del cotizador', () => {
    assert.equal(ops.calcularTotalesCotizacion, cotizador.calcularTotalesCotizacion)
  }],
  ['redondearPesos y calcularTotalLinea también son las del cotizador', () => {
    assert.equal(ops.redondearPesos, cotizador.redondearPesos)
    assert.equal(ops.calcularTotalLinea, cotizador.calcularTotalLinea)
  }],
]

let fallos = 0
for (const [nombre, fn] of casos) {
  try {
    fn()
    console.log(`ok - ${nombre}`)
  } catch (err) {
    fallos++
    console.log(`FALLA - ${nombre}\n${(err as Error).message}`)
  }
}
if (fallos > 0) process.exit(1)
