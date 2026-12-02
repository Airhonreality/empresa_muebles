// Reglas de compras y herramientas que cubría el mock-store antes del lote 5.8 (ver tests/regresion/restauracion-reglas.md):
// líneas de orden de compra con una sola vía (D-04), recepción de material con verificación (E-21), y reposición
// de herramientas sin duplicar la OC abierta y sin proveedor (E-45, D-05). Sobre las Server Actions reales de
// lib/data/actions/f4.ts y f6.ts (orden de compra), contra una base efímera de Postgres.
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
  const base = await crearBaseEfimera('reglascompras')
  const raw = postgres(verificarUrlSegura(base.url), { prepare: false, max: 1 })
  let acciones: AccionesPrueba | null = null
  try {
    await sembrar(raw)
    acciones = await prepararAcciones(base.url)
    const { f4, f6 } = acciones

    const proveedor = (nombre: string) => f6.crearProveedorAction({ nombre })
    const ocPara = async (proveedorId: string) => f6.crearOrdenCompraAction({ proveedorId, montoTotal: '500000' })
    const contar = async (consulta: PromiseLike<{ n: number }[]>) => Number((await consulta)[0]?.n ?? 0)

    // ── Líneas de orden de compra: exactamente una vía (D-04) ──
    await caso('una línea de OC debe tener exactamente una vía: catálogo o especificación; ni ambas ni ninguna', async () => {
      const oc = await ocPara((await proveedor('Proveedor vías')).id)
      assert.equal(await f4.crearItemOrdenCompraAction({ ordenCompraId: oc.id, cantidadEsperada: 1 }), null, 'sin vía se rechaza')
      assert.equal(
        await f4.crearItemOrdenCompraAction({ ordenCompraId: oc.id, productoCatalogoId: SEMBRADO.productoTablero, especificacion: 'Tablero a medida', cantidadEsperada: 1 }),
        null,
        'con ambas vías se rechaza',
      )
      const aMedida = await f4.crearItemOrdenCompraAction({ ordenCompraId: oc.id, especificacion: 'Vidrio templado 8mm a medida 1.20x0.80', cantidadEsperada: 2 })
      assert.equal(aMedida?.productoCatalogoId, null)
      assert.equal(aMedida?.especificacion, 'Vidrio templado 8mm a medida 1.20x0.80')
    })

    await caso('crear las líneas desde la lista sugerida agrega una línea por cada sugerido de una vez (D-04, vía de catálogo)', async () => {
      const oc = await ocPara((await proveedor('Proveedor sugeridos')).id)
      const creados = await f4.crearItemsOrdenCompraDesdeSugeridosAction(oc.id, [
        { productoCatalogoId: SEMBRADO.productoTablero, cantidad: 5 },
        { productoCatalogoId: SEMBRADO.productoBisagra, cantidad: 3 },
      ])
      assert.equal(creados.length, 2)
      assert.equal(await contar(raw<{ n: number }[]>`SELECT count(*)::int AS n FROM items_orden_compra WHERE orden_compra_id = ${oc.id}`), 2)
    })

    // ── Recepción de material (E-21, D-04) ──
    await caso('recepción: con checks incompletos y sin descripción de defecto se rechaza; con defecto queda defectuosa', async () => {
      const oc = await ocPara((await proveedor('Proveedor recepción')).id)
      const recepcion = await f4.crearRecepcionMaterialAction({ ordenCompraId: oc.id, proyectoId: null })
      assert.equal(recepcion.estado, 'pendiente')
      assert.equal(await f4.actualizarChecksRecepcionAction(recepcion.id, { checkPedidoBien: true, checkDespachoBien: true, checkMaterial: false }), null)
      const defectuosa = await f4.actualizarChecksRecepcionAction(recepcion.id, {
        checkPedidoBien: true, checkDespachoBien: true, checkMaterial: false, descripcionDefecto: 'Tablero rayado',
      })
      assert.equal(defectuosa?.estado, 'recibido_defectuoso')
    })

    await caso('recepción con los 3 checks en orden: recibido_verificado, OC recibida_verificada y cada línea con lo recibido sin defectos (E-21, D-04)', async () => {
      const oc = await ocPara((await proveedor('Proveedor verificado')).id)
      const linea = await f4.crearItemOrdenCompraAction({ ordenCompraId: oc.id, productoCatalogoId: SEMBRADO.productoTablero, cantidadEsperada: 10 })
      assert.ok(linea)
      const recepcion = await f4.crearRecepcionMaterialAction({ ordenCompraId: oc.id, proyectoId: null })
      const completa = await f4.actualizarChecksRecepcionAction(recepcion.id, { checkPedidoBien: true, checkDespachoBien: true, checkMaterial: true })
      assert.equal(completa?.estado, 'recibido_verificado')
      const [ocFila] = await raw<{ estado: string }[]>`SELECT estado FROM ordenes_compra WHERE id = ${oc.id}`
      assert.equal(ocFila.estado, 'recibida_verificada')
      const [lineaFila] = await raw<{ recibido_cantidad: string; sin_defectos: boolean }[]>`SELECT recibido_cantidad, sin_defectos FROM items_orden_compra WHERE id = ${linea!.id}`
      assert.equal(Number(lineaFila.recibido_cantidad), 10)
      assert.equal(lineaFila.sin_defectos, true)
    })

    // ── Reposición de herramientas (E-45, D-05) ──
    await caso('reponer una herramienta crea una OC operativa (sin proyecto) y no crea otra mientras la primera siga abierta (E-45)', async () => {
      const prov = await proveedor('Proveedor herramientas')
      const herramienta = await f4.crearHerramientaAction({ nombre: 'Taladro', valor: '400000', proveedorId: prov.id })
      const primera = (await f4.reponerHerramientaAction(herramienta.id))!
      assert.equal(primera.ordenCompra.proyectoId, null)
      assert.equal(primera.herramienta.estadoOperativo, 'necesita_reposicion')
      const segunda = (await f4.reponerHerramientaAction(herramienta.id))!
      assert.equal(segunda.ordenCompra.id, primera.ordenCompra.id, 'no duplica la OC abierta')
    })

    await caso('reponer una herramienta sin proveedor asignado no crea una OC con proveedor vacío (D-05)', async () => {
      const herramienta = await f4.crearHerramientaAction({ nombre: 'Escuadra', valor: '50000' })
      assert.equal(herramienta.proveedorId, null)
      assert.equal(await f4.reponerHerramientaAction(herramienta.id), null)
    })

    console.log(`\n${pasadas} reglas de compras y herramientas OK.`)
  } finally {
    await acciones?.cerrar()
    await raw.end()
    await base.destruir()
  }
}

main().catch((e) => {
  console.error('FAIL reglas-compras\n', e instanceof Error ? e.message : e)
  process.exit(1)
})
