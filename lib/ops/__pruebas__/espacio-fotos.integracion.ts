// Fotos y descripción de un espacio por MCP (ficha.espacio_actualizar y ficha.consultar).
// La escritura pasa por actualizarEspacioEn (la misma función que usa el ERP) y la lectura sale de
// contenedores_descriptivos (la misma tabla). Las reglas que solo aplican por MCP: la URL es del bucket
// y de la carpeta de su campo, cada valor está declarado en el slot, y una lista tiene como máximo 30 fotos.
// Recorrido (HTTP real contra el manejador MCP, base efímera con las migraciones reales):
//   1) la lectura muestra descripción y fotos vacías en el espacio sembrado.
//   2) una escritura con las tres listas guarda la forma del ERP (url, alt, pie, valores) y la lectura la devuelve igual.
//   3) una lista omitida no cambia su campo; una lista vacía lo vacía.
//   4) URL externa, carpeta de otro campo, valor no declarado y más de 30 fotos se rechazan sin escribir nada.
//   5) el origen lo decide origenPublicoR2 (la misma función que usa la subida): con CF_R2_PUBLIC_DOMAIN se acepta
//      el origen nuevo y el dominio r2.dev histórico (nuestro bucket, para reenviar lo ya guardado); un host ajeno se rechaza.
// La app lee DATABASE_URL al cargarse: la base efímera se fija ANTES de importarla. Correr: /tmp/run_totales.sh <archivo>.
import assert from 'node:assert/strict'
import postgres from 'postgres'
import { crearBaseEfimera, verificarUrlSegura } from '../../db/__pruebas__/base-efimera'
import { SEMBRADO, sembrar } from '../../db/__pruebas__/m2-datos'
import { R2_PUBLIC_DOMAIN } from '../../r2/sanitize'
import { origenPublicoR2 } from '../../r2/bucket'
import { PREFIJO_COTIZADOR_ESPACIO_DISENIO, PREFIJO_COTIZADOR_ESPACIO_FOTOS, PREFIJO_COTIZADOR_ESPACIO_REFERENCIA } from '../../r2/prefijos'
import { abrirArnesMcp, aJson } from './arnes-mcp'

type FotoLeida = { url: string; alt?: string; pie?: string; valores?: Record<string, string | boolean> }
type EspacioLeido = {
  id: string
  descripcion: string | null
  fotosEspacio: FotoLeida[]
  fotosDisenio: FotoLeida[]
  fotosReferencia: FotoLeida[]
}

const ESPACIO = SEMBRADO.espacio
const COTIZACION = SEMBRADO.proyecto

/** URL de una foto en la carpeta de un campo, en el origen público por defecto. */
const urlFoto = (origen: string, carpeta: string, nombre: string) => `${origen}/${carpeta}/${nombre}`

