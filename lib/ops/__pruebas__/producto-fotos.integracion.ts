// Ficha de producto por MCP: fotos, ficha técnica, tipo, stock, publicación y campos personalizados.
// Alta (catalogo.producto_crear), edición (catalogo.producto_editar) y lectura (catalogo.producto_consultar).
// La escritura pasa por las mismas reglas que la pantalla (precios y stock; publicar exige imagen) y por el filtro de
// carpeta del MCP: cada foto es hijo directo de la carpeta de fotos del catálogo; cada ficha, de la de fichas técnicas.
// Recorrido (HTTP real contra el manejador MCP, base efímera con las migraciones reales):
//   1) alta mínima con tipo: la base y la lectura guardan el tipo; imágenes y ficha quedan vacías.
//   2) alta completa: la principal va a imagen_url; la galería guarda alt y pie; ficha, stock, publicación y campos.
//   3) rechazos del alta (principal con texto, publicar sin imagen, carpetas cruzadas, subcarpeta, host ajeno, repetida,
//      más de 30, stock negativo, tipo inválido, campo sin clave): la tabla completa queda igual.
//   4) edición de un producto sembrado (su id viene de una búsqueda reciente): omitir no cambia; [] vacía; publicar
//      exige imagen; el reemplazo de imágenes; la ficha; el tipo y los campos personalizados.
//   5) origen R2 nuevo: la foto del origen configurado y la galería y ficha del dominio histórico se guardan;
//      un host ajeno se rechaza.
// Correr: /tmp/run_totales.sh <archivo>.
import assert from 'node:assert/strict'
import postgres from 'postgres'
import { crearBaseEfimera, verificarUrlSegura } from '../../db/__pruebas__/base-efimera'
import { SEMBRADO, sembrar } from '../../db/__pruebas__/m2-datos'
import { R2_PUBLIC_DOMAIN } from '../../r2/sanitize'
import { PREFIJO_CATALOGO_FICHA_TECNICA, PREFIJO_CATALOGO_PRODUCTO_IMAGEN } from '../../r2/prefijos'
import {
  MENSAJE_IMAGEN_REPETIDA,
  MENSAJE_PRINCIPAL_CON_TEXTO,
  MENSAJE_PUBLICAR_SIN_PRECIO_O_IMAGEN,
} from '../../validacion/productos-reglas'
import { abrirArnesMcp, aJson } from './arnes-mcp'

type ImagenLeida = { url: string; alt?: string; pie?: string }
type Campo = { clave: string; valor: string }
type ProductoLeido = {
  id: string
  tipo: string | null
  tieneImagen: boolean
  imagenes: ImagenLeida[]
  fichaTecnicaUrls: string[]
  camposPersonalizados: Campo[]
}

const ORIGEN = R2_PUBLIC_DOMAIN
const FOTOS = PREFIJO_CATALOGO_PRODUCTO_IMAGEN // carpeta de fotos del producto (lib/r2/prefijos.ts)
const FICHAS = PREFIJO_CATALOGO_FICHA_TECNICA // carpeta de fichas técnicas del producto (lib/r2/prefijos.ts)

/** URL de un archivo dentro de una carpeta del bucket. */
const ruta = (origen: string, prefijo: string, nombre: string) => `${origen}/${prefijo.replace(/\/$/, '')}/${nombre}`

