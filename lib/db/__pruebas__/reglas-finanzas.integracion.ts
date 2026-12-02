// Reglas de negocio de finanzas que cubría el mock-store antes del lote 5.8 (ver tests/regresion/restauracion-reglas.md):
// movimientos (saldo, proveedor solo en salida, edición, anulación con reverso), pagos de obligaciones, caja
// (E-20, R2), órdenes de compra con obligación automática (C-01) y cuentas de cobro de proveedor (R2, R3, R4).
// Se ejercitan las Server Actions reales (lib/data/actions/f6.ts y f7-tienda.ts) contra una base efímera.
// Correr: npm run test:integracion (lo orquesta scripts/test-integracion.ts).
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import postgres from 'postgres'
import { crearBaseEfimera, verificarUrlSegura } from './base-efimera'
import { SEMBRADO, sembrar } from './m2-datos'
import { prepararAcciones, type AccionesPrueba } from './acciones-prueba'

// Fecha de hoy en formato día: las acciones de caja y pagos la usan como fecha del movimiento.
let pasadas = 0
async function caso(nombre: string, fn: () => Promise<void>): Promise<void> {
  await fn()
  pasadas++
  console.log(`ok   ${nombre}`)
}

async function main() {
  const base = await crearBaseEfimera('reglasfin')
  const raw = postgres(verificarUrlSegura(base.url), { prepare: false, max: 1 })
  let acciones: AccionesPrueba | null = null
  try {
    await sembrar(raw)
    acciones = await prepararAcciones(base.url)
    const { core, f6, f7 } = acciones

    // Cuenta nueva con saldo conocido: cada caso controla sus saldos sin depender de los sembrados.
    const cuentaCon = (saldo: string, tipo = 'caja') => f6.crearCuentaFinancieraAction({ nombre: `Cuenta ${saldo}`, tipo, saldoInicial: saldo })
    const saldoDe = async (cuentaId: string) => Number((await raw<{ saldo_actual: string }[]>`SELECT saldo_actual FROM cuentas_financieras WHERE id = ${cuentaId}`)[0].saldo_actual)
    const contar = async (consulta: PromiseLike<{ n: number }[]>) => Number((await consulta)[0]?.n ?? 0)
    const proveedor = (nombre: string) => f6.crearProveedorAction({ nombre })
    const ocPara = async (proveedorId: string, montoTotal: string, proyectoId: string | null = null) =>
      f6.crearOrdenCompraAction({ proveedorId, montoTotal, proyectoId })

    // ── Movimientos financieros manuales (t-181) ──
    await caso('entrada suma al saldo y queda como crédito en la cuenta destino', async () => {
      const cuenta = await cuentaCon('100000')
      const mov = await f6.crearMovimientoManualAction({
        tipo: 'entrada', fecha: '2026-10-17', descripcion: 'Anticipo cliente', monto: '250000', cuentaId: cuenta.id,
        comprobanteUrl: 'https://r2.prueba/comprobante.jpg',
      })
      assert.equal(mov.tipo, 'credito')
      assert.equal(mov.cuentaDestinoId, cuenta.id)
      assert.equal(mov.cuentaOrigenId, null)
      assert.equal(mov.comprobanteUrl, 'https://r2.prueba/comprobante.jpg')
      assert.equal(await saldoDe(cuenta.id), 350000)
    })

    await caso('salida resta del saldo, queda como débito de la cuenta origen y guarda el proveedor', async () => {
      const cuenta = await cuentaCon('500000')
      const prov = await proveedor('Proveedor herrajes')
      const mov = await f6.crearMovimientoManualAction({
        tipo: 'salida', fecha: '2026-10-17', descripcion: 'Compra de herrajes', monto: '200000', cuentaId: cuenta.id, proveedorId: prov.id,
      })
      assert.equal(mov.tipo, 'debito')
      assert.equal(mov.cuentaOrigenId, cuenta.id)
      assert.equal(mov.cuentaDestinoId, null)
      assert.equal(mov.proveedorId, prov.id)
      assert.equal(await saldoDe(cuenta.id), 300000)
    })

    await caso('el saldo de una cuenta puede quedar negativo (decisión del Supervisor 2026-10-17)', async () => {
      const cuenta = await cuentaCon('100')
      await f6.crearMovimientoManualAction({ tipo: 'salida', fecha: '2026-10-17', descripcion: 'Sobregiro', monto: '500', cuentaId: cuenta.id })
      assert.equal(await saldoDe(cuenta.id), -400)
    })

    await caso('un proveedor solo se asocia a una salida: en una entrada se rechaza; cuenta inexistente se rechaza', async () => {
      const cuenta = await cuentaCon('1000')
      const prov = await proveedor('Proveedor ajeno')
      await assert.rejects(
        () => f6.crearMovimientoManualAction({ tipo: 'entrada', fecha: '2026-10-17', descripcion: 'X', monto: '100', cuentaId: cuenta.id, proveedorId: prov.id }),
        /solo se puede asociar un proveedor a una salida/i,
      )
      await assert.rejects(
        () => f6.crearMovimientoManualAction({ tipo: 'entrada', fecha: '2026-10-17', descripcion: 'X', monto: '100', cuentaId: randomUUID() }),
        /no existe/i,
      )
    })

    await caso('editar una salida completa proveedor y proyecto sin tocar el saldo', async () => {
      const cuenta = await cuentaCon('500000')
      const mov = await f6.crearMovimientoManualAction({ tipo: 'salida', fecha: '2026-10-17', descripcion: 'Compra sin proveedor', monto: '200000', cuentaId: cuenta.id })
      assert.equal(mov.proveedorId, null)
      const prov = await proveedor('Proveedor completado')
      const proyecto = await core.crearProyectoAction({ nombreProyecto: 'Proyecto movimiento', clienteId: SEMBRADO.clienteGarcia })
      const act = await f6.actualizarMovimientoManualAction(mov.id, {
        fecha: '2026-10-18', descripcion: 'Compra con proveedor', monto: '200000', proveedorId: prov.id, proyectoId: proyecto.id,
        comprobanteUrl: 'https://r2.prueba/factura.pdf',
      })
      assert.equal(act?.proveedorId, prov.id)
      assert.equal(act?.proyectoId, proyecto.id)
      assert.equal(act?.descripcion, 'Compra con proveedor')
      assert.equal(await saldoDe(cuenta.id), 300000)
    })

    await caso('si la edición cambia el monto, el saldo se ajusta por la diferencia', async () => {
      const cuenta = await cuentaCon('500000')
      const mov = await f6.crearMovimientoManualAction({ tipo: 'salida', fecha: '2026-10-17', descripcion: 'Compra', monto: '200000', cuentaId: cuenta.id })
      assert.equal(await saldoDe(cuenta.id), 300000)
      await f6.actualizarMovimientoManualAction(mov.id, { fecha: '2026-10-17', descripcion: 'Compra corregida', monto: '350000' })
      assert.equal(await saldoDe(cuenta.id), 150000)
    })

    await caso('editar un movimiento: proveedor en una entrada se rechaza; un id inexistente devuelve null', async () => {
      const cuenta = await cuentaCon('1000')
      const prov = await proveedor('Proveedor en entrada')
      const entrada = await f6.crearMovimientoManualAction({ tipo: 'entrada', fecha: '2026-10-17', descripcion: 'Ingreso', monto: '100', cuentaId: cuenta.id })
      await assert.rejects(
        () => f6.actualizarMovimientoManualAction(entrada.id, { fecha: '2026-10-17', descripcion: 'Ingreso', monto: '100', proveedorId: prov.id }),
        /solo se puede asociar un proveedor a una salida/i,
      )
      assert.equal(await f6.actualizarMovimientoManualAction(randomUUID(), { fecha: '2026-10-17', descripcion: 'X', monto: '1' }), null)
    })

    await caso('anular revierte el saldo, conserva la fila como anulada, es idempotente y no permite editarla', async () => {
      const cuenta = await cuentaCon('500000')
      const mov = await f6.crearMovimientoManualAction({ tipo: 'salida', fecha: '2026-10-17', descripcion: 'Compra', monto: '200000', cuentaId: cuenta.id })
      assert.equal(await saldoDe(cuenta.id), 300000)
      const anulado = await f6.anularMovimientoManualAction(mov.id)
      assert.equal(anulado?.estado, 'anulado')
      assert.equal(await saldoDe(cuenta.id), 500000)
      await f6.anularMovimientoManualAction(mov.id)
      assert.equal(await saldoDe(cuenta.id), 500000, 'anular dos veces no suma el reverso dos veces')
      await assert.rejects(
        () => f6.actualizarMovimientoManualAction(mov.id, { fecha: '2026-10-17', descripcion: 'Editada', monto: '200000' }),
        /anulado/i,
      )
    })

    // ── Órdenes de compra y obligaciones (C-01, E-20, p21) ──
    await caso('crear una orden de compra genera en la misma operación una obligación origen=proveedor pendiente (C-01)', async () => {
      const prov = await proveedor('Proveedor C-01')
      const oc = await ocPara(prov.id, '500000')
      const [obl] = await raw<{ origen: string; estado: string; monto_pagado: string; orden_compra_id: string; proveedor_id: string }[]>`
        SELECT origen, estado, monto_pagado, orden_compra_id, proveedor_id FROM obligaciones_pendientes WHERE orden_compra_id = ${oc.id}`
      assert.ok(obl, 'la obligación queda vinculada a la OC')
      assert.equal(obl.origen, 'proveedor')
      assert.equal(obl.estado, 'pendiente')
      assert.equal(Number(obl.monto_pagado), 0)
      assert.equal(obl.proveedor_id, prov.id)
    })

    await caso('registrar pagos de una obligación: parcial, luego pagado; cada pago crea un movimiento; excederse se rechaza', async () => {
      const prov = await proveedor('Proveedor pagos')
      const oc = await ocPara(prov.id, '1000000')
      const [obl] = await raw<{ id: string }[]>`SELECT id FROM obligaciones_pendientes WHERE orden_compra_id = ${oc.id}`
      const cuenta = await cuentaCon('5000000', 'banco')
      const parcial = await f6.registrarPagoObligacionAction(obl.id, { monto: '400000', cuentaId: cuenta.id })
      assert.equal(parcial?.estado, 'parcial')
      await assert.rejects(() => f6.registrarPagoObligacionAction(obl.id, { monto: '700000', cuentaId: cuenta.id }), /supera el saldo pendiente/)
      await assert.rejects(() => f6.registrarPagoObligacionAction(obl.id, { monto: '0', cuentaId: cuenta.id }), /entero de pesos mayor que cero/)
      const pagado = await f6.registrarPagoObligacionAction(obl.id, { monto: '600000', cuentaId: cuenta.id })
      assert.equal(pagado?.estado, 'pagado')
      assert.equal(await contar(raw<{ n: number }[]>`SELECT count(*)::int AS n FROM movimientos_financieros WHERE cuenta_origen_id = ${cuenta.id}`), 2)
    })

    await caso('autorizar pago de una OC en pago: paga si la caja alcanza, marca la OC pagada y actualiza la obligación vinculada (E-20, p21)', async () => {
      const prov = await proveedor('Proveedor caja')
      const oc = await ocPara(prov.id, '2000000')
      await f6.actualizarEstadoOrdenCompraAction(oc.id, 'en_pago')
      const cuenta = await cuentaCon('10000000', 'banco')
      const mov = await f6.autorizarPagoCajaAction({ ordenCompraId: oc.id, cuentaId: cuenta.id, medioPago: 'transferencia' })
      assert.equal(mov?.tipo, 'debito')
      assert.equal((await raw<{ estado: string }[]>`SELECT estado FROM ordenes_compra WHERE id = ${oc.id}`)[0].estado, 'pagada')
      const [obl] = await raw<{ monto_pagado: string; estado: string }[]>`SELECT monto_pagado, estado FROM obligaciones_pendientes WHERE orden_compra_id = ${oc.id}`
      assert.equal(Number(obl.monto_pagado), 2000000)
      assert.equal(obl.estado, 'pagado')
      assert.equal(await saldoDe(cuenta.id), 8000000)
    })

    await caso('autorizar pago bloqueado por caja insuficiente: la OC no cambia y queda registro de gate de caja bloqueado (R2)', async () => {
      const prov = await proveedor('Proveedor caro')
      const oc = await ocPara(prov.id, '999999999')
      await f6.actualizarEstadoOrdenCompraAction(oc.id, 'en_pago')
      const cuenta = await cuentaCon('100')
      const antes = await contar(raw<{ n: number }[]>`SELECT count(*)::int AS n FROM registros_gate_caja WHERE orden_compra_id = ${oc.id}`)
      assert.equal(await f6.autorizarPagoCajaAction({ ordenCompraId: oc.id, cuentaId: cuenta.id }), null)
      assert.equal((await raw<{ estado: string }[]>`SELECT estado FROM ordenes_compra WHERE id = ${oc.id}`)[0].estado, 'en_pago')
      const registros = await raw<{ bloqueado: boolean }[]>`SELECT bloqueado FROM registros_gate_caja WHERE orden_compra_id = ${oc.id}`
      assert.equal(registros.length, antes + 1)
      assert.equal(registros.at(-1)?.bloqueado, true)
    })

    // ── Cuentas de cobro de proveedor (R2, R3, R4) ──
    await caso('cuenta de cobro sin firma digital se rechaza; con firma crea una obligación origen=proveedor vinculada', async () => {
      const prov = await proveedor('Proveedor cuenta de cobro')
      const obligacionesAntes = await contar(raw<{ n: number }[]>`SELECT count(*)::int AS n FROM obligaciones_pendientes WHERE proveedor_id = ${prov.id}`)
      assert.equal(await f7.crearCuentaCobroProveedorAction({ proveedorId: prov.id, concepto: 'Materiales', valor: '500000', firmaDigital: '', fechaEmision: '2026-08-10' }), null, 'R4: firma digital requerida')
      const cuenta = await f7.crearCuentaCobroProveedorAction({ proveedorId: prov.id, concepto: 'Materiales', valor: '500000', firmaDigital: 'firma-x', fechaEmision: '2026-08-10' })
      assert.equal(cuenta?.estado, 'emitida')
      assert.ok(cuenta?.obligacionId, 'la cuenta queda vinculada a su obligación')
      assert.equal(await contar(raw<{ n: number }[]>`SELECT count(*)::int AS n FROM obligaciones_pendientes WHERE proveedor_id = ${prov.id}`), obligacionesAntes + 1)
    })

    await caso('vincular una OC a una cuenta de cobro exige el mismo proveedor (R3)', async () => {
      const prov = await proveedor('Proveedor vínculo')
      const otro = await proveedor('Otro proveedor')
      const cuenta = (await f7.crearCuentaCobroProveedorAction({ proveedorId: prov.id, concepto: 'Materiales', valor: '500000', firmaDigital: 'firma', fechaEmision: '2026-08-10' }))!
      const ocAjena = await ocPara(otro.id, '500000')
      const ocPropia = await ocPara(prov.id, '500000')
      assert.equal(await f7.vincularOcCuentaCobroAction(cuenta.id, ocAjena.id), null)
      assert.equal((await f7.vincularOcCuentaCobroAction(cuenta.id, ocPropia.id))?.estado, 'vinculada')
    })

    await caso('marcar pagada una cuenta de cobro exige el movimiento de pago de su obligación (sin pago: null)', async () => {
      const prov = await proveedor('Proveedor marcar pagada')
      const cuenta = (await f7.crearCuentaCobroProveedorAction({ proveedorId: prov.id, concepto: 'Factura', valor: '200000', firmaDigital: 'sig', fechaEmision: '2026-08-10' }))!
      assert.equal(await f7.marcarPagadaCuentaCobroAction(cuenta.id), null, 'sin movimiento de pago no se marca')
      const banco = await cuentaCon('5000000', 'banco')
      await f6.registrarPagoObligacionAction(cuenta.obligacionId!, { monto: '200000', cuentaId: banco.id })
      assert.equal((await f7.marcarPagadaCuentaCobroAction(cuenta.id))?.estado, 'pagada')
    })

    await caso('cuenta de cobro sin obligación vinculada (dato heredado) no se marca pagada', async () => {
      const prov = await proveedor('Proveedor legado')
      const cuenta = (await f7.crearCuentaCobroProveedorAction({ proveedorId: prov.id, concepto: 'Legado', valor: '100000', firmaDigital: 'sig', fechaEmision: '2026-08-10' }))!
      await raw`UPDATE cuentas_cobro_proveedor SET obligacion_id = NULL WHERE id = ${cuenta.id}`
      assert.equal(await f7.marcarPagadaCuentaCobroAction(cuenta.id), null)
    })

    console.log(`\n${pasadas} reglas de finanzas OK.`)
  } finally {
    await acciones?.cerrar()
    await raw.end()
    await base.destruir()
  }
}

main().catch((e) => {
  console.error('FAIL reglas-finanzas\n', e instanceof Error ? e.message : e)
  process.exit(1)
})
