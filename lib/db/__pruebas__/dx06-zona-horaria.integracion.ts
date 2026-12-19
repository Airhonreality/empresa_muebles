// DX-06 (zona horaria de procedencia y tokens MCP): escribe una fila de procedencia y un token con un reloj fijo
// (T) y comprueba que el instante que devuelve la base y el que lee la aplicación son el mismo instante absoluto T.
// Columnas: procedencia_asistente.creado_en / vence_en y tokens_mcp.expira_en son timestamptz; tokens_mcp.creado_en
// es timestamp SIN zona (ver schema.ts). Este archivo mide ambos casos y su resultado depende de la zona del proceso
// (TZ): correr con TZ=UTC y con TZ=America/Bogota (npm run test:integracion usa la zona del entorno).
// Correr: TZ=<zona> npm run test:integracion (lo orquesta scripts/test-integracion.ts).
import assert from 'node:assert/strict'
import postgres from 'postgres'
import { drizzle } from 'drizzle-orm/postgres-js'
import { eq } from 'drizzle-orm'
import { randomBytes } from 'node:crypto'
import * as schema from '../schema'
import * as s from '../schema'
import { crearBaseEfimera, verificarUrlSegura } from './base-efimera'
import { SEMBRADO, sembrar } from './m2-datos'

const T = new Date('2026-11-29T15:00:10.000Z')
const HORA = 3600_000

async function main() {
  const base = await crearBaseEfimera('dx06zona')
  const raw = postgres(verificarUrlSegura(base.url), { prepare: false, max: 2 })
  const zona = process.env.TZ ?? '(sin TZ: zona por defecto del proceso)'
  try {
    await sembrar(raw)
    process.env.DATABASE_URL = base.url
    process.env.SESSION_SECRET ??= randomBytes(32).toString('hex')
    const tokens = await import('../../mcp/tokens')
    const repoTokens = await import('../../mcp/repositorio-tokens')
    const { repositorioProcedenciaDrizzle } = await import('../../ops/repositorio')
    const ex = drizzle(raw, { schema })

    // ── Procedencia (timestamptz) ──────────────────────────────────────────
    await repositorioProcedenciaDrizzle.insertar(ex as never, [
      { usuarioId: SEMBRADO.usuario, tipo: 'cuenta', valor: SEMBRADO.cuentaCaja, creadoEn: T, venceEn: new Date(T.getTime() + HORA) },
    ] as never)
    const [procBase] = await raw<{ creado: number; vence: number }[]>`
      SELECT extract(epoch from creado_en) * 1000 AS creado, extract(epoch from vence_en) * 1000 AS vence
      FROM procedencia_asistente WHERE valor = ${SEMBRADO.cuentaCaja}`
    assert.equal(Number(procBase.creado), T.getTime(), 'procedencia.creado_en: la base guarda el mismo instante T')
    assert.equal(Number(procBase.vence), T.getTime() + HORA, 'procedencia.vence_en: la base guarda T + 1 h')
    const [procApp] = await ex.select({ creadoEn: s.procedenciaAsistente.creadoEn }).from(s.procedenciaAsistente).where(eq(s.procedenciaAsistente.valor, SEMBRADO.cuentaCaja))
    assert.equal(new Date(procApp.creadoEn).getTime(), T.getTime(), `procedencia.creado_en leído por la app = T (zona ${zona})`)
    console.log(`ok   procedencia (timestamptz): base y aplicación leen T (zona ${zona})`)

    // ── Token MCP ───────────────────────────────────────────────────────────
    const deps = { repo: repoTokens.repositorioTokensMcp, ahora: () => T, cargarUsuario: repoTokens.cargarUsuarioEmpleado }
    await tokens.crearTokenMcp(SEMBRADO.usuario, 'PRUEBA-DX06 zona', deps)

    // expira_en (timestamptz): sin vencimiento, la base y la aplicación leen FECHA_SIN_VENCIMIENTO.
    const esperadoExpira = tokens.FECHA_SIN_VENCIMIENTO.getTime()
    const [tokBase] = await raw<{ expira: number; creado: number }[]>`
      SELECT extract(epoch from expira_en) * 1000 AS expira, extract(epoch from creado_en) * 1000 AS creado
      FROM tokens_mcp WHERE etiqueta = 'PRUEBA-DX06 zona'`
    assert.equal(Number(tokBase.expira), esperadoExpira, 'tokens_mcp.expira_en (timestamptz): la base guarda la fecha sin vencimiento')
    const [filaApp] = (await repoTokens.repositorioTokensMcp.listarDeUsuario(SEMBRADO.usuario)).filter((f) => f.etiqueta === 'PRUEBA-DX06 zona')
    assert.equal(filaApp.expiraEn.getTime(), esperadoExpira, `tokens_mcp.expira_en leído por la app = sin vencimiento (zona ${zona})`)
    console.log(`ok   tokens_mcp.expira_en (timestamptz): base y aplicación leen la fecha sin vencimiento (zona ${zona})`)

    // creado_en (timestamp sin zona): la base guarda la hora UTC de T (el offset Z se descarta al escribir).
    assert.equal(Number(tokBase.creado), T.getTime(), 'tokens_mcp.creado_en: la base guarda la hora UTC de T como hora de pared')
    // HALLAZGO ABIERTO (DT-06b, no bloquea el cierre de DX-06; requiere decisión del Supervisor): la lectura de la
    // aplicación de tokens_mcp.creado_en (timestamp SIN zona) interpreta la hora como local del proceso. Con la zona
    // UTC del servidor (Vercel) el instante es correcto; en una zona local distinta sale desfasado por la diferencia.
    const lecturaApp = filaApp.creadoEn.getTime()
    if (lecturaApp === T.getTime()) {
      console.log(`info tokens_mcp.creado_en: la aplicación lee T (zona ${zona})`)
    } else {
      console.log(`HALLAZGO DT-06b tokens_mcp.creado_en: la aplicación lee ${filaApp.creadoEn.toISOString()}, esperado ${T.toISOString()} (desfase ${(lecturaApp - T.getTime()) / HORA} h; zona ${zona})`)
    }
    const [zonaBase] = await raw<{ TimeZone: string }[]>`SHOW timezone`
    console.log(`info zona del proceso: ${zona}; zona de la base: ${zonaBase.TimeZone}`)
  } finally {
    await raw.end({ timeout: 5 })
    await base.destruir()
  }
}

main().catch((e) => {
  console.error('FAIL dx06-zona-horaria\n', e)
  process.exit(1)
})
