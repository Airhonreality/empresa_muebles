// Prueba unitaria de la mano de obra de la propuesta (DT-01) y del filtro de snapshots (DT-01/DT-02).
import assert from 'node:assert/strict'
import { calcularManoObraPropuesta, montosManoObra, sumarMontosManoObra, type EspacioParaManoObra } from './mano-obra'
import { filtrarSnapshotPublico } from './snapshot-publico'

const TARIFAS = { tarifaDev: 100, tarifaAssembly: 80, tarifaInstall: 90 }

function espacio(over: Partial<EspacioParaManoObra> & { id: string }): EspacioParaManoObra {
  return {
    nombreEspacio: 'Cocina',
    activa: true,
    visibleEnPropuestaPublica: true,
    jornadasDesarrolloTecnico: '0',
    jornadasEnsamblajeTaller: '0',
    jornadasInstalacionObra: '0',
    ...over,
  }
}

// 1) Fórmula: jornadas × tarifa por rol.
assert.deepEqual(montosManoObra({ dev: '2', ens: '1.5', inst: null }, TARIFAS), { dev: 200, ens: 120, inst: 0, total: 320 })
assert.deepEqual(sumarMontosManoObra([{ dev: 1, ens: 2, inst: 3, total: 6 }, { dev: 10, ens: 0, inst: 0, total: 10 }]), { dev: 11, ens: 2, inst: 3, total: 16 })

// 2) Selección contractual: activa por espacio, sin variantes ocultas; cada variante queda con su monto.
const cocinaActiva = espacio({ id: 'c1', jornadasDesarrolloTecnico: '1' })
const cocinaAlt = espacio({ id: 'c2', activa: false, jornadasEnsamblajeTaller: '5' })
const banoOculto = espacio({ id: 'b1', nombreEspacio: 'Baño', visibleEnPropuestaPublica: false, jornadasInstalacionObra: '4' })
const calc = calcularManoObraPropuesta([cocinaActiva, cocinaAlt, banoOculto], TARIFAS)
assert.equal(calc.manoObra.total, 100, 'solo la cocina activa cuenta (1 jornada dev)')
assert.equal(calc.manoObraPorVariante.c2?.ens, 400, 'la alternativa tiene su monto propio')
assert.equal(calc.manoObraPorVariante.b1?.inst, 360, 'el espacio oculto tiene monto, fuera del total')

// 3) Snapshot legado con tarifas: se convierte a montos con esas tarifas y no devuelve tarifas.
const legado = {
  proyecto: { id: 'p1', clienteId: 'cli', comercialId: 'u', nombreProyecto: 'X' },
  espacios: [{ ...cocinaActiva, proyectoId: 'p1', plantillaEspacioId: 'pl1' }],
  items: [],
  catalogoPorId: {},
  contrato: { id: 'k1', proyectoId: 'p1', emailAsunto: 'x', emailCuerpo: 'y', holguraDias: 3, codigoContrato: 'C' },
  hitos: [],
  acabadosPorEspacio: {},
  gruposItem: [],
  tarifas: TARIFAS,
} as unknown as Parameters<typeof filtrarSnapshotPublico>[0]
const filtrado = filtrarSnapshotPublico(legado) as unknown as Record<string, unknown> & {
  proyecto: Record<string, unknown>
  espacios: Record<string, unknown>[]
  contrato: Record<string, unknown>
  manoObra: { total: number }
}
assert.ok(!('tarifas' in filtrado), 'sin tarifas')
assert.equal(filtrado.manoObra.total, 100, 'monto de mano de obra con las tarifas congeladas')
assert.equal(filtrado.proyecto.id, 'p1')
assert.ok(!('clienteId' in filtrado.proyecto) && !('comercialId' in filtrado.proyecto), 'sin ids internos de proyecto')
assert.ok(!('plantillaEspacioId' in filtrado.espacios[0]) && !('proyectoId' in filtrado.espacios[0]), 'sin trazabilidad de espacio')
assert.ok(!('emailAsunto' in filtrado.contrato) && !('holguraDias' in filtrado.contrato), 'sin notas internas del contrato')

// 4) Sin tarifas ni montos: error explícito, no un total en cero.
assert.throws(() => filtrarSnapshotPublico({ ...legado, tarifas: undefined } as unknown as Parameters<typeof filtrarSnapshotPublico>[0]), /sin tarifas ni montos/)

console.log('ok   mano-obra: fórmula, selección contractual y snapshot legado')
