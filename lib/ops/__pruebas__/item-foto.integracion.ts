// Foto propia de un ítem por MCP (ficha.item_agregar y ficha.item_actualizar; lectura en ficha.consultar).
// Como en el ERP, es una sola foto: la columna items_variante.foto_url. Destino item_imagen (carpeta de prefijos.ts, permiso proyectos:escribir).
// Recorrido (HTTP real contra el manejador MCP, base efímera con las migraciones reales):
//   1) alta sin foto: la base guarda null y la lectura no envía el campo.
//   2) alta con foto: la base y la lectura devuelven la misma url.
//   3) edición: una foto nueva reemplaza; omitir el campo no cambia nada; null la quita.
//   4) rechazos (carpeta ajena, subcarpeta y host ajeno, en alta y en edición): la tabla de ítems no cambia.
//   5) origen R2 nuevo: la foto del origen configurado y la del histórico se guardan; un host ajeno, no.
// Correr: /tmp/run_totales.sh <archivo>.
import assert from 'node:assert/strict'
import postgres from 'postgres'
import { crearBaseEfimera, verificarUrlSegura } from '../../db/__pruebas__/base-efimera'
import { SEMBRADO, sembrar } from '../../db/__pruebas__/m2-datos'
import { R2_PUBLIC_DOMAIN } from '../../r2/sanitize'
import { PREFIJO_CATALOGO_PRODUCTO_IMAGEN, PREFIJO_COTIZADOR_ITEM_IMAGEN } from '../../r2/prefijos'
import { abrirArnesMcp } from './arnes-mcp'

/** Un campo sin valor no viene en la lectura (ficha.consultar solo envía lo que tiene valor). */
type ItemLeido = { id: string; fotoUrl?: string | null }

const ORIGEN = R2_PUBLIC_DOMAIN
const ITEM = PREFIJO_COTIZADOR_ITEM_IMAGEN
const MOTIVO_FOTO = 'La foto del ítem debe ser una imagen ya subida con el destino item_imagen'

/** URL de un archivo dentro de una carpeta del bucket. */
const ruta = (origen: string, prefijo: string, nombre: string) => `${origen}/${prefijo.replace(/\/$/, '')}/${nombre}`

