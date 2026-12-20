// Fotos y descripción de un espacio por MCP (ficha.espacio_actualizar y ficha.consultar).
// La escritura pasa por actualizarEspacioEn (la misma función que usa el ERP) y la lectura sale de
// contenedores_descriptivos (la misma tabla). Las reglas que solo aplican por MCP: la URL es del bucket
// y de la carpeta de su campo, cada valor está declarado en el slot, y una lista tiene como máximo 30 fotos.
// Recorrido (HTTP real contra el manejador MCP, base efímera con las migraciones reales):
//   1) la lectura muestra descripción y fotos vacías en el espacio sembrado.
//   2) una escritura con las tres listas guarda la forma del ERP (url, alt, pie, valores) y la lectura la devuelve igual.
//   3) una lista omitida no cambia su campo; una lista vacía lo vacía.
//   4) URL externa, carpeta de otro campo, valor no declarado y más de 30 fotos se rechazan sin escribir nada.
//   5) el origen lo decide origenPublicoR2 (la misma función que usa la subida): cambiar CF_R2_PUBLIC_DOMAIN
//      acepta el origen nuevo y rechaza el anterior.
// La app lee DATABASE_URL al cargarse: la base efímera se fija ANTES de importarla. Correr: /tmp/run_totales.sh <archivo>.
import assert from 'node:assert/strict'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import postgres from 'postgres'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { crearBaseEfimera, verificarUrlSegura } from '../../db/__pruebas__/base-efimera'
import { SEMBRADO, sembrar } from '../../db/__pruebas__/m2-datos'
import { R2_PUBLIC_DOMAIN } from '../../r2/sanitize'
import { origenPublicoR2 } from '../../r2/bucket'
import { PREFIJO_COTIZADOR_ESPACIO_DISENIO, PREFIJO_COTIZADOR_ESPACIO_FOTOS, PREFIJO_COTIZADOR_ESPACIO_REFERENCIA } from '../../r2/prefijos'

type Texto = { content: Array<{ type: string; text: string }>; isError?: boolean }
type Resultado = { ok: boolean; texto: string; json: unknown }
type Escritura = { ok: boolean; texto: string; salida: Record<string, unknown> }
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

function leerCuerpo(req: IncomingMessage): Promise<Buffer> {
  return new Promise((resolver, rechazar) => {
    const trozos: Buffer[] = []
    req.on('data', (t: Buffer) => trozos.push(t))
    req.on('end', () => resolver(Buffer.concat(trozos)))
    req.on('error', rechazar)
  })
}

/** Puente HTTP -> Request de Web para el manejador real. */
async function puente(manejador: (r: Request) => Promise<Response>, req: IncomingMessage, res: ServerResponse) {
  const cuerpo = req.method === 'GET' || req.method === 'DELETE' ? undefined : await leerCuerpo(req)
  const cabeceras = new Headers()
  for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') cabeceras.set(k, v)
  const r = await manejador(new Request(`http://127.0.0.1${req.url ?? '/'}`, { method: req.method, headers: cabeceras, body: cuerpo ? new Uint8Array(cuerpo) : undefined }))
  res.statusCode = r.status
  r.headers.forEach((v, k) => res.setHeader(k, v))
  res.end(Buffer.from(await r.arrayBuffer()))
}

async function conectar(url: URL, token: string): Promise<Client> {
  const cliente = new Client({ name: 'prueba-espacio-fotos', version: '1.0.0' })
  const transporte = new StreamableHTTPClientTransport(url, { requestInit: { headers: { Authorization: `Bearer ${token}` } } })
  await cliente.connect(transporte)
  return cliente
}

/** postgres.js puede devolver jsonb ya parseado o como texto: se normaliza a objeto. */
const aJson = (v: unknown) => (typeof v === 'string' ? JSON.parse(v) : v)

/** URL de una foto en la carpeta de un campo, en el origen público por defecto. */
const urlFoto = (origen: string, carpeta: string, nombre: string) => `${origen}/${carpeta}/${nombre}`

