// Listados sin texto y paginación con `desde` por el MCP: clientes.buscar y catalogo.productos_buscar. Antes exigían texto,
// así que la IA no podía recorrer todos los clientes ni el catálogo. Recorrido (HTTP real contra el manejador MCP, base
// efímera con las migraciones reales):
//   1) clientes sin texto: las páginas juntas dan todos los clientes, sin repetidos, en el orden estable (etiqueta e id).
//   2) clientes con texto: la misma paginación sobre las coincidencias.
//   3) productos sin texto: solo vigentes con precio público, en orden estable, todos paginados.
//   4) texto vacío se rechaza; desde negativo se rechaza.
//   5) desde más allá del final viene vacío, con el total intacto.
// Correr: /tmp/run_totales.sh <archivo>.
import assert from 'node:assert/strict'
import postgres from 'postgres'
import { crearBaseEfimera, verificarUrlSegura } from '../../db/__pruebas__/base-efimera'
import { sembrar } from '../../db/__pruebas__/m2-datos'
import { abrirArnesMcp } from './arnes-mcp'
import { ordenEstablePorEtiqueta } from '../busqueda'

const CLIENTES_EXTRA = 24
const PRODUCTOS_EXTRA = 14

type Fila = { id: string; etiqueta: string }
type Resultado = { total: number; resultados: Array<{ id: string }> }