async function main() {
  const origenAnterior = process.env.CF_R2_PUBLIC_DOMAIN
  delete process.env.CF_R2_PUBLIC_DOMAIN // origen por defecto en las pruebas 1 a 4
  const base = await crearBaseEfimera('itemfoto')
  process.env.DATABASE_URL = verificarUrlSegura(base.url)
  const raw = postgres(base.url, { prepare: false, max: 2 })
  let arnes: Awaited<ReturnType<typeof abrirArnesMcp>> | null = null
  let pruebas = 0
  try {
    await sembrar(raw)
    arnes = await abrirArnesMcp('item-foto')
    const { llamar, escribir } = arnes

    /** Lectura de la ficha de la cotización sembrada. Deja vigentes espacios, productos e ítems para las escrituras. */
    async function leerFicha(): Promise<{ items: ItemLeido[] }> {
      const r = await llamar('ficha', 'consultar', { cotizacionId: SEMBRADO.proyecto })
      assert.equal(r.ok, true, `ficha.consultar: ${r.texto}`)
      return r.json as { items: ItemLeido[] }
    }

    /** El ítem tal como sale de ficha.consultar, con sus claves. */
    async function itemCrudo(id: string): Promise<ItemLeido> {
      const hallado = (await leerFicha()).items.find((x) => x.id === id)
      assert.ok(hallado, `la ficha devuelve el ítem ${id}`)
      return hallado
    }

    /** El ítem como lo ve la IA: sin foto, el campo llega vacío (null). */
    async function itemLeido(id: string): Promise<{ id: string; fotoUrl: string | null }> {
      const hallado = await itemCrudo(id)
      return { id: hallado.id as string, fotoUrl: hallado.fotoUrl ?? null }
    }

    /** La foto de un ítem tal como está en la tabla. */
    async function fotoDe(id: string): Promise<string | null> {
      const [f] = await raw`SELECT foto_url FROM items_variante WHERE id = ${id}`
      assert.ok(f, `el ítem ${id} existe`)
      return f.foto_url as string | null
    }

    /** Todas las filas de ítems tal cual están: un rechazo no escribe nada. */
    async function instantanea(): Promise<string[]> {
      const filas = await raw`SELECT row_to_json(i)::text AS j FROM items_variante i ORDER BY id`
      return filas.map((f) => f.j as string)
    }

    /** Una escritura que debe rechazarse: la tabla queda igual y el motivo aparece en el texto. */
    async function rechazado(operacion: string, argumentos: Record<string, unknown>, motivo: string): Promise<void> {
      const antes = await instantanea()
      const r = await escribir(operacion, argumentos, 'ficha')
      assert.equal(r.ok, false, `${operacion} debía rechazarse: ${JSON.stringify(argumentos).slice(0, 160)}`)
      assert.ok(r.texto.includes(motivo), `el motivo debe contener "${motivo}", llegó: ${r.texto}`)
      assert.deepEqual(await instantanea(), antes, 'un rechazo no escribió nada')
    }

    /** Alta de un producto del catálogo en el espacio sembrado, con los datos dados además. */
    const agregar = (extra: Record<string, unknown>) => ({
      espacioId: SEMBRADO.espacio,
      productoId: SEMBRADO.productoTablero,
      cantidad: '1',
      ...extra,
    })

    // 1) Alta sin foto.
    await leerFicha()
    const altaSin = await escribir('item_agregar', agregar({}), 'ficha')
    assert.equal(altaSin.ok, true, altaSin.texto)
    const idSin = altaSin.salida.itemId as string
    assert.equal(await fotoDe(idSin), null)
    assert.equal((await itemLeido(idSin)).fotoUrl, null)
    assert.equal('fotoUrl' in (await itemCrudo(idSin)), false, 'sin foto, ficha.consultar no envía el campo')
    pruebas += 1
    console.log('ok   1) alta sin foto: la base y la lectura devuelven null')

    // 2) Alta con foto: la base y la lectura devuelven la misma url.
    const foto = ruta(ORIGEN, ITEM, '9401-tablero.webp')
    await leerFicha()
    const altaCon = await escribir('item_agregar', agregar({ fotoUrl: foto }), 'ficha')
    assert.equal(altaCon.ok, true, altaCon.texto)
    const idCon = altaCon.salida.itemId as string
    assert.equal(await fotoDe(idCon), foto)
    assert.equal((await itemLeido(idCon)).fotoUrl, foto)
    pruebas += 1
    console.log('ok   2) alta con foto: la base y la lectura devuelven la misma url')

    // 3) Edición: una foto nueva reemplaza; omitir el campo no cambia nada; null la quita.
    const nueva = ruta(ORIGEN, ITEM, '9402-nueva.webp')
    await leerFicha()
    const reemplazo = await escribir('item_actualizar', { itemId: idCon, fotoUrl: nueva }, 'ficha')
    assert.equal(reemplazo.ok, true, reemplazo.texto)
    assert.equal(await fotoDe(idCon), nueva)
    await leerFicha()
    const sinCampo = await escribir('item_actualizar', { itemId: idCon, cantidad: '3' }, 'ficha')
    assert.equal(sinCampo.ok, true, sinCampo.texto)
    assert.equal(await fotoDe(idCon), nueva, 'omitir la foto no la cambia')
    await leerFicha()
    const quitada = await escribir('item_actualizar', { itemId: idCon, fotoUrl: null }, 'ficha')
    assert.equal(quitada.ok, true, quitada.texto)
    assert.equal(await fotoDe(idCon), null)
    assert.equal((await itemLeido(idCon)).fotoUrl, null)
    assert.equal('fotoUrl' in (await itemCrudo(idCon)), false, 'una foto quitada deja de aparecer en la lectura')
    pruebas += 1
    console.log('ok   3) edición: una foto nueva reemplaza, omitirla no cambia nada y null la quita')

    // 4) Rechazos: la tabla de ítems no cambia en ninguno.
    await leerFicha()
    await rechazado('item_agregar', agregar({ fotoUrl: ruta(ORIGEN, PREFIJO_CATALOGO_PRODUCTO_IMAGEN, '9403-ajena.webp') }), MOTIVO_FOTO)
    await rechazado('item_agregar', agregar({ fotoUrl: ruta(ORIGEN, ITEM, 'anidada/9404.webp') }), MOTIVO_FOTO)
    await rechazado('item_agregar', agregar({ fotoUrl: ruta('https://otro.example', ITEM, '9405.webp') }), MOTIVO_FOTO)
    await rechazado('item_actualizar', { itemId: idCon, fotoUrl: ruta(ORIGEN, PREFIJO_CATALOGO_PRODUCTO_IMAGEN, '9406-ajena.webp') }, MOTIVO_FOTO)
    await rechazado('item_actualizar', { itemId: idCon, fotoUrl: ruta('https://otro.example', ITEM, '9407.webp') }, MOTIVO_FOTO)
    pruebas += 1
    console.log('ok   4) rechazos: carpeta ajena, subcarpeta y host ajeno, en alta y en edición; la tabla no cambia')

    // 5) Origen R2 nuevo: la foto del origen configurado y la del histórico se guardan; un host ajeno, no.
    const ORIGEN_NUEVO = 'https://fotos-items.test.example'
    process.env.CF_R2_PUBLIC_DOMAIN = ORIGEN_NUEVO
    try {
      const propia = ruta(ORIGEN_NUEVO, ITEM, '9501-propia.webp')
      const historica = ruta(ORIGEN, ITEM, '9502-historica.webp')
      await leerFicha()
      const altaNueva = await escribir('item_agregar', agregar({ fotoUrl: propia }), 'ficha')
      assert.equal(altaNueva.ok, true, altaNueva.texto)
      assert.equal(await fotoDe(altaNueva.salida.itemId as string), propia)
      await leerFicha()
      const conHistorica = await escribir('item_actualizar', { itemId: idCon, fotoUrl: historica }, 'ficha')
      assert.equal(conHistorica.ok, true, conHistorica.texto)
      assert.equal(await fotoDe(idCon), historica, 'la foto del histórico no se pierde')
      await rechazado('item_agregar', agregar({ fotoUrl: ruta('https://otro.example', ITEM, '9503.webp') }), MOTIVO_FOTO)
    } finally {
      delete process.env.CF_R2_PUBLIC_DOMAIN
    }
    pruebas += 1
    console.log('ok   5) origen nuevo: la foto del origen configurado y la del histórico se guardan; host ajeno rechazado')

    console.log(`item-foto: ${pruebas} pruebas pasaron`)
  } finally {
    if (origenAnterior === undefined) delete process.env.CF_R2_PUBLIC_DOMAIN
    else process.env.CF_R2_PUBLIC_DOMAIN = origenAnterior
    if (arnes) await arnes.cerrar()
    await raw.end({ timeout: 5 })
    await base.destruir()
  }
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
