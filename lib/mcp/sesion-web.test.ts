// Pruebas de la puerta trasera token → sesión web (lib/mcp/sesion-web.ts). Dependencias en memoria; la
// verificación contra la base (y la cookie real) está en lib/db/__pruebas__/m6-sesion-web.integracion.ts.
import assert from 'node:assert/strict'
import type { SesionEmpleado } from '../auth/session'
import type { AlcanceTokenMcp } from './tokens'
import type { RepositorioLimiteMcp } from './limites'
import { iniciarSesionConToken, type DepsSesionWeb } from './sesion-web'

const AHORA = new Date('2026-12-19T15:00:00.000Z')
const TOKEN_VALIDO = 'vdo_mcp_' + 'a'.repeat(43)

const SESION_ADMIN: SesionEmpleado = {
  usuarioId: '11111111-1111-4111-8111-111111111111',
  personaId: null,
  nombre: 'Dueño de prueba',
  email: 'dueno@prueba.local',
  rol: 'admin',
}

function entorno(opciones: { alcance?: AlcanceTokenMcp | null; peticiones?: number } = {}) {
  const guardadas: SesionEmpleado[] = []
  const incrementos: Array<{ tokenId: string; ventana: Date }> = []
  const alcance = opciones.alcance === undefined ? { sesion: SESION_ADMIN, tokenId: 'tok-1' } : opciones.alcance
  const limite: RepositorioLimiteMcp = {
    async incrementar(tokenId, ventana) {
      incrementos.push({ tokenId, ventana })
      return opciones.peticiones ?? 1
    },
  }
  const deps: DepsSesionWeb = {
    verificar: async (token) => (token === TOKEN_VALIDO ? alcance : null),
    guardarSesion: async (s) => {
      guardadas.push(s)
    },
    limite,
    ahora: () => AHORA,
  }
  return { deps, guardadas, incrementos }
}

const casos: Array<[string, () => Promise<void>]> = []

casos.push(['sin token: 401 y no escribe cookie', async () => {
  const e = entorno()
  const r = await iniciarSesionConToken(null, e.deps)
  assert.deepEqual(r, { ok: false, status: 401 })
  assert.equal(e.guardadas.length, 0)
}])

casos.push(['token inexistente o revocado: 401 y no escribe cookie', async () => {
  const e = entorno({ alcance: null })
  const r = await iniciarSesionConToken(TOKEN_VALIDO, e.deps)
  assert.deepEqual(r, { ok: false, status: 401 })
  assert.equal(e.guardadas.length, 0)
  assert.equal(e.incrementos.length, 0, 'un token inválido no consume el límite')
}])

casos.push(['token válido: escribe la sesión del dueño con su rol real', async () => {
  const e = entorno()
  const r = await iniciarSesionConToken(TOKEN_VALIDO, e.deps)
  assert.deepEqual(r, { ok: true, usuario: { nombre: 'Dueño de prueba', rol: 'admin' } })
  assert.equal(e.guardadas.length, 1)
  assert.deepEqual(e.guardadas[0], SESION_ADMIN)
}])

casos.push(['el límite se cuenta por token y ventana de minuto', async () => {
  const e = entorno()
  await iniciarSesionConToken(TOKEN_VALIDO, e.deps)
  assert.equal(e.incrementos[0].tokenId, 'tok-1')
  assert.equal(e.incrementos[0].ventana.getTime(), new Date('2026-12-19T15:00:00.000Z').getTime())
}])

casos.push(['petición 61 del minuto: 429 con segundos de reintento y sin cookie', async () => {
  const e = entorno({ peticiones: 61 })
  const r = await iniciarSesionConToken(TOKEN_VALIDO, e.deps)
  assert.equal(r.ok, false)
  assert.equal(r.ok === false && r.status, 429)
  assert.equal(r.ok === false && 'segundosReintento' in r && r.segundosReintento > 0, true)
  assert.equal(e.guardadas.length, 0)
}])

casos.push(['el canje no devuelve el token ni el hash', async () => {
  const e = entorno()
  const r = await iniciarSesionConToken(TOKEN_VALIDO, e.deps)
  assert.equal(JSON.stringify(r).includes('vdo_mcp_'), false)
}])

async function principal(): Promise<void> {
  let fallos = 0
  for (const [nombre, fn] of casos) {
    try {
      await fn()
      console.log(`ok - ${nombre}`)
    } catch (err) {
      fallos++
      console.error(`FALLA - ${nombre}\n${(err as Error).stack ?? err}`)
    }
  }
  if (fallos > 0) {
    console.error(`${fallos} caso(s) fallaron`)
    process.exitCode = 1
  }
}

void principal()
