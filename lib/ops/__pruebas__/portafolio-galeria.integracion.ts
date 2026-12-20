// Galería y portada de una entrada del portafolio por MCP (marketing.portafolio_crear y marketing.portafolio_actualizar).
// Las dos usan el destino portafolio_imagen (carpeta del portafolio, tomada de prefijos.ts). Una misma foto no puede repetirse.
// Recorrido (HTTP real contra el manejador MCP, base efímera con las migraciones reales):
//   1) alta sin galería ni portada: la base guarda lista vacía y portada null; el listado lo devuelve igual.
//   2) alta con portada y dos fotos (alt y pie): la base y el listado devuelven lo mismo.
//   3) edición: la galería reemplaza la anterior; una lista vacía la vacía; null quita la portada.
//   4) rechazos (31 fotos, repetida, carpeta ajena, host ajeno, portada de fuera o de otra carpeta): la tabla no cambia.
//   5) origen R2 nuevo: la portada y la galería del origen configurado se guardan; la del histórico también; un host ajeno, no.
// Correr: /tmp/run_totales.sh <archivo>.
import assert from 'node:assert/strict'
import postgres from 'postgres'
import { crearBaseEfimera, verificarUrlSegura } from '../../db/__pruebas__/base-efimera'
import { sembrar } from '../../db/__pruebas__/m2-datos'
import { R2_PUBLIC_DOMAIN } from '../../r2/sanitize'
import { PREFIJO_CATALOGO_PRODUCTO_IMAGEN, PREFIJO_PORTAFOLIO_FICHA } from '../../r2/prefijos'
import { abrirArnesMcp, aJson } from './arnes-mcp'

type FotoLeida = { url: string; alt?: string; pie?: string }
type EntradaLeida = { id: string; galeria: FotoLeida[]; imagenPortafolioUrl: string | null }

const ORIGEN = R2_PUBLIC_DOMAIN
const PORTAFOLIO = PREFIJO_PORTAFOLIO_FICHA
const MOTIVO_PORTADA = 'La portada debe ser una foto ya subida con el destino portafolio_imagen'

/** URL de un archivo dentro de una carpeta del bucket. */
const ruta = (origen: string, prefijo: string, nombre: string) => `${origen}/${prefijo.replace(/\/$/, '')}/${nombre}`

