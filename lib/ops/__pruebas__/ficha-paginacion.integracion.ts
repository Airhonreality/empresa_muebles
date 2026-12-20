// Paginación de los ítems en ficha.consultar (itemsDesde). Una cotización que no cabe en una respuesta se lee por páginas.
// Recorrido (HTTP real contra el manejador MCP, base efímera con las migraciones reales):
//   1) la primera página recorta (_recortes) y dice cuántos ítems hay (itemsTotal).
//   2) procedencia: un id inventado no se modifica; un ítem de otra página de la misma cotización sí (la lectura deja
//      vigentes todos sus ítems, como antes de paginar).
//   3) leer todas las páginas: juntas dan todos los ítems, en el orden de la base, sin repetidos.
//   4) una página más allá del final viene vacía, con itemsTotal.
//   5) tras leer su página, el último ítem se modifica.
//   6) itemsDesde negativo se rechaza.
// Correr: /tmp/run_totales.sh <archivo>.
import assert from 'node:assert/strict'
import postgres from 'postgres'
import { crearBaseEfimera, verificarUrlSegura } from '../../db/__pruebas__/base-efimera'
import { SEMBRADO, sembrar } from '../../db/__pruebas__/m2-datos'
import { abrirArnesMcp } from './arnes-mcp'

/** Ítems que se siembran además de los dos de la siembra base. */
const EXTRA = 300
/** Comentario largo: cada ítem pesa lo suficiente para que una lectura completa no quepa en una respuesta. */
const COMENTARIO = 'x'.repeat(500)
const MOTIVO_PROCEDENCIA = 'no viene de una búsqueda reciente tuya'

type Lectura = { items: Array<{ id: string }>; itemsTotal: number; itemsDesde: number }

async function main() {
  const base = await crearBaseEfimera('fichapaginas')
  process.env.DATABASE_URL = verificarUrlSegura(base.url)
  const raw = postgres(base.url, { prepare: false, max: 2 })
  let arnes: Awaited<ReturnType<typeof abrirArnesMcp>> | null = null
  let pruebas = 0
  try {
    await sembrar(raw)
    // Siembra directa de la base efímera, como `sembrar`: la prueba mide la lectura, no la escritura.
    await raw`INSERT INTO items_variante (variante_id, catalogo_id, cantidad, precio_unitario, total_linea, comentario)
      SELECT ${SEMBRADO.espacio}, ${SEMBRADO.productoTablero}, 1, 45000, 45000, ${COMENTARIO} FROM generate_series(1, ${EXTRA})`
    // El orden que la lectura tiene que reproducir: fecha de alta y luego id.
    const orden = (await raw`SELECT id FROM items_variante WHERE variante_id = ${SEMBRADO.espacio} ORDER BY created_at, id`).map(
      (f) => f.id as string,
    )
    const total = orden.length
    assert.equal(total, EXTRA + 2, 'la base tiene la siembra y los ítems nuevos')

    arnes = await abrirArnesMcp('ficha-paginas')
    const { llamar, escribir } = arnes

    /** Lectura de la ficha con la página pedida. */
    async function leer(itemsDesde?: number): Promise<{ ok: boolean; texto: string; lectura: Lectura }> {
      const args: Record<string, unknown> = { cotizacionId: SEMBRADO.proyecto }
      if (itemsDesde !== undefined) args.itemsDesde = itemsDesde
      const r = await llamar('ficha', 'consultar', args)
      return { ok: r.ok, texto: r.texto, lectura: r.json as Lectura }
    }

    // 1) La primera página recorta y dice cuántos ítems hay.
    const primera = await leer()
    assert.equal(primera.ok, true, primera.texto)
    assert.match(primera.texto, /"_recortes"/, 'con tantos ítems pesados la primera página recorta')
    assert.equal(primera.lectura.itemsTotal, total, 'itemsTotal cuenta todos los ítems de la cotización')
    assert.equal(primera.lectura.itemsDesde, 0)
    assert.ok(primera.lectura.items.length > 0 && primera.lectura.items.length < total, 'la página es parcial')
    pruebas += 1
    console.log(`ok   1) primera página: ${primera.lectura.items.length} de ${total} ítems, con _recortes`)

    // 2) Procedencia: un id que ninguna lectura devolvió no se modifica. Los ítems de la cotización sí, también los de
    // páginas no leídas: la lectura los deja vigentes, como antes de paginar (la paginación no cambia el permiso).
    const inventado = '99999999-0000-4000-8000-0000000000ff'
    const falso = await escribir('item_actualizar', { itemId: inventado, cantidad: '2' }, 'ficha')
    assert.equal(falso.ok, false, 'un id inventado no se modifica')
    assert.ok(falso.texto.includes(MOTIVO_PROCEDENCIA), `el motivo debe ser la procedencia, llegó: ${falso.texto}`)
    const ultimo = orden[total - 1]
    const deOtraPagina = await escribir('item_actualizar', { itemId: ultimo, cantidad: '2' }, 'ficha')
    assert.equal(deOtraPagina.ok, true, deOtraPagina.texto)
    pruebas += 1
    console.log('ok   2) procedencia: un id inventado se rechaza; un ítem de otra página de la misma cotización se modifica')

    // 3) Se leen todas las páginas: juntas dan todos los ítems, en el orden de la base, sin repetidos.
    const leidos: string[] = []
    let desde = 0
    let paginas = 0
    for (let guarda = 0; desde < total; guarda += 1) {
      assert.ok(guarda < total, 'la paginación no avanza')
      const pagina = await leer(desde)
      assert.equal(pagina.ok, true, pagina.texto)
      assert.equal(pagina.lectura.itemsDesde, desde, 'la página dice desde dónde viene')
      assert.ok(pagina.lectura.items.length > 0, `la página desde ${desde} viene vacía`)
      leidos.push(...pagina.lectura.items.map((it) => it.id))
      desde += pagina.lectura.items.length
      paginas += 1
    }
    assert.equal(paginas > 1, true, 'con tantos ítems la lectura se hizo por páginas')
    assert.deepEqual(leidos, orden, 'las páginas juntas dan todos los ítems, en el orden de la base, sin repetidos')
    pruebas += 1
    console.log(`ok   3) ${paginas} páginas dan los ${total} ítems, en el mismo orden que la base`)

    // 4) Una página más allá del final viene vacía, con itemsTotal.
    const fuera = await leer(total)
    assert.equal(fuera.ok, true, fuera.texto)
    assert.equal(fuera.lectura.items.length, 0)
    assert.equal(fuera.lectura.itemsTotal, total)
    pruebas += 1
    console.log('ok   4) una página más allá del final viene vacía, con itemsTotal')

    // 5) Tras leer todas las páginas, el último ítem se modifica.
    const leido = await escribir('item_actualizar', { itemId: ultimo, comentario: 'Leído por páginas' }, 'ficha')
    assert.equal(leido.ok, true, leido.texto)
    pruebas += 1
    console.log('ok   5) tras leer todas las páginas, el último ítem se modifica')

    // 6) Un desplazamiento negativo se rechaza en la entrada.
    const negativo = await leer(-1)
    assert.equal(negativo.ok, false, 'itemsDesde negativo se rechaza')
    pruebas += 1
    console.log('ok   6) itemsDesde negativo se rechaza')

    console.log(`ficha-paginacion: ${pruebas} pruebas pasaron`)
  } finally {
    if (arnes) await arnes.cerrar()
    await raw.end({ timeout: 5 })
    await base.destruir()
  }
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
