// Reglas de negocio que siguen en el producto y que cubría el mock-store antes del lote 5.8 (ver tests/regresion/restauracion-reglas.md):
// retoma de medidas con anomalía (E-16), garantía contractual (R1/R2/R4 y su flujo) y enganche de pedidos web a producción (E-44).
// Las de cronograma, checks, calidad, instalación, acta de entrega y veredicto de schema salieron del producto junto con sus
// pantallas, así que sus pruebas se retiraron. Se ejercitan las Server Actions reales (lib/data/actions/f3.ts y f5.ts)
// contra una base efímera de Postgres. La función pura dentroGarantiaContractual tiene su prueba en lib/modules/garantia/gates.test.ts.
// Correr: npm run test:integracion (lo orquesta scripts/test-integracion.ts).
import assert from 'node:assert/strict'
import postgres from 'postgres'
import { crearBaseEfimera, verificarUrlSegura } from './base-efimera'
import { SEMBRADO, sembrar } from './m2-datos'
import { prepararAcciones, type AccionesPrueba } from './acciones-prueba'

let pasadas = 0
async function caso(nombre: string, fn: () => Promise<void>): Promise<void> {
  await fn()
  pasadas++
  console.log(`ok   ${nombre}`)
}

async function main() {
  const base = await crearBaseEfimera('reglasprod')
  const raw = postgres(verificarUrlSegura(base.url), { prepare: false, max: 1 })
  let acciones: AccionesPrueba | null = null
  try {
    await sembrar(raw)
    acciones = await prepararAcciones(base.url)
    const { core, f3, f5 } = acciones

    // Proyecto creado por la acción real y llevado al estado de la prueba (fijar estado directo: no es el objeto de la prueba).
    const proyectoEn = async (estado: string): Promise<string> => {
      const p = await core.crearProyectoAction({ nombreProyecto: `Proyecto ${estado}`, clienteId: SEMBRADO.clienteGarcia })
      await raw`UPDATE proyectos SET estado = ${estado}::estado_proyecto, fecha_entrada_desarrollo = '2020-01-01' WHERE id = ${p.id}`
      return p.id
    }
    const contar = async (consulta: PromiseLike<{ n: number }[]>) => Number((await consulta)[0]?.n ?? 0)

    // ── Retoma de medidas: una anomalía abre un cambio de contrato que dispara desfase (E-16) ──
    // La deduplicación de guardarRetomaAction compara la descripción con DESCRIPCION_ANOMALIA_RETOMA (ver la prueba siguiente).
    await caso('guardar una retoma con anomalía abre un cambio de contrato que dispara desfase (E-16)', async () => {
      const p = await proyectoEn('en_contrato')
      const r1 = await f3.guardarRetomaAction(p, { medidas: { m1: { alto: 100 } }, anomaliaDetectada: true })
      assert.equal(r1.anomaliaDetectada, true)
      const cambios = await raw<{ dispara_desfase: boolean }[]>`SELECT dispara_desfase FROM cambios_contrato WHERE proyecto_id = ${p}`
      assert.ok(cambios.length >= 1, 'la anomalía abre un cambio de contrato')
      assert.ok(cambios.every((c) => c.dispara_desfase === true), 'el cambio de contrato dispara desfase')
    })

    await caso('guardar dos veces la misma retoma con anomalía deja un solo cambio de contrato (E-16)', async () => {
      const p = await proyectoEn('en_contrato')
      await f3.guardarRetomaAction(p, { medidas: { m1: { alto: 100 } }, anomaliaDetectada: true })
      await f3.guardarRetomaAction(p, { medidas: { m1: { alto: 101 } }, anomaliaDetectada: true })
      const cambios = await raw<{ descripcion: string }[]>`SELECT descripcion FROM cambios_contrato WHERE proyecto_id = ${p}`
      assert.equal(cambios.length, 1, 'el segundo guardado no duplica el cambio de contrato')
    })

    // ── Pedidos web: enganche a producción sin duplicar (E-44) ──
    await caso('enganchar un pedido web crea una OT de producción y no duplica al reintentar (E-44)', async () => {
      const pedido = (await f5.crearPedidoWebAction({ clienteId: SEMBRADO.clienteGarcia, totalPedido: '500000' }))!
      const p = await proyectoEn('armado')
      const enganchado = await f5.engancharPedidoWebAction(pedido.id, p)
      assert.equal(enganchado?.estado, 'enganchado')
      assert.equal(enganchado?.proyectoId, p)
      const ot = () => contar(raw<{ n: number }[]>`SELECT count(*)::int AS n FROM ordenes_trabajo WHERE proyecto_id = ${p} AND tipo = 'produccion' AND pedido_web_id = ${pedido.id}`)
      assert.equal(await ot(), 1)
      await f5.engancharPedidoWebAction(pedido.id, p)
      assert.equal(await ot(), 1, 'el reintento no crea otra orden')
    })

    // ── Garantía ──
    const proyectoEntregado = async (): Promise<string> => {
      const p = await proyectoEn('armado')
      await raw`UPDATE proyectos SET estado = 'entregado'::estado_proyecto WHERE id = ${p}`
      return p
    }

    await caso('reportar garantía exige proyecto entregado', async () => {
      const p = await proyectoEn('armado')
      assert.equal(await f5.reportarCasoGarantiaAction({ proyectoId: p, descripcion: 'Falla' }), null)
    })

    await caso('reportar garantía en proyecto entregado dentro de la ventana contractual lo marca dentro de garantía (R1/R2)', async () => {
      const p = await proyectoEntregado()
      const caso1 = await f5.reportarCasoGarantiaAction({ proyectoId: p, descripcion: 'Cajón no cierra' })
      assert.equal(caso1?.estado, 'reportado')
      assert.equal(caso1?.dentroGarantiaContractual, true)
    })

    await caso('reportar garantía con más de 5 fotos se rechaza (R4)', async () => {
      const p = await proyectoEntregado()
      const seis = ['a', 'b', 'c', 'd', 'e', 'f'].map((k) => ({ url: `https://r2.prueba/${k}.jpg`, alt: k }))
      assert.equal(await f5.reportarCasoGarantiaAction({ proyectoId: p, descripcion: 'Falla', fotos: seis }), null)
    })

    await caso('flujo de garantía: diagnóstico, orden de reparación (OT tipo garantía), resolución y cierre', async () => {
      const p = await proyectoEntregado()
      const c = (await f5.reportarCasoGarantiaAction({ proyectoId: p, descripcion: 'Bisagra suelta' }))!
      assert.equal(await f5.diagnosticarCasoGarantiaAction(c.id, '  '), null, 'un diagnóstico vacío no se acepta')
      assert.equal((await f5.diagnosticarCasoGarantiaAction(c.id, 'Bisagra requiere ajuste'))?.estado, 'diagnosticado')
      assert.equal((await f5.crearOrdenReparacionAction(c.id))?.estado, 'en_reparacion')
      assert.equal(await contar(raw<{ n: number }[]>`SELECT count(*)::int AS n FROM ordenes_trabajo WHERE proyecto_id = ${p} AND tipo = 'garantia'`), 1)
      assert.equal(await f5.resolverCasoGarantiaAction(c.id, ''), null, 'una resolución vacía no se acepta')
      assert.equal((await f5.resolverCasoGarantiaAction(c.id, 'Bisagra reemplazada'))?.estado, 'resuelto')
      assert.equal((await f5.cerrarCasoGarantiaAction(c.id))?.estado, 'cerrado')
    })

    console.log(`\n${pasadas} reglas de retoma, pedidos web y garantía OK.`)
  } finally {
    await acciones?.cerrar()
    await raw.end()
    await base.destruir()
  }
}

main().catch((e) => {
  console.error('FAIL reglas-produccion\n', e instanceof Error ? e.message : e)
  process.exit(1)
})
