// Ubicada en lib/auth (no en lib/data/actions): cobertura-acciones.test.ts importa todo .ts de actions/.
// Prueba las exportaciones REALES de longpoll.ts (no una copia del protocolo):
// longPollVersionAction y fetchVersionTokenAction deben exigir sesión de empleado y el permiso
// erp:acceso antes de tocar la base. Las pruebas de denegación nunca llegan a la base.
// Sin cookie real: se intercepta next/headers y se sella una sesión con iron-session.
import assert from 'node:assert/strict'
import Module from 'node:module'
import fs from 'node:fs'
import path from 'node:path'
import { sealData } from 'iron-session'

// Entorno mínimo para importar los módulos (placeholders, nunca se abre conexión).
process.env.SESSION_SECRET ??= 'placeholder-session-secret-solo-pruebas-0123456789'
process.env.DATABASE_URL ??= 'postgres://test:test@localhost:5432/no_connect_placeholder'

let cookieActual: string | undefined
const moduloOriginal = (Module as unknown as { _load: (...a: unknown[]) => unknown })._load
;(Module as unknown as { _load: (...a: unknown[]) => unknown })._load = function (request: unknown, ...resto: unknown[]) {
  if (request === 'next/headers') {
    return {
      cookies: async () => ({
        get: (nombre: string) =>
          cookieActual !== undefined && nombre === 'veta_erp_session' ? { name: nombre, value: cookieActual } : undefined,
        set: () => undefined,
        has: (nombre: string) => cookieActual !== undefined && nombre === 'veta_erp_session',
      }),
    }
  }
  return moduloOriginal.call(this, request, ...resto)
}

// Importaciones tras parchear next/headers (require, no import estático, para que el parche aplique).
// eslint-disable-next-line @typescript-eslint/no-require-imports
const longpoll = require('../data/actions/longpoll') as typeof import('../data/actions/longpoll')
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { PERMISOS_POR_ROL } = require('./permisos') as typeof import('./permisos')
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { esAccionProtegida } = require('./accion') as typeof import('./accion')
// eslint-disable-next-line @typescript-eslint/no-require-imports
const errores = require('./errors') as typeof import('./errors')

async function sellarSesion(rol: string): Promise<string> {
  return sealData(
    { usuarioId: 'u-prueba', personaId: null, nombre: 'Prueba', email: 'p@prueba.test', rol },
    { password: process.env.SESSION_SECRET as string },
  )
}

async function lanza(promesa: Promise<unknown>, clase: new (...a: never[]) => Error): Promise<void> {
  try {
    await promesa
  } catch (err) {
    assert.ok(err instanceof clase, `esperaba ${clase.name}, llegó ${(err as Error)?.name}: ${(err as Error)?.message}`)
    return
  }
  assert.fail(`esperaba que lanzara ${clase.name}`)
}

const acciones = [
  ['longPollVersionAction', () => longpoll.longPollVersionAction('v0')],
  ['fetchVersionTokenAction', () => longpoll.fetchVersionTokenAction()],
] as const

async function run(): Promise<void> {
  const casos: [string, () => Promise<void>][] = []

  for (const [nombre, invocar] of acciones) {
    casos.push([`${nombre} está envuelta por protegerAccion`, async () => {
      const fn = (longpoll as unknown as Record<string, unknown>)[nombre]
      assert.equal(esAccionProtegida(fn), true)
    }])

    casos.push([`${nombre} sin cookie de sesión -> NoAutenticadoError`, async () => {
      cookieActual = undefined
      await lanza(invocar(), errores.NoAutenticadoError)
    }])

    casos.push([`${nombre} con sesión sin erp:acceso -> NoAutorizadoError (no toca la base)`, async () => {
      const original = PERMISOS_POR_ROL.comercial
      PERMISOS_POR_ROL.comercial = original.filter((p) => p !== 'erp:acceso')
      try {
        cookieActual = await sellarSesion('comercial')
        await lanza(invocar(), errores.NoAutorizadoError)
      } finally {
        PERMISOS_POR_ROL.comercial = original
        cookieActual = undefined
      }
    }])
  }

  casos.push(['inventario declara erp:acceso para ambas acciones', async () => {
    const inv = JSON.parse(fs.readFileSync(path.join(__dirname, 'inventario-acciones.json'), 'utf8')) as {
      archivo: string; nombre: string; clasificacion: string; permiso?: string
    }[]
    for (const [nombre] of acciones) {
      const entrada = inv.find((e) => e.archivo === 'lib/data/actions/longpoll.ts' && e.nombre === nombre)
      assert.ok(entrada, `falta ${nombre} en el inventario`)
      assert.equal(entrada.clasificacion, 'protegida')
      assert.equal(entrada.permiso, 'erp:acceso')
    }
  }])

  let fallos = 0
  for (const [nombre, fn] of casos) {
    try {
      await fn()
      console.log(`ok - ${nombre}`)
    } catch (err) {
      fallos++
      console.error(`FALLO - ${nombre}: ${(err as Error).message}`)
    }
  }
  console.log(`${casos.length - fallos}/${casos.length} pruebas pasaron`)
  if (fallos > 0) process.exitCode = 1
}

void run().finally(() => {
  ;(Module as unknown as { _load: unknown })._load = moduloOriginal
})
