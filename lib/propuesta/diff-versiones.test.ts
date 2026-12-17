// Prueba unitaria del diff entre versiones publicadas de la propuesta (O1, F4).
import assert from 'node:assert/strict'
import { calcularTotalSnapshot, compararVersiones, type SnapshotComparable } from './diff-versiones'

function base(over: Partial<SnapshotComparable> = {}): SnapshotComparable {
  return {
    proyecto: {
      costosOperativos: '0',
      imprevistosInstalacion: '0',
      descuentoComercial: '0',
      ajusteArbitrario: '0',
      aplicaIva: false,
      porcentajeIva: '19',
    },
    espacios: [
      { id: 'v-cocina', nombreEspacio: 'Cocina', activa: true, visibleEnPropuestaPublica: true },
      { id: 'v-bano', nombreEspacio: 'Baño', activa: true, visibleEnPropuestaPublica: true },
    ],
    items: [
      { varianteId: 'v-cocina', catalogoId: 'c1', nombrePersonalizado: null, cantidad: '2', precioUnitario: '100', totalLinea: '200', esReferencial: false },
      { varianteId: 'v-cocina', catalogoId: 'c2', nombrePersonalizado: 'Mesón', cantidad: '1', precioUnitario: '300', totalLinea: '300', esReferencial: false },
      { varianteId: 'v-bano', catalogoId: 'c3', nombrePersonalizado: null, cantidad: '1', precioUnitario: '50', totalLinea: '50', esReferencial: false },
    ],
    manoObraPorVariante: {
      'v-cocina': { dev: 10, ens: 20, inst: 30, total: 60 },
      'v-bano': { dev: 5, ens: 5, inst: 5, total: 15 },
    },
    catalogoPorId: {
      c1: { descripcion: 'Bisagra' },
      c2: { descripcion: 'Mesón base' },
      c3: { descripcion: 'Grifería' },
    },
    ...over,
  }
}

// 1) Total: materiales + mano de obra de la variante elegida, sin referenciales, con costos del proyecto.
{
  const t = calcularTotalSnapshot(base())
  assert.equal(t.materiales, 550)
  assert.equal(t.manoObra, 75)
  assert.equal(t.total, 625)
}

// 2) Referenciales y variantes no activas no suman al total.
{
  const s = base({
    items: [
      ...base().items,
      { varianteId: 'v-cocina', catalogoId: null, nombrePersonalizado: 'Horno', cantidad: '1', precioUnitario: '999', totalLinea: '999', esReferencial: true },
    ],
    espacios: [
      { id: 'v-cocina', nombreEspacio: 'Cocina', activa: true },
      { id: 'v-cocina-alt', nombreEspacio: 'Cocina', activa: false },
    ],
  })
  assert.equal(calcularTotalSnapshot(s).materiales, 500, 'el referencial de 999 no suma')
  // Regla canónica de materiales (lib/dinero/materiales): un ítem anulado tampoco suma al total del snapshot.
  const conAnulado = {
    ...s,
    items: [
      ...s.items,
      { varianteId: 'v-cocina', catalogoId: null, nombrePersonalizado: 'Anulado', cantidad: '1', precioUnitario: '777', totalLinea: '777', esReferencial: false, anulado: true },
    ],
  }
  assert.equal(calcularTotalSnapshot(conAnulado).materiales, 500, 'el anulado de 777 no suma')
}

// 3) Sin cambios: misma versión contra sí misma.
{
  const d = compararVersiones(base(), base())
  assert.equal(d.sinCambios, true)
  assert.equal(d.total.delta, 0)
  assert.deepEqual(d.items, [])
}

