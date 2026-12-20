// Pruebas del adaptador MCP (lib/ops/adaptadores/mcp.ts) con repositorios en memoria. Cubren el orden de seguridad
// de cada petición: 401 sin token, token vencido o revocado, límite 429, dominios y operaciones filtrados por el
// rol del usuario del token, y ejecutar fuera de su permiso. Las pruebas con base real están en m3-mcp.integracion.ts.
// Uso: npx tsx lib/ops/__pruebas__/mcp.test.ts
import assert from 'node:assert/strict'
import type { SesionEmpleado } from '../../auth/session'
import { generarToken, hashToken, type FilaTokenMcp, type RepositorioTokensMcp } from '../../mcp/tokens'
import type { RepositorioLimiteMcp } from '../../mcp/limites'
import { manejarMcpOps, type DepsAdaptadorMcp } from '../adaptadores/mcp'
import { EJECUTOR_FALSO, repoPropuestasMemoria } from './memoria'
import { OPERACIONES } from '../registro'
import { repositorioProcedenciaDrizzle } from '../repositorio'

const AHORA = new Date('2026-11-29T15:00:00.000Z')
const USUARIO = '11111111-1111-4111-8111-111111111111'
const sesion: SesionEmpleado = { usuarioId: USUARIO, personaId: null, nombre: 'Prueba', email: 'p@prueba.test', rol: 'comercial' }

interface Entorno {
  deps: DepsAdaptadorMcp
  token: string
  filas: FilaTokenMcp[]
  limiteActual: { n: number }
}

/** Entorno en memoria: un token activo de un usuario con el rol indicado (por defecto comercial), y límite configurable. */
function entorno(opciones: { rol?: SesionEmpleado['rol']; expiraEn?: Date; revocadoEn?: Date | null; usuarioActivo?: boolean } = {}): Entorno {
  const sesionDeRol: SesionEmpleado = { ...sesion, rol: opciones.rol ?? 'comercial' }
  const { token, hash } = generarToken()
  const filas: FilaTokenMcp[] = [
    {
      id: 'tok-1',
      usuarioId: USUARIO,
      etiqueta: 'prueba',
      hash,
      creadoEn: AHORA,
      ultimoUsoEn: null,
      revocadoEn: opciones.revocadoEn ?? null,
      expiraEn: opciones.expiraEn ?? new Date(AHORA.getTime() + 90 * 86_400_000),
    },
  ]
  const repo: RepositorioTokensMcp = {
    insertar: async () => {
      throw new Error('no usado')
    },
    buscarPorHash: async (h) => {
      const f = filas.find((x) => x.hash === h)
      return f ? { ...f } : null
    },
    marcarUso: async () => {},
    revocar: async () => false,
    listarDeUsuario: async () => [],
  }
  const limiteActual = { n: 1 }
  const limite: RepositorioLimiteMcp = { incrementar: async () => limiteActual.n }
  const propuestas = repoPropuestasMemoria()
  const deps: DepsAdaptadorMcp = {
    tokens: { repo, ahora: () => AHORA, cargarUsuario: async () => (opciones.usuarioActivo === false ? null : sesionDeRol) },
    limite,
    nucleo: {
      ex: EJECUTOR_FALSO as never,
      transaccion: async (fn) => fn(EJECUTOR_FALSO as never),
      ahora: () => AHORA,
      propuestas,
      procedencia: repositorioProcedenciaDrizzle,
      operaciones: OPERACIONES,
    },
    crearConversacion: async () => '22222222-2222-4222-8222-222222222222',
    ahora: () => AHORA,
  }
  return { deps, token, filas, limiteActual }
}

function peticion(cuerpo: unknown, token?: string): Request {
  const cabeceras: Record<string, string> = { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' }
  if (token) cabeceras.Authorization = `Bearer ${token}`
  return new Request('http://localhost/api/mcp', { method: 'POST', headers: cabeceras, body: JSON.stringify(cuerpo) })
}

/** Llama a una herramienta por JSON-RPC y devuelve el resultado (o lanza si la respuesta HTTP no es 200). */
async function llamar(deps: DepsAdaptadorMcp, token: string, nombre: string, argumentos: Record<string, unknown>) {
  const r = await manejarMcpOps(peticion({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: nombre, arguments: argumentos } }, token), deps)
  assert.equal(r.status, 200, `tools/call ${nombre} debe responder 200`)
  const cuerpo = (await r.json()) as { result: { isError?: boolean; content: Array<{ text: string }> } }
  return cuerpo.result
}

const casos: Array<[string, () => Promise<void>]> = []

casos.push(['sin token: 401 sin ejecutar nada', async () => {
  const e = entorno()
  const r = await manejarMcpOps(peticion({ jsonrpc: '2.0', id: 1, method: 'tools/list' }), e.deps)
  assert.equal(r.status, 401)
  assert.equal(r.headers.get('WWW-Authenticate'), 'Bearer')
}])