async function main() {
  const origenAnterior = process.env.CF_R2_PUBLIC_DOMAIN
  delete process.env.CF_R2_PUBLIC_DOMAIN // origen por defecto en las pruebas 1 a 4
  const base = await crearBaseEfimera('espaciofotos')
  process.env.DATABASE_URL = verificarUrlSegura(base.url)
  const raw = postgres(base.url, { prepare: false, max: 2 })
  const servidor = createServer()
  let cliente: Client | null = null
  let pruebas = 0
  try {
    await sembrar(raw)
    const { manejarMcpOps } = await import('../adaptadores/mcp')
    const { depsMcpOpsProduccion } = await import('../composicion')
    const { crearTokenMcp } = await import('../../mcp/tokens')
    const { repositorioTokensMcp } = await import('../../mcp/repositorio-tokens')
    const { OPERACIONES } = await import('../registro')
    const { OPERACIONES_FICHA } = await import('../entidades/ficha')
    const depsTokens = { repo: repositorioTokensMcp, ahora: () => new Date() }

    const operaciones = [...new Map([...OPERACIONES, ...OPERACIONES_FICHA].map((o) => [o.nombre, o])).values()]
    const deps = { ...depsMcpOpsProduccion, nucleo: { ...depsMcpOpsProduccion.nucleo, operaciones } }
    servidor.on('request', (req, res) => {
      puente((r) => manejarMcpOps(r, deps), req, res).catch((e) => {
        res.statusCode = 500
        res.end(String(e))
      })
    })
    await new Promise<void>((ok) => servidor.listen(0, '127.0.0.1', ok))
    const url = new URL(`http://127.0.0.1:${(servidor.address() as AddressInfo).port}/api/mcp`)

    // El límite es de 60 llamadas por minuto y por token: se usa un token nuevo cada 40 llamadas.
    const LLAMADAS_POR_TOKEN = 40
    let sesiones = 0
    let usadas = 0
    async function clienteActual(): Promise<Client> {
      if (!cliente || usadas >= LLAMADAS_POR_TOKEN) {
        if (cliente) await cliente.close().catch(() => {})
        sesiones += 1
        const { token } = await crearTokenMcp(SEMBRADO.usuario, `prueba espacio-fotos ${sesiones}`, depsTokens)
        cliente = await conectar(url, token)
        usadas = 0
      }
      usadas += 1
      return cliente
    }

    /** Una llamada a `ejecutar` con tiempo límite: si el MCP no responde, la prueba falla con el nombre de la operación. */
    async function llamar(dominio: string, operacion: string, argumentos: Record<string, unknown> = {}): Promise<Resultado> {
      const c = await clienteActual()
      let temporizador: NodeJS.Timeout | undefined
      const tope = new Promise<never>((_, rechazar) => {
        temporizador = setTimeout(() => rechazar(new Error(`sin respuesta a ${dominio}.${operacion} en 20 s`)), 20_000)
      })
      try {
        const r = (await Promise.race([c.callTool({ name: 'ejecutar', arguments: { dominio, operacion, argumentos } }), tope])) as Texto
        return { ok: !r.isError, texto: r.content[0].text, json: r.isError ? null : (JSON.parse(r.content[0].text) as unknown) }
      } finally {
        clearTimeout(temporizador)
      }
    }

    /** Propone y confirma una escritura de la ficha: devuelve la salida de la operación, o el motivo del rechazo. */
    async function escribir(operacion: string, argumentos: Record<string, unknown>): Promise<Escritura> {
      const propuesta = await llamar('ficha', operacion, argumentos)
      if (!propuesta.ok) return { ok: false, texto: propuesta.texto, salida: {} }
      const propuestaId = (propuesta.json as { propuestaId: string }).propuestaId
      const confirmacion = await llamar('propuestas', 'confirmar', { id: propuestaId })
      if (!confirmacion.ok) return { ok: false, texto: confirmacion.texto, salida: {} }
      const cuerpo = confirmacion.json as { estado: string; resultado: Record<string, unknown> | null }
      if (cuerpo.estado !== 'ejecutada' || cuerpo.resultado === null) {
        return { ok: false, texto: `la propuesta no quedó ejecutada (estado ${cuerpo.estado})`, salida: {} }
      }
      return { ok: true, texto: confirmacion.texto, salida: cuerpo.resultado }
    }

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

    // 5) Una sola fuente para el origen: con otro CF_R2_PUBLIC_DOMAIN, el origen nuevo se acepta y el anterior se rechaza.
    const ORIGEN_NUEVO = 'https://fotos-alternas.test.example'
    process.env.CF_R2_PUBLIC_DOMAIN = ORIGEN_NUEVO
    try {
      assert.equal(origenPublicoR2(), ORIGEN_NUEVO, 'la validación usa el mismo origen que la subida')
      const aceptada = { url: urlFoto(ORIGEN_NUEVO, PREFIJO_COTIZADOR_ESPACIO_FOTOS, '1-alterna.webp') }
      const conOrigenNuevo = await escribir('espacio_actualizar', { espacioId: ESPACIO, fotosEspacio: [aceptada] })
      assert.equal(conOrigenNuevo.ok, true, conOrigenNuevo.texto)
      assert.deepEqual(aJson((await filaContenedor()).fotosEspacio), [aceptada])
      const conOrigenAnterior = await escribir('espacio_actualizar', {
        espacioId: ESPACIO,
        fotosEspacio: [{ url: urlFoto(ORIGEN, PREFIJO_COTIZADOR_ESPACIO_FOTOS, 'viejo.webp') }],
      })
      assert.equal(conOrigenAnterior.ok, false, 'el origen anterior ya no se acepta con la variable nueva')
    } finally {
      delete process.env.CF_R2_PUBLIC_DOMAIN
    }
    pruebas += 1
    console.log('ok   5) origen único: el que define la subida es el que aceptan las escrituras')

    console.log(`espacio-fotos: ${pruebas} pruebas pasaron (${sesiones} tokens usados para no pasar el límite por minuto)`)
  } finally {
    if (origenAnterior === undefined) delete process.env.CF_R2_PUBLIC_DOMAIN
    else process.env.CF_R2_PUBLIC_DOMAIN = origenAnterior
    const abierto = cliente as Client | null // se asigna dentro de clienteActual (clausura): el tipo se fuerza aquí
    if (abierto) await abierto.close().catch(() => {})
    // Cerrar conexiones keep-alive antes de cerrar el servidor: si no, server.close() espera para siempre.
    servidor.closeAllConnections()
    await new Promise<void>((ok) => servidor.close(() => ok()))
    await raw.end({ timeout: 5 })
    await base.destruir()
  }
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
