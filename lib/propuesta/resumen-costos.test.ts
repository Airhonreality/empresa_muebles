// Prueba unitaria del resumen de costos compartido (O6, F2).
// Verifica que el cotizador y la propuesta pública den los mismos totales para la misma versión.
import assert from 'node:assert/strict'
import { calcularResumenCostos, seleccionarContractuales, totalesEspacio, type EspacioResumen, type ProyectoResumen } from './resumen-costos'
import { calcularManoObraPropuesta, jornadasDeEspacio, montosManoObra, type EspacioParaManoObra, type TarifasManoObra } from './mano-obra'

const TARIFAS: TarifasManoObra = { tarifaDev: 100, tarifaAssembly: 80, tarifaInstall: 90 }

const PROYECTO: ProyectoResumen = {
  costosOperativos: '120000',
  imprevistosInstalacion: '15000',
  descuentoComercial: '50000',
  ajusteArbitrario: '-2500',
  aplicaIva: true,
  porcentajeIva: '19',
}

interface EspacioFila extends EspacioParaManoObra {
  nombreEspacio: string
}

// Espacios: Cocina con variante activa (y una alternativa), Closet oculto en la propuesta pública.
const espacios: EspacioFila[] = [
  { id: 'v-cocina-a', nombreEspacio: 'Cocina', activa: true, visibleEnPropuestaPublica: true, jornadasDesarrolloTecnico: '2', jornadasEnsamblajeTaller: '3', jornadasInstalacionObra: '1.5' },
  { id: 'v-cocina-b', nombreEspacio: 'Cocina', activa: false, visibleEnPropuestaPublica: true, jornadasDesarrolloTecnico: '9', jornadasEnsamblajeTaller: '9', jornadasInstalacionObra: '9' },
  { id: 'v-closet', nombreEspacio: 'Closet', activa: true, visibleEnPropuestaPublica: false, jornadasDesarrolloTecnico: '4', jornadasEnsamblajeTaller: '0', jornadasInstalacionObra: '2' },
]

// Ítems por variante. Un ítem referencial no entra en los totales.
const itemsPorVariante: Record<string, { esReferencial: boolean; totalLinea: string }[]> = {
  'v-cocina-a': [
    { esReferencial: false, totalLinea: '1250000' },
    { esReferencial: false, totalLinea: '333' },
    { esReferencial: true, totalLinea: '999999' },
  ],
  'v-cocina-b': [{ esReferencial: false, totalLinea: '7777777' }],
  'v-closet': [{ esReferencial: false, totalLinea: '400000' }],
}

// Cotizador: espacios activos desde el store, jornadas y tarifas en vivo, misma selección contractual.
function resumenCotizador(): ReturnType<typeof calcularResumenCostos> {
  const seleccion = seleccionarContractuales(espacios)
  const filas: EspacioResumen[] = seleccion.map((e) => ({
    id: e.id,
    items: itemsPorVariante[e.id] ?? [],
    manoObra: montosManoObra(jornadasDeEspacio(e), TARIFAS),
  }))
  return calcularResumenCostos(filas, PROYECTO)
}

// Propuesta pública: snapshot con los montos de mano de obra por variante (como los sirve el servidor).
function resumenPublicoSnapshot(): ReturnType<typeof calcularResumenCostos> {
  const { manoObraPorVariante } = calcularManoObraPropuesta(espacios, TARIFAS)
  const seleccion = seleccionarContractuales(espacios)
  const filas: EspacioResumen[] = seleccion.map((e) => ({
    id: e.id,
    items: itemsPorVariante[e.id] ?? [],
    manoObra: manoObraPorVariante[e.id],
  }))
  return calcularResumenCostos(filas, PROYECTO)
}

// 1. Mismo conjunto de ítems y espacios: totales idénticos en ambas pantallas.
const cotizador = resumenCotizador()
const publico = resumenPublicoSnapshot()
assert.deepStrictEqual(cotizador.costos, publico.costos)
assert.deepStrictEqual(cotizador.porEspacio, publico.porEspacio)

// 2. Totales esperados a mano. Cocina A: materiales 1250333 (sin referencial), MO = 2*100 + 3*80 + 1.5*90 = 575.
//    Closet oculto: excluido en ambas pantallas (no suma al total general).
assert.equal(cotizador.costos.materialesTotal, 1250333)
assert.equal(cotizador.costos.moTotal, 575)
assert.equal(cotizador.costos.moDev, 200)
assert.equal(cotizador.costos.moEns, 240)
assert.equal(cotizador.costos.moInst, 135)
// Subtotal = 1250333 + 575 + 120000 + 15000 - 50000 - 2500 = 1333408; IVA 19% = 253347.52 -> 253348
assert.equal(cotizador.costos.subtotal, 1333408)
assert.equal(cotizador.costos.iva, 253348)
assert.equal(cotizador.costos.total, 1586756)

// 3. Totales por espacio (materiales, mano de obra, total).
assert.deepStrictEqual(cotizador.porEspacio['v-cocina-a'], { materiales: 1250333, manoObra: 575, total: 1250908 })
assert.equal(cotizador.porEspacio['v-cocina-b'], undefined)
assert.equal(cotizador.porEspacio['v-closet'], undefined)

// 4. Selección contractual: la alternativa no activa y el espacio oculto no entran.
assert.deepStrictEqual(seleccionarContractuales(espacios).map((e) => e.id), ['v-cocina-a'])

// 5. Sin mano de obra ni IVA: el total es la suma de conceptos.
const sinIva = calcularResumenCostos(
  [{ id: 'x', items: [{ esReferencial: false, totalLinea: '1000' }] }],
  { costosOperativos: '0', imprevistosInstalacion: '0', descuentoComercial: '0', ajusteArbitrario: '0', aplicaIva: false, porcentajeIva: '19' },
)
assert.equal(sinIva.costos.iva, 0)
assert.equal(sinIva.costos.total, 1000)
assert.deepStrictEqual(totalesEspacio([{ esReferencial: true, totalLinea: '50' }]), { materiales: 0, manoObra: 0, total: 0 })

console.log('resumen-costos.test.ts: OK')
