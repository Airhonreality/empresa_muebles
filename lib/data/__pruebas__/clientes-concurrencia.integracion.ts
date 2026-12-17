// Prueba de integración de concurrencia en altas de cliente (WS2 / D3): dos crearClienteAction en paralelo con el
// MISMO documento deben dejar un solo cliente. La protección es el bloqueo de transacción por documento
// (bloquearDocumentoCliente en lib/validacion/clientes-reglas.ts): no hay índice único sobre clientes.documento.
// Se repite en 5 rondas (documento distinto en cada una) para dar margen a la carrera.
// Base efímera: npm run test:integracion (lo orquesta scripts/test-integracion.ts), o PRUEBA_INT_DATABASE_URL.
import assert from 'node:assert/strict'
import postgres from 'postgres'
import { crearBaseEfimera, verificarUrlSegura } from '../../db/__pruebas__/base-efimera'
import { sembrar } from '../../db/__pruebas__/m2-datos'
import { prepararAcciones } from '../../db/__pruebas__/acciones-prueba'

const RONDAS = 5

async function main() {
  const base = await crearBaseEfimera('clientesconc')
  // max > 1: sin varias conexiones no hay carrera real entre las dos transacciones.
  const raw = postgres(verificarUrlSegura(base.url), { prepare: false, max: 8 })
  let acciones: Awaited<ReturnType<typeof prepararAcciones>> | null = null
  try {
    await sembrar(raw)
    acciones = await prepararAcciones(base.url)
    const { mensajeDocumentoDuplicado } = await import('../../validacion/clientes-reglas')

    for (let ronda = 1; ronda <= RONDAS; ronda++) {
      const documento = `CONC-${ronda}-${Date.now()}`
      const resultados: PromiseSettledResult<{ id: string }>[] = await Promise.allSettled([
        acciones.core.crearClienteAction({ nombre: `Cliente A r${ronda}`, documento }),
        acciones.core.crearClienteAction({ nombre: `Cliente B r${ronda}`, documento }),
      ])

      const exitosos = resultados.filter((r): r is PromiseFulfilledResult<{ id: string }> => r.status === 'fulfilled')
      const fallidos = resultados.filter((r): r is PromiseRejectedResult => r.status === 'rejected')
      assert.equal(exitosos.length, 1, `ronda ${ronda}: exactamente una alta gana`)
      assert.equal(fallidos.length, 1, `ronda ${ronda}: la otra se rechaza`)
      const idGanador = exitosos[0].value.id
      assert.equal(
        (fallidos[0].reason as Error).message,
        mensajeDocumentoDuplicado(idGanador),
        `ronda ${ronda}: el rechazo usa el mensaje compartido de documento duplicado`,
      )

      const [{ n }] = await raw<{ n: number }[]>`SELECT count(*)::int AS n FROM clientes WHERE documento = ${documento}`
      assert.equal(n, 1, `ronda ${ronda}: queda un solo cliente con ese documento`)
    }

    console.log(`ok   clientes-concurrencia: ${RONDAS} rondas, un solo cliente por documento en paralelo`)
  } finally {
    if (acciones) await acciones.cerrar()
    await raw.end()
    await base.destruir()
    console.log(`base ${base.nombre} destruida`)
  }
}

main().catch((e) => {
  console.error('FAIL clientes-concurrencia\n', e instanceof Error ? e.message : e)
  process.exit(1)
})
