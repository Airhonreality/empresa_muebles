// Pruebas unitarias puras de totales de la propuesta pública (WS5).
import assert from 'node:assert/strict'
import { totalDeSnapshot, sumarMaterialesContractuales } from './totales-snapshot'

function snapshot(items: Record<string, unknown>[], opciones: { aplicaIva?: boolean; descuento?: string } = {}): Record<string, unknown> {
  return {
    proyecto: {
      costosOperativos: '0',
      imprevistosInstalacion: '0',
      descuentoComercial: opciones.descuento ?? '0',
      ajusteArbitrario: '0',
      aplicaIva: opciones.aplicaIva ?? false,
      porcentajeIva: '19',
    },
    espacios: [{ id: 'v-cocina', nombreEspacio: 'Cocina', activa: true, visibleEnPropuestaPublica: true }],
    items,
    manoObra: { dev: 0, ens: 0, inst: 0, total: 0 },
    manoObraPorVariante: { 'v-cocina': { dev: 10, ens: 20, inst: 30, total: 60 } },
    catalogoPorId: {},
  }
}

function item(totalLinea: string, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return { varianteId: 'v-cocina', catalogoId: null, nombrePersonalizado: 'x', cantidad: '1', precioUnitario: totalLinea, totalLinea, esReferencial: false, ...extra }
}

// --- totalDeSnapshot ---

// Materiales 100 + mano de obra 60, sin IVA ni descuento -> 160.
assert.equal(totalDeSnapshot(snapshot([item('100')])), 160)

// Con IVA 19%: subtotal 160, IVA 30.4 redondeado a pesos (regla de calcularTotalesCotizacion), total 190.
assert.equal(totalDeSnapshot(snapshot([item('100')], { aplicaIva: true })), 190)

// Referenciales no suman al total oficial.
assert.equal(totalDeSnapshot(snapshot([item('100'), item('999', { esReferencial: true })])), 160)

// Snapshot que no se puede interpretar (sin montos de mano de obra) -> null, nunca lanza.
assert.equal(totalDeSnapshot({ basura: true }), null)
assert.equal(totalDeSnapshot(null), null)

// --- sumarMaterialesContractuales ---

// Suma simple.
assert.equal(sumarMaterialesContractuales([{ totalLinea: '100' }, { totalLinea: '50.5' }]), 150.5)

// Anulados y referenciales quedan fuera; el resto suma.
assert.equal(
  sumarMaterialesContractuales([
    { totalLinea: '100' },
    { totalLinea: '400', anulado: true },
    { totalLinea: '300', esReferencial: true },
    { totalLinea: '20', anulado: false, esReferencial: false },
  ]),
  120,
)

// Un ítem anulado Y referencial no se cuenta dos veces ni cambia nada.
assert.equal(sumarMaterialesContractuales([{ totalLinea: '1000', anulado: true, esReferencial: true }]), 0)

// Importes vacíos o no numéricos cuentan como 0 (mismo criterio que la vista).
assert.equal(sumarMaterialesContractuales([{ totalLinea: null }, { totalLinea: '' }, { totalLinea: 'abc' }, { totalLinea: '5' }]), 5)

// Lista vacía.
assert.equal(sumarMaterialesContractuales([]), 0)

console.log('totales-snapshot.test.ts: OK')
