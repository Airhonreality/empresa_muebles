// Fotos y archivos de un artefacto por MCP (ficha.artefacto_crear, ficha.artefacto_actualizar y ficha.consultar).
// La escritura pasa por crearArtefactoEn / actualizarArtefactoEn (las mismas funciones que usa el ERP) y la lectura
// sale de espacios_artefactos (la misma tabla). Reglas que solo aplican por MCP: la foto es del bucket y de la carpeta
// de fotos del artefacto; el archivo es del bucket y de la carpeta de archivos, como hijo directo; no hay archivos
// repetidos; cada lista tiene como máximo 30; la foto no declara valores (su slot solo tiene alt y pie).
// Recorrido (HTTP real contra el manejador MCP, base efímera con las migraciones reales):
//   1) un artefacto creado sin fotos ni archivos los muestra vacíos.
//   2) crear con foto y archivo: la base guarda url, alt, pie y la lista de archivos; la lectura devuelve lo mismo.
//   3) actualizar omitiendo una lista no la cambia; [] la vacía.
//   4) rechazos (subcarpeta de archivos como foto, foto como archivo, host ajeno, repetido, más de 30, valor en foto): nada se escribe.
//   5) con CF_R2_PUBLIC_DOMAIN nuevo: un archivo de ese origen se guarda (el filtro del ERP lo conserva), el r2.dev
//      histórico se puede reenviar, y un host ajeno se rechaza.
// La app lee DATABASE_URL al cargarse: la base efímera se fija ANTES de importarla. Correr: /tmp/run_totales.sh <archivo>.
import assert from 'node:assert/strict'
import postgres from 'postgres'
import { crearBaseEfimera, verificarUrlSegura } from '../../db/__pruebas__/base-efimera'
import { SEMBRADO, sembrar } from '../../db/__pruebas__/m2-datos'
import { R2_PUBLIC_DOMAIN } from '../../r2/sanitize'
import { PREFIJO_COTIZADOR_ARTEFACTO_ARCHIVOS, PREFIJO_COTIZADOR_ARTEFACTO_FOTOS } from '../../r2/prefijos'
import { abrirArnesMcp, aJson } from './arnes-mcp'

type FotoLeida = { url: string; alt?: string; pie?: string; valores?: Record<string, string | boolean> }
type ArtefactoLeido = { id: string; categoria: string; fotoUrls: FotoLeida[]; archivosUrls: string[] }
type EspacioLeido = { id: string; artefactos: ArtefactoLeido[] }

const ESPACIO = SEMBRADO.espacio
const COTIZACION = SEMBRADO.proyecto
const ORIGEN = R2_PUBLIC_DOMAIN

const urlFoto = (origen: string, nombre: string) => `${origen}/${PREFIJO_COTIZADOR_ARTEFACTO_FOTOS}/${nombre}`
const urlArchivo = (origen: string, nombre: string) => `${origen}/${PREFIJO_COTIZADOR_ARTEFACTO_ARCHIVOS}/${nombre}`

