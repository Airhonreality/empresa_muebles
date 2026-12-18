// Prueba de integración de pagos concurrentes de obligaciones (corrección B, minimo-3). registrarPagoObligacionAction
// leía monto_pagado y saldo_actual antes de escribirlos: dos pagos simultáneos perdían uno de los dos montos y, sobre la
// misma obligación, podían juntos superar el saldo. Corrección: bloqueo FOR UPDATE de la obligación y saldo con incremento
// SQL. Parte 1: dos pagos simultáneos de obligaciones distintas a la misma cuenta. Parte 2: dos pagos simultáneos sobre la
// misma obligación que juntos superan el saldo: exactamente uno debe ganar.
// Base efímera: npm run test:integracion (lo orquesta scripts/test-integracion.ts), o PRUEBA_INT_DATABASE_URL.
import assert from 'node:assert/strict'
import postgres from 'postgres'
import { crearBaseEfimera, verificarUrlSegura } from '../../db/__pruebas__/base-efimera'
import { sembrar, SEMBRADO } from '../../db/__pruebas__/m2-datos'
import { prepararAcciones } from '../../db/__pruebas__/acciones-prueba'

const RONDAS_CUENTA = 8
const RONDAS_OBLIGACION = 5

async function main() {
  const base = await crearBaseEfimera('pagosatomicos')
  // max > 1: sin varias conexiones no hay carrera real entre las transacciones.
  const raw = postgres(verificarUrlSegura(base.url), { prepare: false, max: 8 })
  let acciones: Awaited<ReturnType<typeof prepararAcciones>> | null = null
  try {
    await sembrar(raw)
    // Saldo holgado: la prueba mide la atomicidad del descuento, no el límite de la cuenta.
    await raw`UPDATE cuentas_financieras SET saldo_actual = 10000000 WHERE id = ${SEMBRADO.cuentaBanco}`
    acciones = await prepararAcciones(base.url)

    const saldoBanco = async () =>
      Number((await raw<{ saldo_actual: string }[]>`SELECT saldo_actual FROM cuentas_financieras WHERE id = ${SEMBRADO.cuentaBanco}`)[0].saldo_actual)
    const crearObligacion = async (monto: number, etiqueta: string) =>
      (await raw<{ id: string }[]>`
        INSERT INTO obligaciones_pendientes (descripcion, origen, monto_total, monto_pagado, fecha_vencimiento, estado)
        VALUES (${etiqueta}, 'proveedor', ${monto}, 0, '2026-12-31', 'pendiente') RETURNING id`)[0].id

    // ── Parte 1: obligaciones distintas, misma cuenta. Cada ronda paga 200000 y 300000 a la vez desde el banco.
    const saldoInicial = await saldoBanco()
    for (let ronda = 1; ronda <= RONDAS_CUENTA; ronda++) {
      const oblA = await crearObligacion(1000000, `B1 A r${ronda}`)
      const oblB = await crearObligacion(1000000, `B1 B r${ronda}`)
      const resultados: PromiseSettledResult<unknown>[] = await Promise.allSettled([
        acciones.f6.registrarPagoObligacionAction(oblA, { monto: '200000', cuentaId: SEMBRADO.cuentaBanco }),
        acciones.f6.registrarPagoObligacionAction(oblB, { monto: '300000', cuentaId: SEMBRADO.cuentaBanco }),
      ])
      for (const r of resultados) {
        assert.equal(r.status, 'fulfilled', `ronda ${ronda}: ambos pagos deben registrarse (${r.status === 'rejected' ? r.reason : ''})`)
      }
    }
    const saldoEsperado = saldoInicial - RONDAS_CUENTA * 500000
    assert.equal(await saldoBanco(), saldoEsperado, 'parte 1: el saldo final descuenta todos los pagos concurrentes')
    console.log(`ok   parte 1: ${RONDAS_CUENTA} rondas de dos pagos simultáneos a la misma cuenta, saldo final ${saldoEsperado}`)

    // ── Parte 2: misma obligación de 1000000. Cada ronda intenta dos pagos de 600000 a la vez: solo uno cabe.
    for (let ronda = 1; ronda <= RONDAS_OBLIGACION; ronda++) {
      const obl = await crearObligacion(1000000, `B2 r${ronda}`)
      const antes = await saldoBanco()
      const resultados: PromiseSettledResult<unknown>[] = await Promise.allSettled([
        acciones.f6.registrarPagoObligacionAction(obl, { monto: '600000', cuentaId: SEMBRADO.cuentaBanco }),
        acciones.f6.registrarPagoObligacionAction(obl, { monto: '600000', cuentaId: SEMBRADO.cuentaBanco }),
      ])
      const ganados = resultados.filter((r) => r.status === 'fulfilled')
      const rechazados = resultados.filter((r): r is PromiseRejectedResult => r.status === 'rejected')
      assert.equal(ganados.length, 1, `ronda ${ronda}: exactamente un pago de 600000 cabe en la obligación de 1000000`)
      assert.equal(rechazados.length, 1, `ronda ${ronda}: el otro pago se rechaza`)
      assert.match((rechazados[0].reason as Error).message, /supera el saldo pendiente/, `ronda ${ronda}: rechazo por saldo`)

      const [fila] = await raw<{ monto_pagado: string; estado: string }[]>`SELECT monto_pagado, estado FROM obligaciones_pendientes WHERE id = ${obl}`
      assert.equal(Number(fila.monto_pagado), 600000, `ronda ${ronda}: monto_pagado = un solo pago`)
      assert.equal(fila.estado, 'parcial', `ronda ${ronda}: estado parcial`)
      const [{ n }] = await raw<{ n: number }[]>`SELECT count(*)::int AS n FROM movimientos_financieros WHERE obligacion_id = ${obl}`
      assert.equal(n, 1, `ronda ${ronda}: un solo movimiento por la obligación`)
      assert.equal(await saldoBanco(), antes - 600000, `ronda ${ronda}: el saldo descuenta solo el pago que ganó`)
    }
    console.log(`ok   parte 2: ${RONDAS_OBLIGACION} rondas de dos pagos simultáneos sobre la misma obligación, uno solo gana`)
  } finally {
    if (acciones) await acciones.cerrar()
    await raw.end()
    await base.destruir()
    console.log(`base ${base.nombre} destruida`)
  }
}

main().catch((e) => {
  console.error('FAIL pagos-atomicos\n', e instanceof Error ? e.message : e)
  process.exit(1)
})