// 4) Cantidad cambiada, precio cambiado, total y delta.
{
  const despues = base({
    items: [
      { varianteId: 'v-cocina', catalogoId: 'c1', nombrePersonalizado: null, cantidad: '3', precioUnitario: '100', totalLinea: '300', esReferencial: false },
      { varianteId: 'v-cocina', catalogoId: 'c2', nombrePersonalizado: 'Mesón', cantidad: '1', precioUnitario: '350', totalLinea: '350', esReferencial: false },
      { varianteId: 'v-bano', catalogoId: 'c3', nombrePersonalizado: null, cantidad: '1', precioUnitario: '50', totalLinea: '50', esReferencial: false },
    ],
  })
  const d = compararVersiones(base(), despues)
  assert.equal(d.sinCambios, false)
  assert.equal(d.total.antes, 625)
  // Bisagra 200 -> 300 (+100), Mesón 300 -> 350 (+50): materiales 550 -> 700, total 625 -> 775.
  assert.equal(d.total.despues, 775)
  assert.equal(d.total.delta, 150)
  assert.equal(d.items.length, 2)
  const bisagra = d.items.find((i) => i.descripcion === 'Bisagra')!
  assert.equal(bisagra.estado, 'cambiado')
  assert.equal(bisagra.espacio, 'Cocina')
  assert.equal(bisagra.antes!.cantidad, 2)
  assert.equal(bisagra.despues!.cantidad, 3)
  const meson = d.items.find((i) => i.descripcion === 'Mesón')!
  assert.equal(meson.antes!.precioUnitario, 300)
  assert.equal(meson.despues!.precioUnitario, 350)
}

// 5) Ítem agregado y quitado; espacio agregado y quitado.
{
  const despues = base({
    items: [
      base().items[0],
      { varianteId: 'v-cocina', catalogoId: 'c9', nombrePersonalizado: null, cantidad: '1', precioUnitario: '80', totalLinea: '80', esReferencial: false },
    ],
    espacios: [
      { id: 'v-cocina', nombreEspacio: 'Cocina', activa: true },
      { id: 'v-lavado', nombreEspacio: 'Lavadero', activa: true },
    ],
    catalogoPorId: { ...base().catalogoPorId, c9: { descripcion: 'Sifón' } },
    manoObraPorVariante: { 'v-cocina': { dev: 10, ens: 20, inst: 30, total: 60 } },
  })
  const d = compararVersiones(base(), despues)
  assert.deepEqual(d.espaciosAgregados, ['Lavadero'])
  assert.deepEqual(d.espaciosQuitados, ['Baño'])
  const grifo = d.items.find((i) => i.descripcion === 'Grifería')!
  assert.equal(grifo.estado, 'quitado')
  assert.equal(grifo.espacio, 'Baño')
  assert.equal(d.items.find((i) => i.descripcion === 'Mesón')!.estado, 'quitado')
  const agregado = d.items.find((i) => i.estado === 'agregado')!
  assert.equal(agregado.descripcion, 'Sifón')
  assert.equal(agregado.antes, null)
}

// 6) Cambio de variante activa dentro del mismo ambiente: se reporta y sus ítems cambian.
{
  const despues = base({
    espacios: [
      { id: 'v-cocina', nombreEspacio: 'Cocina', activa: false },
      { id: 'v-cocina-2', nombreEspacio: 'Cocina', activa: true },
      { id: 'v-bano', nombreEspacio: 'Baño', activa: true },
    ],
    items: [
      ...base().items,
      { varianteId: 'v-cocina-2', catalogoId: 'c1', nombrePersonalizado: null, cantidad: '1', precioUnitario: '100', totalLinea: '100', esReferencial: false },
    ],
  })
  const d = compararVersiones(base(), despues)
  assert.deepEqual(d.espaciosVarianteCambiada, ['Cocina'])
  assert.equal(d.sinCambios, false)
}

// 7) Espacio oculto en la propuesta pública no entra al diff.
{
  const conOculto = base({
    espacios: [
      ...base().espacios,
      { id: 'v-oculto', nombreEspacio: 'Interno', activa: true, visibleEnPropuestaPublica: false },
    ],
    items: [
      ...base().items,
      { varianteId: 'v-oculto', catalogoId: 'c1', nombrePersonalizado: null, cantidad: '9', precioUnitario: '9', totalLinea: '81', esReferencial: false },
    ],
  })
  const d = compararVersiones(base(), conOculto)
  assert.equal(d.sinCambios, true)
  assert.deepEqual(d.espaciosAgregados, [])
}

console.log('diff-versiones: todas las pruebas pasan')