async function main() {
  const origenAnterior = process.env.CF_R2_PUBLIC_DOMAIN
  delete process.env.CF_R2_PUBLIC_DOMAIN // origen por defecto en las pruebas 1 a 4
  const base = await crearBaseEfimera('productofotos')
  process.env.DATABASE_URL = verificarUrlSegura(base.url)
  const raw = postgres(base.url, { prepare: false, max: 2 })
  let arnes: Awaited<ReturnType<typeof abrirArnesMcp>> | null = null
  let pruebas = 0
  try {
    await sembrar(raw)
    arnes = await abrirArnesMcp('producto-fotos')
    const { llamar, escribir } = arnes

    /** La lectura que usa la IA (catalogo.producto_consultar). */
    async function productoLeido(id: string): Promise<ProductoLeido> {
      const r = await llamar('catalogo', 'producto_consultar', { id })
      assert.equal(r.ok, true, `producto_consultar: ${r.texto}`)
      return r.json as ProductoLeido
    }

    /** Lo que quedó guardado en la tabla que lee la pantalla (productos_catalogo). */
    async function filaProducto(id: string) {
      const [f] = await raw`SELECT tipo, imagen_url, galeria_imagenes_url, ficha_tecnica_urls, campos_personalizados, publicado_web, stock_actual FROM productos_catalogo WHERE id = ${id}`
      assert.ok(f, `la fila del producto ${id} existe`)
      return {
        tipo: f.tipo as string | null,
        imagenUrl: f.imagen_url as string | null,
        galeria: aJson(f.galeria_imagenes_url) as ImagenLeida[],
        ficha: aJson(f.ficha_tecnica_urls) as string[],
        campos: aJson(f.campos_personalizados) as Campo[],
        publicado: f.publicado_web as boolean,
        stock: f.stock_actual as number,
      }
    }

    /** Todas las filas de productos tal cual están: prueba que un rechazo no escribe nada, ni siquiera un sello de fecha. */
    async function instantanea(): Promise<string[]> {
      const filas = await raw`SELECT row_to_json(p)::text AS j FROM productos_catalogo p ORDER BY id`
      return filas.map((f) => f.j as string)
    }

    /** Una escritura que debe rechazarse: la tabla queda igual y, si se indica, el motivo aparece en el texto. */
    async function rechazada(operacion: string, args: Record<string, unknown>, motivo?: string): Promise<void> {
      const antes = await instantanea()
      const r = await escribir(operacion, args, 'catalogo')
      assert.equal(r.ok, false, `${operacion} debía rechazarse: ${JSON.stringify(args).slice(0, 160)}`)
      if (motivo) assert.ok(r.texto.includes(motivo), `el motivo debe ser "${motivo}", llegó: ${r.texto}`)
      assert.deepEqual(await instantanea(), antes, `${operacion} rechazada no escribió nada`)
    }

    // 1) Alta mínima con tipo: la base y la lectura guardan el tipo; imágenes, ficha y campos quedan vacíos.
    const minimo = await escribir('producto_crear', { descripcion: 'Prueba mínima', precioPublico: '1200', tipo: 'insumo' }, 'catalogo')
    assert.equal(minimo.ok, true, minimo.texto)
    const idMinimo = minimo.salida.productoId as string
    const filaMinimo = await filaProducto(idMinimo)
    assert.equal(filaMinimo.tipo, 'insumo')
    assert.equal(filaMinimo.imagenUrl, null)
    assert.deepEqual(filaMinimo.galeria, [])
    assert.deepEqual(filaMinimo.ficha, [])
    assert.deepEqual(filaMinimo.campos, [])
    assert.equal(filaMinimo.publicado, false)
    assert.equal(filaMinimo.stock, 0)
    const lecturaMinimo = await productoLeido(idMinimo)
    assert.equal(lecturaMinimo.tipo, 'insumo')
    assert.equal(lecturaMinimo.tieneImagen, false)
    assert.deepEqual(lecturaMinimo.imagenes, [])
    assert.deepEqual(lecturaMinimo.fichaTecnicaUrls, [])
    pruebas += 1
    console.log('ok   1) alta mínima con tipo: la base y la lectura guardan el tipo; imágenes y ficha vacías')

    // 2) Alta completa: la principal va a imagen_url; la galería guarda alt y pie; ficha, stock, publicación y campos.
    const principal = { url: ruta(ORIGEN, FOTOS, '2001-tablero.webp') }
    const detalle = { url: ruta(ORIGEN, FOTOS, '2002-tablero-lado.webp'), alt: 'Vista lateral', pie: 'Lado izquierdo' }
    const ficha = ruta(ORIGEN, FICHAS, '2003-ficha.pdf')
    const plano = ruta(ORIGEN, FICHAS, '2004-plano.dwg')
    const completo = await escribir(
      'producto_crear',
      {
        descripcion: 'Tablero completo',
        precioPublico: '45000',
        precioDirecto: '39000',
        tipo: 'producto_fijo',
        stockActual: 5,
        publicadoWeb: true,
        camposPersonalizados: [{ clave: 'Material', valor: 'Melamina' }],
        imagenes: [principal, detalle],
        fichaTecnicaUrls: [ficha, plano],
      },
      'catalogo',
    )
    assert.equal(completo.ok, true, completo.texto)
    const idCompleto = completo.salida.productoId as string
    const filaCompleto = await filaProducto(idCompleto)
    assert.equal(filaCompleto.tipo, 'producto_fijo')
    assert.equal(filaCompleto.imagenUrl, principal.url)
    assert.deepEqual(filaCompleto.galeria, [detalle])
    assert.deepEqual(filaCompleto.ficha, [ficha, plano])
    assert.deepEqual(filaCompleto.campos, [{ clave: 'Material', valor: 'Melamina' }])
    assert.equal(filaCompleto.publicado, true)
    assert.equal(filaCompleto.stock, 5)
    const lecturaCompleto = await productoLeido(idCompleto)
    assert.deepEqual(lecturaCompleto.imagenes, [{ url: principal.url }, detalle])
    assert.equal(lecturaCompleto.tieneImagen, true)
    assert.deepEqual(lecturaCompleto.fichaTecnicaUrls, [ficha, plano])
    assert.deepEqual(lecturaCompleto.camposPersonalizados, [{ clave: 'Material', valor: 'Melamina' }])
    pruebas += 1
    console.log('ok   2) alta completa: principal en imagen_url, galería con alt y pie, ficha, stock, publicación y campos')

    // 3) Rechazos del alta: la tabla completa queda igual en cada caso.
    const base10 = { descripcion: 'Prueba rechazada', precioPublico: '10' }
    await rechazada('producto_crear', { ...base10, imagenes: [{ url: principal.url, alt: 'Con texto' }] }, MENSAJE_PRINCIPAL_CON_TEXTO)
    await rechazada('producto_crear', { ...base10, publicadoWeb: true }, MENSAJE_PUBLICAR_SIN_PRECIO_O_IMAGEN)
    await rechazada('producto_crear', { ...base10, imagenes: [{ url: ruta(ORIGEN, FICHAS, '2005-ficha-como-foto.webp') }] }, 'con el destino de este campo')
    await rechazada('producto_crear', { ...base10, fichaTecnicaUrls: [ruta(ORIGEN, FOTOS, '2006-foto-como-ficha.pdf')] }, 'con el destino de este campo')
    await rechazada('producto_crear', { ...base10, imagenes: [{ url: ruta(ORIGEN, FOTOS, 'anidada/2007.webp') }] }, 'con el destino de este campo')
    await rechazada('producto_crear', { ...base10, imagenes: [{ url: `https://otro.example/${FOTOS}2008.webp` }] }, 'con el destino de este campo')
    await rechazada('producto_crear', { ...base10, imagenes: [principal, principal] }, MENSAJE_IMAGEN_REPETIDA)
    await rechazada('producto_crear', { ...base10, fichaTecnicaUrls: [ficha, ficha] })
    await rechazada(
      'producto_crear',
      { ...base10, imagenes: Array.from({ length: 31 }, (_, i) => ({ url: ruta(ORIGEN, FOTOS, `m${i}.webp`) })) },
      'Máximo 30 fotos por campo.',
    )
    await rechazada('producto_crear', { ...base10, stockActual: -1 }, 'El stock no puede ser negativo')
    await rechazada('producto_crear', { ...base10, stockActual: 2.5 }, 'stockActual debe ser un número entero.')
    await rechazada('producto_crear', { ...base10, tipo: 'otro' }, 'tipo debe ser producto_fijo, insumo, herraje o servicio.')
    await rechazada('producto_crear', { ...base10, publicadoWeb: 'sí' }, 'publicadoWeb debe ser true o false.')
    await rechazada('producto_crear', { ...base10, camposPersonalizados: [{ clave: ' ', valor: 'x' }] }, 'Cada campo personalizado necesita una clave')
    pruebas += 1
    console.log('ok   3) rechazos del alta: principal con texto, publicar sin imagen, carpetas cruzadas, subcarpeta, host ajeno, repetida, más de 30, stock, tipo y campo vacío; nada se escribe')

    // 4) Edición de un producto sembrado. Una búsqueda reciente deja su id vigente (procedencia).
    const TABLERO = SEMBRADO.productoTablero
    const busqueda = await llamar('catalogo', 'productos_buscar', { texto: 'Tablero' })
    assert.equal(busqueda.ok, true, busqueda.texto)
    const hallados = (busqueda.json as { resultados: { id: string }[] }).resultados.map((p) => p.id)
    assert.ok(hallados.includes(TABLERO), 'el tablero sembrado aparece en la búsqueda')

    const fotoTablero = { url: ruta(ORIGEN, FOTOS, '3001-tablero-blanco.webp') }
    const conFoto = await escribir('producto_editar', { productoId: TABLERO, imagenes: [fotoTablero], publicadoWeb: true }, 'catalogo')
    assert.equal(conFoto.ok, true, conFoto.texto)
    let fila = await filaProducto(TABLERO)
    assert.equal(fila.imagenUrl, fotoTablero.url, 'la primera imagen queda como principal')
    assert.equal(fila.publicado, true)

    const sinCambioImagen = await escribir('producto_editar', { productoId: TABLERO, descripcion: 'Tablero melamina blanco 18 mm' }, 'catalogo')
    assert.equal(sinCambioImagen.ok, true, sinCambioImagen.texto)
    fila = await filaProducto(TABLERO)
    assert.equal(fila.imagenUrl, fotoTablero.url, 'omitir las imágenes no las cambia')
    assert.equal(fila.publicado, true, 'omitir la publicación no la cambia')

    await rechazada('producto_editar', { productoId: TABLERO, imagenes: [] }, MENSAJE_PUBLICAR_SIN_PRECIO_O_IMAGEN)
    await rechazada('producto_editar', { productoId: TABLERO, imagenes: [{ url: fotoTablero.url, pie: 'Frente' }] }, MENSAJE_PRINCIPAL_CON_TEXTO)
    await rechazada('producto_editar', { productoId: TABLERO, stockActual: -2 })

    const vaciar = await escribir('producto_editar', { productoId: TABLERO, imagenes: [], publicadoWeb: false }, 'catalogo')
    assert.equal(vaciar.ok, true, vaciar.texto)
    fila = await filaProducto(TABLERO)
    assert.equal(fila.imagenUrl, null, '[] quita la principal')
    assert.deepEqual(fila.galeria, [], '[] vacía la galería')
    assert.equal(fila.publicado, false)

    const frente = { url: ruta(ORIGEN, FOTOS, '3002-tablero-frente.webp') }
    const detalleTablero = { url: ruta(ORIGEN, FOTOS, '3003-tablero-detalle.webp'), alt: 'Detalle del canto' }
    const reemplazo = await escribir('producto_editar', { productoId: TABLERO, imagenes: [frente, detalleTablero] }, 'catalogo')
    assert.equal(reemplazo.ok, true, reemplazo.texto)
    fila = await filaProducto(TABLERO)
    assert.equal(fila.imagenUrl, frente.url)
    assert.deepEqual(fila.galeria, [detalleTablero])
    const lecturaTablero = await productoLeido(TABLERO)
    assert.deepEqual(lecturaTablero.imagenes, [{ url: frente.url }, detalleTablero])
    assert.equal(lecturaTablero.tieneImagen, true)

    const fichaPuesta = await escribir('producto_editar', { productoId: TABLERO, fichaTecnicaUrls: [ficha, plano] }, 'catalogo')
    assert.equal(fichaPuesta.ok, true, fichaPuesta.texto)
    assert.deepEqual((await filaProducto(TABLERO)).ficha, [ficha, plano])
    const conStock = await escribir('producto_editar', { productoId: TABLERO, stockActual: 7 }, 'catalogo')
    assert.equal(conStock.ok, true, conStock.texto)
    fila = await filaProducto(TABLERO)
    assert.deepEqual(fila.ficha, [ficha, plano], 'omitir la ficha no la cambia')
    assert.equal(fila.stock, 7)
    const fichaVacia = await escribir('producto_editar', { productoId: TABLERO, fichaTecnicaUrls: [] }, 'catalogo')
    assert.equal(fichaVacia.ok, true, fichaVacia.texto)
    assert.deepEqual((await filaProducto(TABLERO)).ficha, [], '[] vacía la ficha')

    const conTipo = await escribir(
      'producto_editar',
      { productoId: TABLERO, tipo: 'herraje', camposPersonalizados: [{ clave: 'Acabado', valor: 'Mate' }] },
      'catalogo',
    )
    assert.equal(conTipo.ok, true, conTipo.texto)
    fila = await filaProducto(TABLERO)
    assert.equal(fila.tipo, 'herraje')
    assert.deepEqual(fila.campos, [{ clave: 'Acabado', valor: 'Mate' }])
    const lecturaTipo = await productoLeido(TABLERO)
    assert.equal(lecturaTipo.tipo, 'herraje')
    assert.deepEqual(lecturaTipo.camposPersonalizados, [{ clave: 'Acabado', valor: 'Mate' }])
    const sinTipo = await escribir('producto_editar', { productoId: TABLERO, tipo: null, camposPersonalizados: [] }, 'catalogo')
    assert.equal(sinTipo.ok, true, sinTipo.texto)
    fila = await filaProducto(TABLERO)
    assert.equal(fila.tipo, null, 'null quita el tipo')
    assert.deepEqual(fila.campos, [], '[] vacía los campos personalizados')
    pruebas += 1
    console.log('ok   4) edición: omitir no cambia; [] vacía; publicar exige imagen; reemplazo de imágenes, ficha, tipo y campos')

    // 5) Origen R2 nuevo: la foto del origen configurado y la galería y la ficha del dominio histórico se guardan.
    const ORIGEN_NUEVO = 'https://fotos-alternas.test.example'
    process.env.CF_R2_PUBLIC_DOMAIN = ORIGEN_NUEVO
    try {
      const fotoNueva = { url: ruta(ORIGEN_NUEVO, FOTOS, '4001-nueva.webp') }
      const galeriaHistorica = { url: ruta(ORIGEN, FOTOS, '4002-galeria-historica.webp'), alt: 'Histórica' }
      const fichaHistorica = ruta(ORIGEN, FICHAS, '4003-ficha-historica.pdf')
      const nuevo = await escribir(
        'producto_crear',
        { descripcion: 'Origen nuevo', precioPublico: '300', imagenes: [fotoNueva, galeriaHistorica], fichaTecnicaUrls: [fichaHistorica] },
        'catalogo',
      )
      assert.equal(nuevo.ok, true, nuevo.texto)
      const filaNueva = await filaProducto(nuevo.salida.productoId as string)
      assert.equal(filaNueva.imagenUrl, fotoNueva.url)
      assert.deepEqual(filaNueva.galeria, [galeriaHistorica], 'la galería del dominio histórico no se pierde')
      assert.deepEqual(filaNueva.ficha, [fichaHistorica], 'la ficha del dominio histórico se guarda')
      await rechazada('producto_crear', { ...base10, imagenes: [{ url: `https://otro.example/${FOTOS}4004.webp` }] })
    } finally {
      delete process.env.CF_R2_PUBLIC_DOMAIN
    }
    pruebas += 1
    console.log('ok   5) origen nuevo: foto del origen configurado y galería y ficha del histórico se guardan; host ajeno rechazado')

    console.log(`producto-fotos: ${pruebas} pruebas pasaron (${arnes.sesiones()} tokens usados para no pasar el límite por minuto)`)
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
