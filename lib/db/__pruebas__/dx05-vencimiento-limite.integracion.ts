// DX-05 (vencimiento y límite de peticiones) con reloj simulado, contra la base efímera y los repositorios de
// producción (tokens y contador de límite). Nada depende del reloj real:
//   a) vencimiento: el token se crea a T0 y se verifica con el reloj puesto en T0 + 90 días - 1 ms (vigente) y en
//      T0 + 90 días (vencido, el límite es exclusivo en verificarTokenMcp).
//   b) límite: 61 peticiones secuenciales dentro del mismo minuto simulado. Las 60 primeras pasan; la 61 y la 62
//      responden 429 con Retry-After = segundos hasta el siguiente minuto. Al empezar el minuto siguiente, pasa.
// Correr: npm run test:integracion (lo orquesta scripts/test-integracion.ts).
import assert from 'node:assert/strict'
import postgres from 'postgres'
import { drizzle } from 'drizzle-orm/postgres-js'
import { eq } from 'drizzle-orm'
import { randomBytes } from 'node:crypto'
import * as schema from '../schema'
import * as s from '../schema'
import { crearBaseEfimera, verificarUrlSegura } from './base-efimera'
import { SEMBRADO, sembrar } from './m2-datos'

const T0 = new Date('2026-11-29T15:00:10.000Z')
const DIA = 24 * 3600_000

async function main() {
  const base = await crearBaseEfimera('dx05mcp')
  const raw = postgres(verificarUrlSegura(base.url), { prepare: false, max: 2 })
  try {
    await sembrar(raw)
    // Los repositorios de producción toman la base desde DATABASE_URL al importarse: se fija antes.
    process.env.DATABASE_URL = base.url
    process.env.SESSION_SECRET ??= randomBytes(32).toString('hex')
    const tokens = await import('../../mcp/tokens')
    const repoTokens = await import('../../mcp/repositorio-tokens')
    const comp = await import('../../ops/composicion')
    const adaptador = await import('../../ops/adaptadores/mcp')
    const ex = drizzle(raw, { schema })

    // ── a) Vencimiento con reloj simulado ──────────────────────────────────
    let reloj = T0
    const depsTokens = { repo: repoTokens.repositorioTokensMcp, ahora: () => reloj, cargarUsuario: repoTokens.cargarUsuarioEmpleado }
    const creado = await tokens.crearTokenMcp(SEMBRADO.usuario, 'PRUEBA-DX05 vencimiento', depsTokens)
    assert.equal(creado.vista.expiraEn, new Date(T0.getTime() + tokens.VIDA_TOKEN_DIAS * DIA).toISOString(), 'expira a T0 + 90 días')

    reloj = new Date(T0.getTime() + tokens.VIDA_TOKEN_DIAS * DIA - 1)
    assert.ok(await tokens.verificarTokenMcp(creado.token, depsTokens), 'un instante antes del vencimiento el token es válido')

    reloj = new Date(T0.getTime() + tokens.VIDA_TOKEN_DIAS * DIA)
    assert.equal(await tokens.verificarTokenMcp(creado.token, depsTokens), null, 'en el instante de vencimiento el token ya no vale')

    reloj = new Date(T0.getTime() + tokens.VIDA_TOKEN_DIAS * DIA + 60_000)
    assert.equal(await tokens.verificarTokenMcp(creado.token, depsTokens), null, 'después del vencimiento sigue sin valer')
    console.log('ok   DX-05a vencimiento: vigente a T0+90d-1ms; vencido en T0+90d y después (reloj simulado)')

    // ── b) Límite: 61 peticiones secuenciales en un minuto simulado ─────────
    reloj = T0
    const tokenLimite = (await tokens.crearTokenMcp(SEMBRADO.usuario, 'PRUEBA-DX05 limite', depsTokens)).token
    const depsAdaptador = {
      ...comp.depsMcpOpsProduccion,
      tokens: depsTokens,
      ahora: () => reloj,
    }
    const pedir = () =>
      new Request('http://localhost/api/mcp', {
        method: 'POST',
        headers: { authorization: `Bearer ${tokenLimite}`, 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'initialize',
          params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'PRUEBA-DX05', version: '1.0.0' } },
        }),
      })

    const estados: number[] = []
    for (let i = 1; i <= 60; i++) {
      const r = await adaptador.manejarMcpOps(pedir(), depsAdaptador)
      estados.push(r.status)
    }
    assert.ok(estados.every((e) => e === 200), `las 60 primeras pasan: ${estados.join(',')}`)

    const r61 = await adaptador.manejarMcpOps(pedir(), depsAdaptador)
    assert.equal(r61.status, 429, 'la petición 61 del minuto responde 429')
    // T0 = 15:00:10; el minuto siguiente empieza a 15:01:00 → 50 segundos.
    assert.equal(r61.headers.get('retry-after'), '50', 'Retry-After = segundos hasta el siguiente minuto')
    const r62 = await adaptador.manejarMcpOps(pedir(), depsAdaptador)
    assert.equal(r62.status, 429, 'la petición 62 del mismo minuto también responde 429')

    // El contador cuenta también las rechazadas (se incrementa antes de comparar): 62 en la ventana.
    const ventanaInicio = new Date(Math.floor(T0.getTime() / 60_000) * 60_000).toISOString()
    const [tokenFila] = await ex.select({ id: s.tokensMcp.id }).from(s.tokensMcp).where(eq(s.tokensMcp.hash, tokens.hashToken(tokenLimite)))
    const contadores = await ex.select().from(s.limiteUsoMcp)
    const ventana = contadores.find((c) => c.tokenId === tokenFila.id && new Date(c.ventana).getTime() === new Date(ventanaInicio).getTime())
    assert.equal(ventana?.cuenta, 62, 'el contador de la ventana suma 62 (incluye las rechazadas)')

    // Minuto siguiente: la ventana es nueva y la petición pasa.
    reloj = new Date(T0.getTime() + 60_000)
    const siguiente = await adaptador.manejarMcpOps(pedir(), depsAdaptador)
    assert.equal(siguiente.status, 200, 'al empezar el minuto siguiente la petición pasa')
    console.log('ok   DX-05b límite: 60 pasan, la 61 y la 62 responden 429 (Retry-After 50), el minuto siguiente pasa (ventana nueva)')
  } finally {
    await raw.end({ timeout: 5 })
    await base.destruir()
  }
}

main().catch((e) => {
  console.error('FAIL dx05-vencimiento-limite\n', e)
  process.exit(1)
})
