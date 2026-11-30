// Verificación única del proyecto: tipos, lint y pruebas unitarias.
// Uso:
//   npm run verify                 tipos + lint + pruebas unitarias
//   npm run verify:unit            solo pruebas unitarias (--solo-unit)
//   npm run verify -- --build      además, next build (necesita .env.local real)
//
// Node puro, sin dependencias nuevas. Sin shell: cada herramienta se ejecuta
// como `process.execPath <script.js>` para que funcione igual en Windows.
// El SESSION_SECRET se genera en memoria y nunca se imprime ni se escribe.

import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const args = new Set(process.argv.slice(2))
const SOLO_UNIT = args.has('--solo-unit')
const CON_BUILD = args.has('--build')

// Valores de entorno de las pruebas. El secreto es efímero (por ejecución).
const SESSION_SECRET = randomBytes(32).toString('base64')
const DATABASE_URL = 'postgres://test:test@localhost:5432/no_connect_placeholder'
const SECRETOS = [SESSION_SECRET, DATABASE_URL]
const TIMEOUT_PRUEBA_MS = 180_000

// Quita cualquier secreto de un texto antes de mostrarlo.
function sanear(texto) {
  let limpio = texto
  for (const s of SECRETOS) limpio = limpio.split(s).join('[REDACTADO]')
  return limpio
}

// Resuelve el script JS de un binario de node_modules leyendo su "bin" en package.json.
function binDe(paquete, nombreBin) {
  const pkgPath = path.join(RAIZ, 'node_modules', paquete, 'package.json')
  if (!existsSync(pkgPath)) throw new Error(`Falta node_modules/${paquete}. Corre: npm ci`)
  const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'))
  const rel = typeof pkg.bin === 'string' ? pkg.bin : pkg.bin?.[nombreBin]
  if (!rel) throw new Error(`${paquete} no declara el bin "${nombreBin}"`)
  return path.join(RAIZ, 'node_modules', paquete, rel)
}

// Ejecuta node con un script; devuelve { code, salida } sin lanzar excepciones.
function correr(scriptJs, argumentos, { env = process.env, timeoutMs = TIMEOUT_PRUEBA_MS } = {}) {
  return new Promise((resolve) => {
    const hijo = spawn(process.execPath, [scriptJs, ...argumentos], {
      cwd: RAIZ,
      env,
      shell: false,
      windowsHide: true,
    })
    let salida = ''
    hijo.stdout.on('data', (d) => { salida += d.toString() })
    hijo.stderr.on('data', (d) => { salida += d.toString() })
    const reloj = setTimeout(() => { hijo.kill(); salida += '\n[verify] tiempo agotado' }, timeoutMs)
    hijo.on('error', (err) => { clearTimeout(reloj); resolve({ code: 1, salida: String(err.message) }) })
    hijo.on('close', (code) => { clearTimeout(reloj); resolve({ code: code ?? 1, salida }) })
  })
}

// Recorre lib/ buscando *.test.ts (sin node_modules).
function pruebasUnitarias(dir = path.join(RAIZ, 'lib'), acumulado = []) {
  for (const nombre of readdirSync(dir).sort()) {
    const completo = path.join(dir, nombre)
    if (statSync(completo).isDirectory()) pruebasUnitarias(completo, acumulado)
    else if (nombre.endsWith('.test.ts')) acumulado.push(completo)
  }
  return acumulado
}

// Cuenta casos aprobados según los formatos que usan las pruebas del repo.
function contarCasos(salida) {
  const resumen = salida.match(/(\d+)\/\d+ pruebas pasaron/)
  if (resumen) return Number(resumen[1])
  const casos = salida.match(/(\d+) casos ok/)
  if (casos) return Number(casos[1])
  return salida.split('\n').filter((l) => /^(ok\b|\s*✓)/.test(l)).length
}

// Primera línea con el error literal de una prueba fallida.
function errorLiteral(salida) {
  const lineas = salida.split('\n').map((l) => l.trimEnd()).filter(Boolean)
  const error = lineas.find((l) => /FAIL|Error|error|AssertionError|✗/.test(l))
  return (error ?? lineas.at(-1) ?? '(sin salida)').slice(0, 300)
}

async function main() {
  const pasos = []   // { nombre, ok, detalle }
  const fallidas = [] // { archivo, error }
  let casosOk = 0
  let archivosOk = 0
  let archivosTotal = 0

  if (!SOLO_UNIT) {
    const tsc = await correr(binDe('typescript', 'tsc'), ['--noEmit'], { env: process.env })
    pasos.push({ nombre: 'Tipos (tsc --noEmit)', ok: tsc.code === 0 })
    if (tsc.code !== 0) console.log(sanear(tsc.salida).split('\n').slice(-40).join('\n'))

    const eslint = await correr(binDe('eslint', 'eslint'), ['.'], { env: process.env })
    pasos.push({ nombre: 'Lint (eslint .)', ok: eslint.code === 0 })
    if (eslint.code !== 0) console.log(sanear(eslint.salida).split('\n').slice(-60).join('\n'))
  }

  const envPruebas = { ...process.env, SESSION_SECRET, DATABASE_URL }
  const tsxCli = binDe('tsx', 'tsx')
  const archivos = pruebasUnitarias()
  archivosTotal = archivos.length
  for (const archivo of archivos) {
    const rel = path.relative(RAIZ, archivo).split(path.sep).join('/')
    const r = await correr(tsxCli, [archivo], { env: envPruebas })
    const salida = sanear(r.salida)
    if (r.code === 0) {
      archivosOk++
      casosOk += contarCasos(salida)
    } else {
      fallidas.push({ archivo: rel, error: errorLiteral(salida) })
      console.log(`  ✗ ${rel}`)
      console.log(salida.split('\n').slice(-15).map((l) => `      ${l}`).join('\n'))
    }
  }
  pasos.push({
    nombre: `Pruebas unitarias (${archivosTotal} archivos lib/**/*.test.ts)`,
    ok: fallidas.length === 0,
    detalle: `${archivosOk}/${archivosTotal} archivos, ${casosOk} casos`,
  })

  if (CON_BUILD) {
    const build = await correr(binDe('next', 'next'), ['build'], { env: process.env, timeoutMs: 900_000 })
    pasos.push({ nombre: 'Construcción (next build)', ok: build.code === 0 })
    if (build.code !== 0) console.log(sanear(build.salida).split('\n').slice(-40).join('\n'))
  }

  console.log('')
  for (const p of pasos) {
    const marca = p.ok ? '✓' : '✗'
    console.log(`${marca} ${p.nombre}${p.detalle ? ` — ${p.detalle}` : ''}`)
  }

  const pasaron = pasos.filter((p) => p.ok).length
  console.log('')
  console.log(`Resumen: ${pasaron}/${pasos.length} pasos OK. Pruebas unitarias: ${archivosOk}/${archivosTotal} archivos, ${casosOk} casos OK.`)

  if (fallidas.length > 0) {
    console.log(`Pruebas fallidas (${fallidas.length}):`)
    for (const f of fallidas) console.log(`  - ${f.archivo}: ${f.error}`)
  }

  const todoOk = pasos.every((p) => p.ok)
  process.exitCode = todoOk ? 0 : 1
}

main().catch((err) => {
  console.error(`[verify] error inesperado: ${sanear(String(err?.message ?? err))}`)
  process.exitCode = 1
})
