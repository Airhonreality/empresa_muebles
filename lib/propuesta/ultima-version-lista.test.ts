// Prueba unitaria del resumen de última versión para la lista del cotizador (O9, F6).
import assert from 'node:assert/strict'
import { resumirUltimasVersiones, type FilaUltimaVersion } from './ultima-version-lista'

function snapshot(bisagra: string): Record<string, unknown> {
  return {
    proyecto: {
      costosOperativos: '0',
      imprevistosInstalacion: '0',
      descuentoComercial: '0',
      ajusteArbitrario: '0',
      aplicaIva: false,
      porcentajeIva: '19',
    },
    espacios: [{ id: 'v-cocina', nombreEspacio: 'Cocina', activa: true, visibleEnPropuestaPublica: true }],
    items: [
      { varianteId: 'v-cocina', catalogoId: 'c1', nombrePersonalizado: null, cantidad: '1', precioUnitario: bisagra, totalLinea: bisagra, esReferencial: false },
    ],
    manoObra: { dev: 0, ens: 0, inst: 0, total: 0 },
    manoObraPorVariante: { 'v-cocina': { dev: 10, ens: 20, inst: 30, total: 60 } },
    catalogoPorId: { c1: { descripcion: 'Bisagra' } },
  }
}

const filas: FilaUltimaVersion[] = [
  { proyectoId: 'p1', version: 1, publicadaEn: '2026-12-01T10:00:00.000Z', snapshotJson: snapshot('100') },
  // Orden de llegada desordenado a propósito: gana la de mayor version, no la última fila.
  { proyectoId: 'p1', version: 3, publicadaEn: '2026-12-10T10:00:00.000Z', snapshotJson: snapshot('340') },
  { proyectoId: 'p1', version: 2, publicadaEn: '2026-12-05T10:00:00.000Z', snapshotJson: snapshot('200') },
  // Snapshot que no se puede interpretar: versión presente, total null.
  { proyectoId: 'p2', version: 1, publicadaEn: '2026-12-02T10:00:00.000Z', snapshotJson: { roto: true } },
]

const r = resumirUltimasVersiones(filas)

// 1) Usa la versión máxima y calcula su total (340 + 60 de mano de obra).
assert.deepEqual(r.p1, { version: 3, publicadaEn: '2026-12-10T10:00:00.000Z', total: 400 })

// 2) Snapshot ilegible: no lanza, total null.
assert.deepEqual(r.p2, { version: 1, publicadaEn: '2026-12-02T10:00:00.000Z', total: null })

// 3) Proyecto sin versiones no aparece en el mapa (la página muestra "Sin propuesta publicada").
assert.equal(r.p3, undefined)

// 4) Sin filas, mapa vacío.
assert.deepEqual(resumirUltimasVersiones([]), {})

// 5) El snapshot de salida no se filtra: solo version, fecha y total.
assert.deepEqual(Object.keys(r.p1).sort(), ['publicadaEn', 'total', 'version'])

console.log('ultima-version-lista: OK')