async function main() {
  const base = await crearBaseEfimera('listadossintexto')
  process.env.DATABASE_URL = verificarUrlSegura(base.url)
  const raw = postgres(base.url, { prepare: false, max: 2 })
  let arnes: Awaited<ReturnType<typeof abrirArnesMcp>> | null = null
  let pruebas = 0
  try {
    await sembrar(raw)
    await raw`INSERT INTO clientes (nombre) SELECT 'Cliente ' || lpad(g::text, 2, '0') FROM generate_series(1, ${CLIENTES_EXTRA}) g`
    await raw`INSERT INTO productos_catalogo (sku, descripcion, precio_publico, unidad_medida, anulado)
      SELECT 'LST-' || g, 'Producto listado ' || lpad(g::text, 2, '0'), 1000 + g, 'ud', false FROM generate_series(1, ${PRODUCTOS_EXTRA}) g`
    // Sin precio público: no se puede cotizar, así que el listado del MCP no lo muestra.
    await raw`INSERT INTO productos_catalogo (sku, descripcion, precio_publico, unidad_medida, anulado) VALUES ('LST-SIN-PRECIO', 'Producto sin precio', NULL, 'ud', false)`

    // Lo que tiene que devolver cada listado, con el mismo orden que la operación: etiqueta en español y, si empata, id.
    const clientesFilas = await raw<{ id: string; nombre: string; documento: string | null }[]>`SELECT id, nombre, documento FROM clientes`
    const clientesEsperados: Fila[] = clientesFilas.map((c) => ({ id: c.id, etiqueta: c.documento ? `${c.nombre} (${c.documento})` : c.nombre }))
    clientesEsperados.sort(ordenEstablePorEtiqueta((f: Fila) => f.etiqueta, (f: Fila) => f.id))
    const productosFilas = await raw<{ id: string; descripcion: string }[]>`SELECT id, descripcion FROM productos_catalogo WHERE anulado = false AND precio_publico IS NOT NULL`
    const productosEsperados: Fila[] = productosFilas.map((p) => ({ id: p.id, etiqueta: p.descripcion }))
    productosEsperados.sort(ordenEstablePorEtiqueta((f: Fila) => f.etiqueta, (f: Fila) => f.id))
    const clientesExtraIds = new Set(
      (await raw<{ id: string }[]>`SELECT id FROM clientes WHERE nombre LIKE 'Cliente %'`).map((c) => c.id),
    )
    assert.equal(clientesEsperados.length, 2 + CLIENTES_EXTRA, 'la siembra y los clientes nuevos')
    assert.equal(productosEsperados.length, 2 + PRODUCTOS_EXTRA, 'solo los vigentes con precio (sin el anulado ni el sin precio)')

    arnes = await abrirArnesMcp('listados-sin-texto')
    const { llamar } = arnes

    /** Recorre todas las páginas de un listado: pide desde con lo ya recibido, hasta llegar a total. */
    async function paginar(dominio: string, op: string, args: Record<string, unknown>, limite: number) {
      const ids: string[] = []
      let desde = 0
      let total = -1
      for (let guarda = 0; guarda < 100; guarda += 1) {
        const r = await llamar(dominio, op, { ...args, limite, desde })
        assert.equal(r.ok, true, r.texto)
        const pagina = r.json as Resultado
        total = pagina.total
        if (pagina.resultados.length === 0) break
        ids.push(...pagina.resultados.map((x) => x.id))
        desde += pagina.resultados.length
        if (desde >= total) break
      }
      return { ids, total }
    }

    // 1) Clientes sin texto: todos, en orden, sin repetidos.
    const todos = await paginar('clientes', 'buscar', {}, 10)
    assert.equal(todos.total, clientesEsperados.length, 'total = todos los clientes')
    assert.equal(new Set(todos.ids).size, todos.ids.length, 'ningún cliente se repite entre páginas')
    assert.deepEqual(todos.ids, clientesEsperados.map((f) => f.id), 'las páginas juntas dan los clientes en el orden estable')
    pruebas += 1
    console.log(`ok   1) clientes sin texto: ${todos.ids.length} de ${todos.total} en el orden estable, sin repetidos`)

    // 2) Clientes con texto: las coincidencias se paginan igual.
    const coincidencias = await paginar('clientes', 'buscar', { texto: 'Cliente' }, 5)
    assert.equal(coincidencias.total, CLIENTES_EXTRA, 'el texto coincide con los clientes nuevos')
    assert.equal(new Set(coincidencias.ids).size, coincidencias.ids.length, 'sin repetidos con texto')
    assert.deepEqual(new Set(coincidencias.ids), clientesExtraIds, 'los que devuelve el texto son los clientes nuevos')
    pruebas += 1
    console.log(`ok   2) clientes con texto: ${coincidencias.ids.length} coincidencias paginadas de 5 en 5`)

    // 3) Productos sin texto: solo vigentes con precio, en orden, todos paginados.
    const productos = await paginar('catalogo', 'productos_buscar', {}, 5)
    assert.equal(productos.total, productosEsperados.length, 'total = vigentes con precio')
    assert.equal(new Set(productos.ids).size, productos.ids.length, 'ningún producto se repite entre páginas')
    assert.deepEqual(productos.ids, productosEsperados.map((f) => f.id), 'las páginas juntas dan los productos vigentes en orden estable')
    pruebas += 1
    console.log(`ok   3) productos sin texto: ${productos.ids.length} vigentes con precio, en orden estable`)

    // 4) Entradas que no tienen sentido: texto vacío y desde negativo.
    const textoVacio = await llamar('clientes', 'buscar', { texto: '   ' })
    assert.equal(textoVacio.ok, false, 'un texto solo con espacios no lista: se rechaza')
    const negativo = await llamar('catalogo', 'productos_buscar', { desde: -1 })
    assert.equal(negativo.ok, false, 'desde negativo se rechaza')
    pruebas += 1
    console.log('ok   4) texto vacío y desde negativo se rechazan')

    // 5) Más allá del final: vacío, con el total intacto.
    const fuera = await llamar('clientes', 'buscar', { limite: 10, desde: clientesEsperados.length })
    assert.equal(fuera.ok, true, fuera.texto)
    assert.equal((fuera.json as Resultado).resultados.length, 0)
    assert.equal((fuera.json as Resultado).total, clientesEsperados.length)
    pruebas += 1
    console.log('ok   5) desde más allá del final viene vacío, con el total')

    console.log(`listados-sin-texto: ${pruebas} pruebas pasaron`)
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