async function main() {
  const origenAnterior = process.env.CF_R2_PUBLIC_DOMAIN
  delete process.env.CF_R2_PUBLIC_DOMAIN // origen por defecto en las pruebas 1 a 4
  const base = await crearBaseEfimera('artefactoarchivos')
  process.env.DATABASE_URL = verificarUrlSegura(base.url)
  const raw = postgres(base.url, { prepare: false, max: 2 })
  let arnes: Awaited<ReturnType<typeof abrirArnesMcp>> | null = null
  let pruebas = 0
  try {
    await sembrar(raw)
    arnes = await abrirArnesMcp('artefacto-archivos')
    const { llamar, escribir } = arnes

    /** Lectura de la ficha: deja vigente la procedencia de sus ids para las escrituras siguientes. */
    async function espacioLeido(): Promise<EspacioLeido> {
      const r = await llamar('ficha', 'consultar', { cotizacionId: COTIZACION })
      assert.equal(r.ok, true, `ficha.consultar: ${r.texto}`)
      const espacio = (r.json as { espacios: EspacioLeido[] }).espacios.find((e) => e.id === ESPACIO)
      assert.ok(espacio, 'el espacio sembrado aparece en la ficha')
      return espacio
    }

    /** El artefacto como lo ve la IA; la lectura también deja vigente su id para la siguiente edición. */
    async function artefactoLeido(id: string): Promise<ArtefactoLeido> {
      const a = (await espacioLeido()).artefactos.find((x) => x.id === id)
      assert.ok(a, `el artefacto ${id} aparece en la ficha`)
      return a
    }

    /** Lo que quedó guardado en la tabla que lee el ERP (espacios_artefactos). */
    async function filaArtefacto(id: string) {
      const [fila] = await raw`SELECT foto_urls, archivos_urls FROM espacios_artefactos WHERE id = ${id}`
      assert.ok(fila, `la fila del artefacto ${id} existe`)
      return { fotos: aJson(fila.foto_urls) as unknown, archivos: [...(fila.archivos_urls as string[])] }
    }

    // 1) Un artefacto sin fotos ni archivos: la base y la lectura los muestran vacíos.
    // Antes de crear hay que leer el espacio: la procedencia exige una búsqueda reciente del id (como en el flujo real).
    await espacioLeido()
    const sinAdjuntos = await escribir('artefacto_crear', { espacioId: ESPACIO, categoria: 'determinante', tipoSpecifique: 'Horno' })
    assert.equal(sinAdjuntos.ok, true, sinAdjuntos.texto)
    const idVacio = sinAdjuntos.salida.artefactoId as string
    const lecturaVacia = await artefactoLeido(idVacio)
    assert.deepEqual(lecturaVacia.fotoUrls, [])
    assert.deepEqual(lecturaVacia.archivosUrls, [])
    const filaVacia = await filaArtefacto(idVacio)
    assert.deepEqual(filaVacia.fotos, [])
    assert.deepEqual(filaVacia.archivos, [])
    pruebas += 1
    console.log('ok   1) artefacto nuevo: sin fotos ni archivos en la base y en la lectura')

    // 2) Crear con foto y archivo: la base guarda la forma del ERP y la lectura la devuelve igual.
    const foto = { url: urlFoto(ORIGEN, '1734-horno.webp'), alt: 'Horno empotrado', pie: 'Frente' }
    const ficha = urlArchivo(ORIGEN, '1735-ficha-horno.pdf')
    const conAdjuntos = await escribir('artefacto_crear', {
      espacioId: ESPACIO,
      categoria: 'electrodomestico',
      tipoSpecifique: 'Horno',
      fotoUrls: [foto],
      archivosUrls: [ficha],
    })
    assert.equal(conAdjuntos.ok, true, conAdjuntos.texto)
    const idAdjuntos = conAdjuntos.salida.artefactoId as string
    const filaAdjuntos = await filaArtefacto(idAdjuntos)
    assert.deepEqual(filaAdjuntos.fotos, [foto])
    assert.deepEqual(filaAdjuntos.archivos, [ficha])
    const lecturaAdjuntos = await artefactoLeido(idAdjuntos)
    assert.deepEqual(lecturaAdjuntos.fotoUrls, [foto])
    assert.deepEqual(lecturaAdjuntos.archivosUrls, [ficha])
    pruebas += 1
    console.log('ok   2) crear con foto y archivo: base y lectura guardan url, alt, pie y la lista de archivos')

    // 3) Omitir una lista no la toca; enviar [] la vacía.
    await artefactoLeido(idAdjuntos)
    const sinArchivos = await escribir('artefacto_actualizar', { artefactoId: idAdjuntos, fotoUrls: [] })
    assert.equal(sinArchivos.ok, true, sinArchivos.texto)
    const tras3a = await filaArtefacto(idAdjuntos)
    assert.deepEqual(tras3a.fotos, [], 'la lista de fotos enviada vacía se vacía')
    assert.deepEqual(tras3a.archivos, [ficha], 'la lista de archivos omitida no cambia')
    await artefactoLeido(idAdjuntos)
    const archivosVacios = await escribir('artefacto_actualizar', { artefactoId: idAdjuntos, archivosUrls: [] })
    assert.equal(archivosVacios.ok, true, archivosVacios.texto)
    assert.deepEqual((await filaArtefacto(idAdjuntos)).archivos, [], 'enviar [] vacía los archivos')
    pruebas += 1
    console.log('ok   3) omitir una lista no la cambia; enviar [] la vacía')

    // 4) Rechazos: nada se escribe.
    await artefactoLeido(idAdjuntos)
    const antesDeRechazos = JSON.stringify(await filaArtefacto(idAdjuntos))
    const rechazos: Array<[string, Record<string, unknown>]> = [
      ['foto en la subcarpeta de archivos', { fotoUrls: [{ url: urlArchivo(ORIGEN, 'x.pdf') }] }],
      ['archivo en la carpeta de fotos', { archivosUrls: [urlFoto(ORIGEN, '1-foto.webp')] }],
      ['archivo de host ajeno', { archivosUrls: ['https://evil.example/' + PREFIJO_COTIZADOR_ARTEFACTO_ARCHIVOS + '/x.pdf'] }],
      ['archivo repetido', { archivosUrls: [ficha, ficha] }],
      ['más de 30 archivos', { archivosUrls: Array.from({ length: 31 }, (_, i) => urlArchivo(ORIGEN, `${i}.pdf`)) }],
      ['valor en una foto de artefacto', { fotoUrls: [{ url: urlFoto(ORIGEN, 'y.webp'), valores: { descripcion: 'x' } }] }],
    ]
    for (const [nombre, cambios] of rechazos) {
      await artefactoLeido(idAdjuntos)
      const r = await escribir('artefacto_actualizar', { artefactoId: idAdjuntos, ...cambios })
      assert.equal(r.ok, false, `${nombre} debe rechazarse`)
      assert.equal(JSON.stringify(await filaArtefacto(idAdjuntos)), antesDeRechazos, `${nombre}: nada escrito`)
      console.log(`ok   4) rechazado (${nombre}): ${r.texto.slice(0, 120)}`)
    }
    pruebas += 1

    // 5) Un solo origen: con CF_R2_PUBLIC_DOMAIN nuevo, el archivo de ese origen se guarda (el filtro del ERP lo
    //    conserva); el r2.dev histórico se acepta (nuestro bucket: se puede reenviar lo ya guardado); un host ajeno, no.
    const ORIGEN_NUEVO = 'https://fotos-alternas.test.example'
    process.env.CF_R2_PUBLIC_DOMAIN = ORIGEN_NUEVO
    try {
      const nueva = urlArchivo(ORIGEN_NUEVO, '1-ficha-nueva.pdf')
      await artefactoLeido(idAdjuntos)
      const conOrigenNuevo = await escribir('artefacto_actualizar', { artefactoId: idAdjuntos, archivosUrls: [nueva, ficha] })
      assert.equal(conOrigenNuevo.ok, true, conOrigenNuevo.texto)
      assert.deepEqual((await filaArtefacto(idAdjuntos)).archivos, [nueva, ficha], 'ambos se guardan: el nuevo y el histórico')
      const lectura = await artefactoLeido(idAdjuntos)
      assert.deepEqual(lectura.archivosUrls, [nueva, ficha], 'la lectura devuelve ambos, listos para reenviar')
      const ajeno = await escribir('artefacto_actualizar', {
        artefactoId: idAdjuntos,
        archivosUrls: [`https://otro.example/${PREFIJO_COTIZADOR_ARTEFACTO_ARCHIVOS}/x.pdf`],
      })
      assert.equal(ajeno.ok, false, 'un host ajeno se rechaza aunque tenga la misma carpeta')
    } finally {
      delete process.env.CF_R2_PUBLIC_DOMAIN
    }
    pruebas += 1
    console.log('ok   5) origen único: el configurado y el r2.dev histórico se guardan; host ajeno rechazado')

    // 6) Los planos son archivos como cualquier otro: un DWG de la carpeta de archivos se guarda y se lee igual.
    const plano = urlArchivo(ORIGEN, '1736-cocina-planta.dwg')
    await artefactoLeido(idAdjuntos)
    const conPlano = await escribir('artefacto_actualizar', { artefactoId: idAdjuntos, archivosUrls: [plano] })
    assert.equal(conPlano.ok, true, conPlano.texto)
    assert.deepEqual((await filaArtefacto(idAdjuntos)).archivos, [plano])
    assert.deepEqual((await artefactoLeido(idAdjuntos)).archivosUrls, [plano])
    pruebas += 1
    console.log('ok   6) un plano DWG de la carpeta de archivos se guarda y se lee igual')

    console.log(`artefacto-archivos: ${pruebas} pruebas pasaron (${arnes.sesiones()} tokens usados para no pasar el límite por minuto)`)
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