casos.push(['token con formato inválido o inexistente: 401', async () => {
  const e = entorno()
  for (const t of ['no-es-token', 'vb_mcp_' + 'x'.repeat(43), generarToken().token]) {
    const r = await manejarMcpOps(peticion({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, t), e.deps)
    assert.equal(r.status, 401, `token ${t.slice(0, 12)}…`)
  }
}])

casos.push(['token revocado: 401', async () => {
  const e = entorno({ revocadoEn: AHORA })
  const r = await manejarMcpOps(peticion({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, e.token), e.deps)
  assert.equal(r.status, 401)
}])

casos.push(['sin vencimiento: token con fecha pasada sigue válido (200)', async () => {
  const e = entorno({ expiraEn: new Date(AHORA.getTime() - 1) })
  const r = await manejarMcpOps(peticion({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, e.token), e.deps)
  assert.equal(r.status, 200)
}])

casos.push(['usuario inactivo (sin sesión): 401', async () => {
  const e = entorno({ usuarioActivo: false })
  const r = await manejarMcpOps(peticion({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, e.token), e.deps)
  assert.equal(r.status, 401)
}])

casos.push(['hash del token: se busca por SHA-256, no por el token en claro', async () => {
  const { token } = generarToken()
  assert.equal(hashToken(token).length, 64)
  assert.notEqual(hashToken(token), token)
}])

casos.push(['límite: la petición 61 del minuto responde 429 con Retry-After', async () => {
  const e = entorno()
  e.limiteActual.n = 61
  const r = await manejarMcpOps(peticion({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, e.token), e.deps)
  assert.equal(r.status, 429)
  assert.ok(Number(r.headers.get('Retry-After')) >= 1)
}])

casos.push(['con token válido, tools/list expone exactamente tres herramientas fijas', async () => {
  const e = entorno()
  const r = await manejarMcpOps(peticion({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, e.token), e.deps)
  assert.equal(r.status, 200)
  const cuerpo = (await r.json()) as { result: { tools: Array<{ name: string }> } }
  assert.deepEqual(cuerpo.result.tools.map((t) => t.name).sort(), ['dominios', 'ejecutar', 'operaciones'])
}])

casos.push(['dominios: el rol comercial sí ve clientes y no ve finanzas', async () => {
  const e = entorno({ rol: 'comercial' })
  const r = await llamar(e.deps, e.token, 'dominios', {})
  assert.ok(!r.isError)
  const dominios = (JSON.parse(r.content[0].text) as Array<{ dominio: string }>).map((d) => d.dominio)
  assert.ok(dominios.includes('clientes'))
  assert.ok(!dominios.includes('finanzas'))
}])

casos.push(['dominios: el rol admin ve finanzas (sin restricción adicional por el token)', async () => {
  const e = entorno({ rol: 'admin' })
  const r = await llamar(e.deps, e.token, 'dominios', {})
  const dominios = (JSON.parse(r.content[0].text) as Array<{ dominio: string }>).map((d) => d.dominio)
  assert.ok(dominios.includes('finanzas'))
  assert.ok(dominios.includes('clientes'))
}])

casos.push(['operaciones: un dominio sin permiso del rol responde lista vacía', async () => {
  const e = entorno({ rol: 'compras' })
  const r = await llamar(e.deps, e.token, 'operaciones', { dominio: 'finanzas' })
  assert.deepEqual(JSON.parse(r.content[0].text), [])
}])

casos.push(['operaciones: lista con tipo y JSON Schema de los argumentos', async () => {
  const e = entorno({ rol: 'comercial' })
  const r = await llamar(e.deps, e.token, 'operaciones', { dominio: 'clientes' })
  const ops = JSON.parse(r.content[0].text) as Array<{ nombre: string; tipo: string; argumentos: { type?: string } }>
  assert.ok(ops.some((o) => o.nombre === 'clientes.buscar' && o.tipo === 'lectura'))
  assert.ok(ops.every((o) => o.argumentos.type === 'object'))
}])

casos.push(['ejecutar fuera del permiso del rol: rechazo, sin ejecutar la operación', async () => {
  const e = entorno({ rol: 'compras' })
  const r = await llamar(e.deps, e.token, 'ejecutar', { dominio: 'finanzas', operacion: 'cuentas', argumentos: {} })
  assert.equal(r.isError, true)
  assert.match(r.content[0].text, /autoriz|disponible/i)
}])

casos.push(['ejecutar una operación inexistente por nombre compuesto: rechazo', async () => {
  const e = entorno({ rol: 'comercial' })
  const r = await llamar(e.deps, e.token, 'ejecutar', { dominio: 'clientes', operacion: 'no_existe', argumentos: {} })
  assert.equal(r.isError, true)
}])

casos.push(['ejecutar: argumentos que no cumplen el esquema se rechazan antes de tocar la base', async () => {
  const e = entorno({ rol: 'comercial' })
  const r = await llamar(e.deps, e.token, 'ejecutar', { dominio: 'clientes', operacion: 'buscar', argumentos: { texto: '' } })
  assert.equal(r.isError, true)
  assert.match(r.content[0].text, /Entrada inválida/)
}])

let fallos = 0
;(async () => {
  for (const [nombre, fn] of casos) {
    try {
      await fn()
      console.log(`ok   ${nombre}`)
    } catch (error) {
      fallos++
      console.log(`FALLA ${nombre}\n${(error as Error).stack ?? error}`)
    }
  }
  console.log(`mcp (adaptador): ${casos.length - fallos}/${casos.length} ok`)
  if (fallos > 0) process.exit(1)
})()