async function main() {
  const origenAnterior = process.env.CF_R2_PUBLIC_DOMAIN
  delete process.env.CF_R2_PUBLIC_DOMAIN // origen por defecto en las pruebas 1 a 4
  const base = await crearBaseEfimera('portafoliogaleria')
  process.env.DATABASE_URL = verificarUrlSegura(base.url)
  const raw = postgres(base.url, { prepare: false, max: 2 })
  let arnes: Awaited<ReturnType<typeof abrirArnesMcp>> | null = null
  let pruebas = 0
  try {
    await sembrar(raw)
    arnes = await abrirArnesMcp('portafolio-galeria')
    const { llamar, escribir } = arnes

    /** Lo que quedó guardado en la tabla portafolio. */
    async function filaDe(id: string): Promise<{ galeria: FotoLeida[]; portada: string | null }> {
      const [f] = await raw`SELECT galeria_portafolio_url, imagen_portafolio_url FROM portafolio WHERE id = ${id}`
      assert.ok(f, `la fila ${id} existe`)
      return { galeria: aJson(f.galeria_portafolio_url) as FotoLeida[], portada: f.imagen_portafolio_url as string | null }
    }

    /** La entrada tal como la ve la IA: marketing.portafolio_listar por el título. Así también procede la edición. */
    async function leidaPorMcp(titulo: string, id: string): Promise<EntradaLeida> {
      const r = await llamar('marketing', 'portafolio_listar', { texto: titulo })
      assert.equal(r.ok, true, r.texto)
      const hallada = (r.json as { resultados: EntradaLeida[] }).resultados.find((x) => x.id === id)
      assert.ok(hallada, `el listado devuelve la entrada ${id}`)
      return hallada
    }

    /** Todas las filas del portafolio tal cual están: un rechazo no escribe nada. */
    async function instantanea(): Promise<string[]> {
      const filas = await raw`SELECT row_to_json(p)::text AS j FROM portafolio p ORDER BY id`
      return filas.map((f) => f.j as string)
    }

    /** Una escritura que debe rechazarse: la tabla queda igual y el motivo, si se indica, aparece en el texto. */
    async function rechazado(operacion: string, argumentos: Record<string, unknown>, motivo: string): Promise<void> {
      const antes = await instantanea()
      const r = await escribir(operacion, argumentos, 'marketing')
      assert.equal(r.ok, false, `${operacion} debía rechazarse: ${JSON.stringify(argumentos).slice(0, 160)}`)
      assert.ok(r.texto.includes(motivo), `el motivo debe contener "${motivo}", llegó: ${r.texto}`)
      assert.deepEqual(await instantanea(), antes, 'un rechazo no escribió nada')
    }

    const altaBase = { categoriaEspacio: 'Cocinas' }

    // 1) Alta sin galería ni portada.
    const tituloA = 'Cocina prueba A'
    const altaA = await escribir('portafolio_crear', { ...altaBase, titulo: tituloA }, 'marketing')
    assert.equal(altaA.ok, true, altaA.texto)
    const idA = altaA.salida.portafolioId as string
    assert.deepEqual(await filaDe(idA), { galeria: [], portada: null })
    const vistaA = await leidaPorMcp(tituloA, idA)
    assert.deepEqual(vistaA.galeria, [])
    assert.equal(vistaA.imagenPortafolioUrl, null)
    pruebas += 1
    console.log('ok   1) alta sin galería ni portada: la base y el listado guardan lista vacía y portada null')

    // 2) Alta con portada y dos fotos (alt y pie): la base y el listado devuelven lo mismo.
    const tituloB = 'Cocina prueba B'
    const portada = { url: ruta(ORIGEN, PORTAFOLIO, '9001-portada.webp') }
    const foto1 = { url: ruta(ORIGEN, PORTAFOLIO, '9002-a.webp'), alt: 'Vista general', pie: 'Lado norte' }
    const foto2 = { url: ruta(ORIGEN, PORTAFOLIO, '9003-b.webp') }
    const altaB = await escribir(
      'portafolio_crear',
      { ...altaBase, titulo: tituloB, imagenPortafolioUrl: portada.url, galeria: [foto1, foto2] },
      'marketing',
    )
    assert.equal(altaB.ok, true, altaB.texto)
    const idB = altaB.salida.portafolioId as string
    assert.deepEqual(await filaDe(idB), { galeria: [foto1, foto2], portada: portada.url })
    const vistaB = await leidaPorMcp(tituloB, idB)
    assert.deepEqual(vistaB.galeria, [foto1, foto2])
    assert.equal(vistaB.imagenPortafolioUrl, portada.url)
    pruebas += 1
    console.log('ok   2) alta con portada y dos fotos (alt y pie): la base y el listado devuelven lo mismo')

    // 3) Edición: la galería reemplaza la anterior; una lista vacía la vacía; null quita la portada.
    const foto3 = { url: ruta(ORIGEN, PORTAFOLIO, '9004-nueva.webp'), pie: 'Vista de la barra' }
    await leidaPorMcp(tituloB, idB) // procedencia: la edición exige una lectura reciente de la entrada
    const reemplazo = await escribir('portafolio_actualizar', { portafolioId: idB, galeria: [foto3] }, 'marketing')
    assert.equal(reemplazo.ok, true, reemplazo.texto)
    assert.deepEqual(await filaDe(idB), { galeria: [foto3], portada: portada.url }, 'la portada no cambia si no se indica')
    assert.deepEqual((await leidaPorMcp(tituloB, idB)).galeria, [foto3])

    await leidaPorMcp(tituloB, idB)
    const vaciada = await escribir('portafolio_actualizar', { portafolioId: idB, galeria: [] }, 'marketing')
    assert.equal(vaciada.ok, true, vaciada.texto)
    assert.deepEqual(await filaDe(idB), { galeria: [], portada: portada.url })

    await leidaPorMcp(tituloB, idB)
    const sinPortada = await escribir('portafolio_actualizar', { portafolioId: idB, imagenPortafolioUrl: null }, 'marketing')
    assert.equal(sinPortada.ok, true, sinPortada.texto)
    assert.deepEqual(await filaDe(idB), { galeria: [], portada: null })
    assert.equal((await leidaPorMcp(tituloB, idB)).imagenPortafolioUrl, null)
    pruebas += 1
    console.log('ok   3) edición: la galería reemplaza, una lista vacía la vacía, null quita la portada')

    // 4) Rechazos: la tabla no cambia en ninguno.
    const tituloC = 'Cocina prueba C'
    const altaC = { ...altaBase, titulo: tituloC }
    const muchas = Array.from({ length: 31 }, (_, i) => ({ url: ruta(ORIGEN, PORTAFOLIO, `7${i}-foto.webp`) }))
    await rechazado('portafolio_crear', { ...altaC, galeria: muchas }, 'Máximo 30 fotos por campo.')
    await rechazado('portafolio_crear', { ...altaC, galeria: [foto1, foto1] }, 'Una misma foto no puede repetirse en la lista.')
    await rechazado('portafolio_crear', { ...altaC, galeria: [{ url: ruta(ORIGEN, PREFIJO_CATALOGO_PRODUCTO_IMAGEN, '7001-ajena.webp') }] }, 'con el destino de este campo')
    await rechazado('portafolio_crear', { ...altaC, galeria: [{ url: `https://otro.example/${PORTAFOLIO}/7002.webp` }] }, 'con el destino de este campo')
    await rechazado('portafolio_crear', { ...altaC, imagenPortafolioUrl: 'https://otro.example/portada.webp' }, MOTIVO_PORTADA)
    await rechazado('portafolio_crear', { ...altaC, imagenPortafolioUrl: ruta(ORIGEN, PREFIJO_CATALOGO_PRODUCTO_IMAGEN, '7003-ajena.webp') }, MOTIVO_PORTADA)
    await leidaPorMcp(tituloB, idB)
    await rechazado('portafolio_actualizar', { portafolioId: idB, galeria: [foto1, foto1] }, 'Una misma foto no puede repetirse en la lista.')
    await rechazado('portafolio_actualizar', { portafolioId: idB, imagenPortafolioUrl: 'https://otro.example/portada.webp' }, MOTIVO_PORTADA)
    pruebas += 1
    console.log('ok   4) rechazos: 31 fotos, repetida, carpeta ajena, host ajeno y portada de fuera o de otra carpeta; la tabla no cambia')

    // 5) Origen R2 nuevo: la portada y la galería del origen configurado y del histórico se guardan; un host ajeno, no.
    const ORIGEN_NUEVO = 'https://fotos-portafolio.test.example'
    process.env.CF_R2_PUBLIC_DOMAIN = ORIGEN_NUEVO
    try {
      const tituloD = 'Cocina prueba D'
      const portadaNueva = { url: ruta(ORIGEN_NUEVO, PORTAFOLIO, '9101-nueva.webp') }
      const galeriaHistorica = { url: ruta(ORIGEN, PORTAFOLIO, '9102-historica.webp') }
      const altaD = await escribir(
        'portafolio_crear',
        { ...altaBase, titulo: tituloD, imagenPortafolioUrl: portadaNueva.url, galeria: [galeriaHistorica] },
        'marketing',
      )
      assert.equal(altaD.ok, true, altaD.texto)
      const idD = altaD.salida.portafolioId as string
      assert.deepEqual(await filaDe(idD), { galeria: [galeriaHistorica], portada: portadaNueva.url })
      await rechazado('portafolio_crear', { ...altaBase, titulo: 'Cocina prueba E', imagenPortafolioUrl: 'https://otro.example/portada.webp' }, MOTIVO_PORTADA)
    } finally {
      delete process.env.CF_R2_PUBLIC_DOMAIN
    }
    pruebas += 1
    console.log('ok   5) origen nuevo: portada y galería del origen configurado y del histórico se guardan; host ajeno rechazado')

    console.log(`portafolio-galeria: ${pruebas} pruebas pasaron`)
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