async function main() {
  const origenAnterior = process.env.CF_R2_PUBLIC_DOMAIN
  delete process.env.CF_R2_PUBLIC_DOMAIN // origen por defecto en las pruebas 1 a 4
  const base = await crearBaseEfimera('espaciofotos')
  process.env.DATABASE_URL = verificarUrlSegura(base.url)
  const raw = postgres(base.url, { prepare: false, max: 2 })
  let arnes: Awaited<ReturnType<typeof abrirArnesMcp>> | null = null
  let pruebas = 0
  try {
    await sembrar(raw)
    arnes = await abrirArnesMcp('espacio-fotos')
    const { llamar, escribir } = arnes

    /** Lectura de la ficha: deja vigente la procedencia de sus ids para las escrituras siguientes. */
    async function espacioLeido(): Promise<EspacioLeido> {
      const r = await llamar('ficha', 'consultar', { cotizacionId: COTIZACION })
      assert.equal(r.ok, true, `ficha.consultar: ${r.texto}`)
      const espacio = (r.json as { espacios: EspacioLeido[] }).espacios.find((e) => e.id === ESPACIO)
      assert.ok(espacio, 'el espacio sembrado aparece en la ficha')
      return espacio
    }

    /** Lo que quedó guardado en la tabla que lee el ERP (contenedores_descriptivos). */
    async function filaContenedor() {
      const [fila] = await raw`SELECT descripcion, "fotosEspacio", "fotosDisenio", "fotosReferencia"
        FROM contenedores_descriptivos WHERE espacio_variante_id = ${ESPACIO}`
      return fila ?? { descripcion: null, fotosEspacio: [], fotosDisenio: [], fotosReferencia: [] }
    }

    const ORIGEN = R2_PUBLIC_DOMAIN

    // 1) Lectura inicial: el espacio sembrado no tiene descripción ni fotos.
    const inicial = await espacioLeido()
    assert.equal(inicial.descripcion, null)
    assert.deepEqual(inicial.fotosEspacio, [])
    assert.deepEqual(inicial.fotosDisenio, [])
    assert.deepEqual(inicial.fotosReferencia, [])
    pruebas += 1
    console.log('ok   1) lectura inicial: descripción y fotos vacías')

    // 2) Escritura con las tres listas: la base guarda la forma del ERP y la lectura la devuelve igual.
    const fotoCocina = {
      url: urlFoto(ORIGEN, PREFIJO_COTIZADOR_ESPACIO_FOTOS, '1734-cocina.webp'),
      alt: 'Cocina en L',
      pie: 'Vista general',
      valores: { descripcion: 'Texto que sale a la propuesta pública' },
    }
    const render = { url: urlFoto(ORIGEN, PREFIJO_COTIZADOR_ESPACIO_DISENIO, '1735-render.webp') }
    const referencia = { url: urlFoto(ORIGEN, PREFIJO_COTIZADOR_ESPACIO_REFERENCIA, '1736-ref.webp') }
    const primera = await escribir('espacio_actualizar', {
      espacioId: ESPACIO,
      descripcion: 'Cocina en L con isla',
      fotosEspacio: [fotoCocina],
      fotosDisenio: [render],
      fotosReferencia: [referencia],
    })
    assert.equal(primera.ok, true, primera.texto)
    const fila = await filaContenedor()
    assert.equal(fila.descripcion, 'Cocina en L con isla')
    assert.deepEqual(aJson(fila.fotosEspacio), [fotoCocina])
    assert.deepEqual(aJson(fila.fotosDisenio), [render])
    assert.deepEqual(aJson(fila.fotosReferencia), [referencia])
    const leido = await espacioLeido()
    assert.equal(leido.descripcion, 'Cocina en L con isla')
    assert.deepEqual(leido.fotosEspacio, [fotoCocina])
    assert.deepEqual(leido.fotosDisenio, [render])
    assert.deepEqual(leido.fotosReferencia, [referencia])
    pruebas += 1
    console.log('ok   2) escritura con tres listas: base y lectura guardan url, alt, pie y valores')

    // 3) Omitir una lista no la toca; enviar [] la vacía.
    const vaciada = await escribir('espacio_actualizar', { espacioId: ESPACIO, fotosEspacio: [] })
    assert.equal(vaciada.ok, true, vaciada.texto)
    const filaVaciada = await filaContenedor()
    assert.deepEqual(aJson(filaVaciada.fotosEspacio), [], 'la lista enviada vacía se vacía')
    assert.deepEqual(aJson(filaVaciada.fotosDisenio), [render], 'la lista omitida no cambia')
    assert.equal(filaVaciada.descripcion, 'Cocina en L con isla', 'la descripción omitida no cambia')
    pruebas += 1
    console.log('ok   3) omitir una lista no la cambia; enviar [] la vacía')

    // 4) Rechazos: nada se escribe.
    const antesDeRechazos = JSON.stringify(await filaContenedor())
    const rechazos: Array<[string, Record<string, unknown>]> = [
      ['URL externa', { fotosEspacio: [{ url: 'https://evil.example/cotizador/espacio/x.webp' }] }],
      ['carpeta de otro campo', { fotosDisenio: [{ url: urlFoto(ORIGEN, PREFIJO_COTIZADOR_ESPACIO_FOTOS, 'x.webp') }] }],
      ['valor no declarado', { fotosEspacio: [{ url: urlFoto(ORIGEN, PREFIJO_COTIZADOR_ESPACIO_FOTOS, 'y.webp'), valores: { foto: 'x' } }] }],
      [
        'más de 30 fotos',
        { fotosReferencia: Array.from({ length: 31 }, (_, i) => ({ url: urlFoto(ORIGEN, PREFIJO_COTIZADOR_ESPACIO_REFERENCIA, `${i}.webp`) })) },
      ],
    ]
    for (const [nombre, cambios] of rechazos) {
      const r = await escribir('espacio_actualizar', { espacioId: ESPACIO, ...cambios })
      assert.equal(r.ok, false, `${nombre} debe rechazarse`)
      assert.equal(JSON.stringify(await filaContenedor()), antesDeRechazos, `${nombre}: nada escrito`)
      console.log(`ok   4) rechazado (${nombre}): ${r.texto.slice(0, 120)}`)
    }
    pruebas += 1

    // 5) Un solo origen para la subida y la validación: con otro CF_R2_PUBLIC_DOMAIN se acepta el origen nuevo y el
    //    r2.dev histórico (nuestro bucket: lo ya guardado se puede reenviar); un host ajeno, no.
    const ORIGEN_NUEVO = 'https://fotos-alternas.test.example'
    process.env.CF_R2_PUBLIC_DOMAIN = ORIGEN_NUEVO
    try {
      assert.equal(origenPublicoR2(), ORIGEN_NUEVO, 'la validación usa el mismo origen que la subida')
      const aceptada = { url: urlFoto(ORIGEN_NUEVO, PREFIJO_COTIZADOR_ESPACIO_FOTOS, '1-alterna.webp') }
      const conOrigenNuevo = await escribir('espacio_actualizar', { espacioId: ESPACIO, fotosEspacio: [aceptada] })
      assert.equal(conOrigenNuevo.ok, true, conOrigenNuevo.texto)
      assert.deepEqual(aJson((await filaContenedor()).fotosEspacio), [aceptada])
      const historica = { url: urlFoto(ORIGEN, PREFIJO_COTIZADOR_ESPACIO_FOTOS, 'viejo.webp') }
      const conOrigenAnterior = await escribir('espacio_actualizar', { espacioId: ESPACIO, fotosEspacio: [historica] })
      assert.equal(conOrigenAnterior.ok, true, conOrigenAnterior.texto)
      const ajena = await escribir('espacio_actualizar', {
        espacioId: ESPACIO,
        fotosEspacio: [{ url: urlFoto('https://otro.example', PREFIJO_COTIZADOR_ESPACIO_FOTOS, 'x.webp') }],
      })
      assert.equal(ajena.ok, false, 'un host ajeno se rechaza aunque tenga la misma carpeta')
    } finally {
      delete process.env.CF_R2_PUBLIC_DOMAIN
    }
    pruebas += 1
    console.log('ok   5) origen único: origen configurado y r2.dev histórico aceptados; host ajeno rechazado')

    console.log(`espacio-fotos: ${pruebas} pruebas pasaron (${arnes.sesiones()} tokens usados para no pasar el límite por minuto)`)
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
