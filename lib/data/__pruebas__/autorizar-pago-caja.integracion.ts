// Prueba de integración de autorizarPagoCajaAction con dos autorizaciones simultáneas de la MISMA orden de compra
// (corrección B, minimo-3). Antes, ambas leían la orden en estado 'en_pago' antes de marcarla 'pagada' y cada una
// insertaba su movimiento y descontaba el saldo: la orden se pagaba dos veces. Corrección: bloqueo FOR UPDATE de la
// orden (la segunda espera y ve 'pagada'), de la obligación vinculada, y saldo / monto_pagado con incremento SQL.
// Esperado por ronda: exactamente una autorización devuelve movimiento; el saldo baja una sola vez; una sola fila
// en movimientos_financieros para la orden; la obligación queda pagada una sola vez.
// Base efímera: npm run test:integracion (lo orquesta scripts/test-integracion.ts), o PRUEBA_INT_DATABASE_URL.
import assert from 'node:assert/strict'
import postgres from 'postgres'
import { crearBaseEfimera, verificarUrlSegura } from '../../db/__pruebas__/base-efimera'
import { sembrar, SEMBRADO } from '../../db/__pruebas__/m2-datos'
import { prepararAcciones } from '../../db/__pruebas__/acciones-prueba'

const RONDAS = 5
const MONTO_OC = 600000

async function main() {
  const base = await crearBaseEfimera('autorizarcaja')
  const raw = postgres(verificarUrlSegura(base.url), { prepare: false, max: 8 })
  let acciones: Awaited<ReturnType<typeof prepararAcciones>> | null = null
  try {
    await sembrar(raw)
    acciones = await prepararAcciones(base.url)
    const proveedor = await acciones.f6.crearProveedorAction({ nombre: 'Proveedor prueba autorizar' })

    const saldoBanco = async () =>
      Number((await raw<{ saldo_actual: string }[]>`SELECT saldo_actual FROM cuentas_financieras WHERE id = ${SEMBRADO.cuentaBanco}`)[0].saldo_actual)

    for (let ronda = 1; ronda <= RONDAS; ronda++) {
      const oc: { id: string } = await acciones.f6.crearOrdenCompraAction({
        codigoOrden: `OC-PRUEBA-AUT-${ronda}`, proveedorId: proveedor.id, proyectoId: SEMBRADO.proyecto, montoTotal: String(MONTO_OC),
      })
      await acciones.f6.actualizarEstadoOrdenCompraAction(oc.id, 'en_pago')
      const antes = await saldoBanco()

      const resultados: PromiseSettledResult<unknown>[] = await Promise.allSettled([
        acciones.f6.autorizarPagoCajaAction({ ordenCompraId: oc.id, cuentaId: SEMBRADO.cuentaBanco }),
        acciones.f6.autorizarPagoCajaAction({ ordenCompraId: oc.id, cuentaId: SEMBRADO.cuentaBanco }),
      ])
      for (const r of resultados) {
        assert.equal(r.status, 'fulfilled', `ronda ${ronda}: ninguna autorización debe lanzar (${r.status === 'rejected' ? r.reason : ''})`)
      }
      const pagos = resultados.filter((r): r is PromiseFulfilledResult<unknown> => r.status === 'fulfilled' && r.value !== null)
      assert.equal(pagos.length, 1, `ronda ${ronda}: una sola autorización paga la orden`)

      const [{ n }] = await raw<{ n: number }[]>`SELECT count(*)::int AS n FROM movimientos_financieros WHERE orden_compra_id = ${oc.id}`
      assert.equal(n, 1, `ronda ${ronda}: un solo movimiento para la orden`)
      assert.equal(await saldoBanco(), antes - MONTO_OC, `ronda ${ronda}: el saldo baja una sola vez`)

      const [fila] = await raw<{ monto_pagado: string; estado: string }[]>`
        SELECT o.monto_pagado, o.estado FROM obligaciones_pendientes o WHERE o.orden_compra_id = ${oc.id}`
      assert.equal(Number(fila.monto_pagado), MONTO_OC, `ronda ${ronda}: la obligación se paga una sola vez`)
      assert.equal(fila.estado, 'pagado', `ronda ${ronda}: obligación pagada`)
    }
    console.log(`ok   autorizar-pago-caja: ${RONDAS} rondas de dos autorizaciones simultáneas, cada orden se paga una vez`)
  } finally {
    if (acciones) await acciones.cerrar()
    await raw.end()
    await base.destruir()
    console.log(`base ${base.nombre} destruida`)
  }
}

main().catch((e) => {
  console.error('FAIL autorizar-pago-caja\n', e instanceof Error ? e.message : e)
  process.exit(1)
})
