// Inventario estatico: secciones del DataStore usadas por cada ruta de app/erp.
// Solo lee codigo fuente. No ejecuta la app, no conecta a BD. Escribe solo en runs/fase0-inventario/.
import fs from 'node:fs'
import path from 'node:path'

const ROOT = '/home/airhon/Proyectos/empresa_muebles'
const OUT = path.join(ROOT, 'runs/fase0-inventario')
const rel = (p) => path.relative(ROOT, p).split(path.sep).join('/')
const read = (p) => fs.readFileSync(p, 'utf8')
const stripComments = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

// ---------- 1. Secciones de primer nivel de interface DataStore ----------
const cLines = read(path.join(ROOT, 'lib/data/contracts.ts')).split('\n')
const start = cLines.findIndex((l) => /^export interface DataStore\s*\{/.test(l))
if (start < 0) throw new Error('no se encontro export interface DataStore')
const secciones = []
let depth = 0
for (let i = start; i < cLines.length; i++) {
  const linea = cLines[i].replace(/\/\/.*$/, "")
  if (i > start && depth === 1) {
    const m = linea.match(/^\s*(\w+)\s*\??\s*:/)
    if (m) secciones.push(m[1])
  }
  depth += (linea.match(/\{/g) || []).length - (linea.match(/\}/g) || []).length
  if (i > start && depth <= 0) break
}
const SEC = new Set(secciones)

// ---------- 2. Seccion -> campos de StoreSnapshot (drizzle-impl.ts, bloque const store) ----------
const dLines = read(path.join(ROOT, 'lib/data/drizzle-impl.ts')).split('\n')
const sStart = dLines.findIndex((l) => /const store: DataStore = \{/.test(l))
const sEnd = dLines.findIndex((l, i) => i > sStart && /^  \}\s*$/.test(l))
const bloques = {}
let cur = null
for (let i = sStart + 1; i < sEnd; i++) {
  const m = dLines[i].match(/^    (\w+)\s*:/)
  if (m) {
    cur = m[1]
    bloques[cur] = ''
  }
  if (cur) bloques[cur] += dLines[i] + '\n'
}
const camposPorSeccion = {}
for (const [sec, txt] of Object.entries(bloques)) {
  camposPorSeccion[sec] = [...new Set([...txt.matchAll(/\bdata\.(\w+)/g)].map((m) => m[1]))].sort()
}

// Campo snapshot -> tabla(s) BD (snapshot-tables.ts CAMPOS_SNAPSHOT: tabla -> campo)
const csBlock = read(path.join(ROOT, 'lib/data/snapshot-tables.ts')).match(/export const CAMPOS_SNAPSHOT = \{([\s\S]*?)\n\}/)[1]
const tablaPorCampo = {}
for (const m of csBlock.matchAll(/^\s*(\w+)\s*:\s*'(\w+)'/gm)) (tablaPorCampo[m[2]] ??= []).push(m[1])

// ---------- 3. Grafo de imports ----------
const EXTS = ['', '.ts', '.tsx', '/index.ts', '/index.tsx']
function resolveImport(fromFile, spec) {
  let base
  if (spec.startsWith('.')) base = path.resolve(path.dirname(fromFile), spec)
  else if (spec.startsWith('@/')) base = path.join(ROOT, spec.slice(2))
  else return null
  for (const b of [base, base.replace(/\.js$/, '')]) {
    for (const e of EXTS) {
      const cand = b + e
      if (fs.existsSync(cand) && fs.statSync(cand).isFile()) return cand
    }
  }
  return null
}
const importCache = new Map()
function importsOf(file) {
  if (importCache.has(file)) return importCache.get(file)
  const txt = read(file)
  const specs = new Set()
  for (const m of txt.matchAll(/^\s*import\s+(?:type\s+)?[^;'"]*?from\s*['"]([^'"]+)['"]/gm)) specs.add(m[1])
  for (const m of txt.matchAll(/^\s*import\s*['"]([^'"]+)['"]/gm)) specs.add(m[1])
  for (const m of txt.matchAll(/^\s*export\s+(?:\*|\{[^}]*\})\s*from\s*['"]([^'"]+)['"]/gm)) specs.add(m[1])
  for (const m of txt.matchAll(/import\(\s*['"]([^'"]+)['"]\s*\)/g)) specs.add(m[1])
  const res = []
  const unresolved = []
  for (const s of specs) {
    const r = resolveImport(file, s)
    if (r) res.push(r)
    else if (s.startsWith('.') || s.startsWith('@/')) unresolved.push(s)
  }
  const out = { res, unresolved }
  importCache.set(file, out)
  return out
}
function closure(roots) {
  const seen = new Set()
  const queue = [...roots]
  const unresolved = new Set()
  while (queue.length) {
    const f = queue.shift()
    if (seen.has(f)) continue
    seen.add(f)
    const imp = importsOf(f)
    imp.unresolved.forEach((u) => unresolved.add(`${rel(f)} -> ${u}`))
    for (const r of imp.res) if (!seen.has(r)) queue.push(r)
  }
  return { files: [...seen], unresolved: [...unresolved] }
}

// ---------- 4. Archivos del repo ----------
const todos = []
function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (['node_modules', '.next', '.git', '.opencode', 'runs', 'poc_screenshots'].includes(e.name)) continue
    const p = path.join(dir, e.name)
    if (e.isDirectory()) walk(p)
    else if (/\.(ts|tsx)$/.test(e.name)) todos.push(p)
  }
}
for (const d of ['app', 'components', 'lib', 'hooks']) if (fs.existsSync(path.join(ROOT, d))) walk(path.join(ROOT, d))

// ---------- 5. Fuentes de store ----------
// a) lectura directa del DataStore (contexto/singleton)
const DS_HOOKS = ['useDataStore', 'useDataStoreContext', 'getDataStore']
// b) bridges "compat": exportan useXCompat() cuyo objeto devuelto contiene { store } (CompatStore).
//    NO llaman useDataStore: construyen el store a partir de queries TanStack.
const COMPAT_BRIDGE_FILES = todos.filter((f) => /\/lib\/data\/queries\/[^/]*-compat\.tsx$/.test(f))
const COMPAT_HOOKS = new Set()
for (const f of COMPAT_BRIDGE_FILES) for (const m of read(f).matchAll(/export function (use\w+Compat)\b/g)) COMPAT_HOOKS.add(m[1])
const ALL_HOOKS = [...DS_HOOKS, ...COMPAT_HOOKS]
const HOOK_SRC = `(?:${ALL_HOOKS.join('|')})`

// Archivos que IMPLEMENTAN el store (no son consumidores): quedan en el cierre pero no se les atribuye uso
const IMPLEMENTACION = new Set([
  'lib/data/mock-store.ts',
  'lib/data/fixtures.ts',
  'lib/data/drizzle-impl.ts',
  'lib/data/store.ts',
  'lib/data/snapshot.ts',
  'lib/data/contracts.ts',
])

// ---------- 6. Uso de secciones por archivo ----------
function usoEnArchivo(file) {
  const txt = stripComments(read(file))
  const dsVars = new Set() // variables con un DataStore directo
  const cpVars = new Set() // variables con objeto compat (.store) o store extraido de bridge
  const usados = new Set()
  const usaHookDS = new RegExp(`\\b(${DS_HOOKS.join('|')})\\s*\\(`).test(txt)
  const usaCompat = [...COMPAT_HOOKS].filter((h) => new RegExp(`\\b${h}\\s*\\(`).test(txt))

  // binding simple: const x = HOOK(
  for (const m of txt.matchAll(new RegExp(`(?:const|let|var)\\s+(\\w+)\\s*(?::[^=]+)?=\\s*(${HOOK_SRC})\\s*\\(`, 'g'))) {
    ;(DS_HOOKS.includes(m[2]) ? dsVars : cpVars).add(m[1])
  }
  // destructuring: const { a, b: c } = HOOK() | var
  for (const m of txt.matchAll(new RegExp(`(?:const|let|var)\\s*\\{([^}]*)\\}\\s*(?::[^=]+)?=\\s*(${HOOK_SRC}\\s*\\(\\s*\\)|\\w+)`, 'g'))) {
    const origen = m[2].replace(/\s*\(\s*\)$/, '')
    const esDS = DS_HOOKS.includes(origen) || dsVars.has(origen)
    const esCP = COMPAT_HOOKS.has(origen) || cpVars.has(origen)
    if (!esDS && !esCP) continue
    for (const part of m[1].split(',')) {
      const [kRaw, aRaw] = part.trim().split(':').map((x) => x && x.trim())
      const key = (kRaw || '').replace(/^\.\.\./, '')
      const alias = aRaw || key
      if (esDS && SEC.has(key)) usados.add(key)
      if (esCP && key === 'store' && alias) dsVars.add(alias)
    }
  }
  // alias simple: const ds = store
  for (const m of txt.matchAll(/(?:const|let)\s+(\w+)\s*=\s*(\w+)\s*;?\s*$/gm)) {
    if (dsVars.has(m[2])) dsVars.add(m[1])
    if (cpVars.has(m[2])) cpVars.add(m[1])
  }

  for (const v of dsVars) {
    for (const m of txt.matchAll(new RegExp(`\\b${v}\\??\\.(\\w+)\\b`, 'g'))) if (SEC.has(m[1])) usados.add(m[1])
    for (const m of txt.matchAll(new RegExp(`\\b${v}\\??\\[['"](\\w+)['"]\\]`, 'g'))) if (SEC.has(m[1])) usados.add(m[1])
  }
  for (const v of cpVars) {
    for (const m of txt.matchAll(new RegExp(`\\b${v}\\??\\.store\\??\\.(\\w+)\\b`, 'g'))) if (SEC.has(m[1])) usados.add(m[1])
  }
  for (const h of DS_HOOKS) {
    for (const m of txt.matchAll(new RegExp(`\\b${h}\\s*\\(\\s*\\)\\??\\.(\\w+)`, 'g'))) if (SEC.has(m[1])) usados.add(m[1])
  }

  // Store recibido por props/parametro: nombre tipado DataStore, o accesos a nombres no ligados en el archivo
  const ambiguo = []
  const tipado = /\b(store|dataStore|ds)\??\s*:\s*DataStore\b/.test(txt)
  const libres = new Set()
  if (dsVars.size === 0 && cpVars.size === 0) {
    for (const m of txt.matchAll(/\b(store|dataStore|ds)\??\.(\w+)\b/g)) {
      if (SEC.has(m[2])) {
        libres.add(m[2])
        usados.add(m[2])
      }
    }
  }
  if (tipado && dsVars.size === 0) ambiguo.push('recibe DataStore tipado por props/parametro')
  if (libres.size) ambiguo.push(`accesos a store no ligado en el archivo (${[...libres].sort().join(', ')})`)

  return { usados: [...usados].sort(), ambiguo, hooks: { dataStore: usaHookDS, compat: usaCompat } }
}

// ---------- 7. Rutas ERP ----------
const pages = todos.filter((f) => /\/app\/erp\/.*\/page\.tsx$/.test(f)).sort()
const layouts = todos.filter((f) => /\/app\/erp\/(.*\/)?layout\.tsx$/.test(f)).sort()
const routeOf = (f) =>
  '/' + path.dirname(rel(f)).replace(/^app\//, '').split('/').filter((s) => !/^\(.*\)$/.test(s)).join('/')
const esServerAction = (f) => /^\s*['"]use server['"]\s*;?\s*$/m.test(read(f))

const rutas = {}
const enCierre = {} // archivo relativo -> Set de rutas cuyo cierre lo incluye
for (const page of pages) {
  const ancestros = layouts.filter((l) => (path.dirname(page) + path.sep).startsWith(path.dirname(l) + path.sep))
  const cl = closure([page, ...ancestros])
  const secs = new Set()
  const secsRender = new Set()
  const motivos = []
  const porArchivo = {}
  const ruta = routeOf(page)
  for (const f of cl.files) {
    ;(enCierre[rel(f)] ??= new Set()).add(ruta)
    if (IMPLEMENTACION.has(rel(f))) continue
    const u = usoEnArchivo(f)
    if (u.usados.length) porArchivo[rel(f)] = u.usados
    u.usados.forEach((s) => secs.add(s))
    if (!esServerAction(f)) u.usados.forEach((s) => secsRender.add(s))
    u.ambiguo.forEach((a) => motivos.push(`${rel(f)}: ${a}`))
  }
  const compatEnPage = [...COMPAT_HOOKS].filter((h) => new RegExp(`\\b${h}\\s*\\(`).test(stripComments(read(page))))
  rutas[ruta] = {
    archivo: rel(page),
    layouts: ancestros.map(rel),
    archivos_en_cierre: cl.files.length,
    bridges_compat_en_page: compatEnPage,
    secciones: [...secs].sort(),
    secciones_sin_server_actions: [...secsRender].sort(),
    cierre_vacio: secs.size === 0,
    ambiguo: motivos.length > 0,
    motivos_ambiguo: motivos,
    secciones_por_archivo: porArchivo,
    imports_no_resueltos: cl.unresolved,
  }
}

// ---------- 8. Archivos fuera de app/erp que usan store/hooks ----------
const usaStoreFuera = todos.filter((f) => {
  if (rel(f).startsWith('app/erp/')) return false
  return new RegExp(`\\b(${[...ALL_HOOKS, 'DataStore'].join('|')})\\b`).test(stripComments(read(f)))
})
const fueraErp = {}
for (const f of usaStoreFuera.sort()) {
  const r = rel(f)
  const u = usoEnArchivo(f)
  const rutasErp = enCierre[r] ? [...enCierre[r]].sort() : []
  fueraErp[r] = {
    grupo: /^app\/\(publico\)/.test(r) ? 'publico' : /^components\/veta\//.test(r) ? 'componentes_veta' : /^lib\//.test(r) ? 'lib' : 'otro',
    secciones: u.usados,
    hooks: u.hooks,
    rutas_erp_que_lo_incluyen_en_cierre: rutasErp,
    pertenece_a_ruta_erp: rutasErp.length > 0,
  }
}

// ---------- 9. Secciones -> campos/tablas ----------
const bridgesPorSeccion = {}
for (const f of COMPAT_BRIDGE_FILES) {
  for (const m of stripComments(read(f)).matchAll(/^\s+(\w+)\s*:\s*(?:\{|\(|\w+\.)/gm)) {
    if (SEC.has(m[1])) (bridgesPorSeccion[m[1]] ??= new Set()).add(rel(f))
  }
}
const seccionesTablas = {}
for (const sec of secciones) {
  const campos = camposPorSeccion[sec] ?? []
  seccionesTablas[sec] = {
    fuente_drizzle: sec in bloques ? 'lib/data/drizzle-impl.ts (bloque const store)' : 'NO ENCONTRADA en drizzle-impl.ts',
    campos_snapshot: campos,
    tablas_bd: [...new Set(campos.flatMap((c) => tablaPorCampo[c] ?? ['(sin mapeo en CAMPOS_SNAPSHOT)']))],
    expuesta_por_bridges_compat_aprox: bridgesPorSeccion[sec] ? [...bridgesPorSeccion[sec]].sort() : [],
  }
}
const sinBloque = secciones.filter((s) => !(s in bloques))
const bloqueSinContrato = Object.keys(bloques).filter((s) => !SEC.has(s))

// ---------- 10. Escritura ----------
const usoPorSeccion = {}
for (const [ruta, info] of Object.entries(rutas)) for (const s of info.secciones) (usoPorSeccion[s] ??= []).push(ruta)
const usoRenderPorSeccion = {}
for (const [ruta, info] of Object.entries(rutas)) for (const s of info.secciones_sin_server_actions) (usoRenderPorSeccion[s] ??= []).push(ruta)

fs.mkdirSync(OUT, { recursive: true })
fs.writeFileSync(path.join(OUT, 'rutas_secciones.json'), JSON.stringify(rutas, null, 2) + '\n')
fs.writeFileSync(
  path.join(OUT, 'secciones_tablas.json'),
  JSON.stringify({ secciones: seccionesTablas, bloques_drizzle_sin_contrato: bloqueSinContrato, secciones_sin_bloque_drizzle: sinBloque }, null, 2) + '\n',
)
fs.writeFileSync(path.join(OUT, 'archivos_fuera_erp.json'), JSON.stringify(fueraErp, null, 2) + '\n')

const rutasVacias = Object.entries(rutas).filter(([, v]) => v.cierre_vacio).map(([k]) => k)
const ambiguas = Object.entries(rutas).filter(([, v]) => v.ambiguo)
const top = Object.entries(usoRenderPorSeccion).sort((a, b) => b[1].length - a[1].length)
const nunca = secciones.filter((s) => !usoPorSeccion[s])
const unres = Object.values(rutas).flatMap((v) => v.imports_no_resueltos)
const md = []
md.push('# Inventario estatico: secciones del DataStore por ruta ERP', '')
md.push('Generado por `runs/fase0-inventario/inventario.mjs` (analisis estatico: sin ejecutar la app ni la BD). Aproximacion: no resuelve accesos dinamicos ni props pasadas entre componentes.', '')
md.push('## Totales', '')
md.push(`- Secciones en \`interface DataStore\`: ${secciones.length}`)
md.push(`- Rutas (page.tsx bajo app/erp): ${Object.keys(rutas).length}`)
md.push(`- Layouts bajo app/erp: ${layouts.length}`)
md.push(`- Rutas con cierre sin uso de store: ${rutasVacias.length}${rutasVacias.length ? ' (' + rutasVacias.join(', ') + ')' : ''}`)
md.push(`- Rutas marcadas ambiguas: ${ambiguas.length}`)
md.push(`- Archivos fuera de app/erp que usan store/hooks: ${Object.keys(fueraErp).length} (con ruta ERP en su cierre: ${Object.values(fueraErp).filter((x) => x.pertenece_a_ruta_erp).length})`, '')
md.push('## Advertencias de metodo', '')
md.push("- `secciones` = atribucion sobre el cierre completo por imports. Incluye server actions `'use server'` que los componentes solo invocan por RPC (p. ej. `lib/data/actions/public.ts`, alcanzado via `components/erp/query-provider.tsx` -> `lib/data/queries/outbox-cotizador.ts`).")
md.push("- `secciones_sin_server_actions` excluye esos archivos. Es la vista mas cercana a lo que renderiza la pagina.")
md.push('- Los bridges `use*Compat` (`lib/data/queries/*-compat.tsx`) NO usan `useDataStore`: construyen un `CompatStore` desde queries TanStack. Sus claves coinciden con nombres de seccion y se cuentan como uso; su origen no es el snapshot de `drizzle-impl.ts`.')
md.push("- `clientes` aparece en las 41 rutas en la vista sin server actions por un solo motivo: `lib/auth/session.ts` (login de cliente, `store.clientes` dentro de la funcion de login) importado desde `app/erp/layout.tsx`. No es lectura de render de cada pagina.")
md.push(`- Archivos de implementacion excluidos de la atribucion (siguen en el cierre): ${[...IMPLEMENTACION].join(', ')}.`, '')
md.push('## Rutas con cierre sin uso de store', '')
md.push(rutasVacias.length ? rutasVacias.map((r) => `- ${r}`).join('\n') : '(ninguna)', '')
md.push('## Secciones usadas por mas rutas (top 15, vista sin server actions)', '')
md.push('| seccion | rutas | ejemplos |', '|---|---|---|')
for (const [s, rs] of top.slice(0, 15)) md.push(`| ${s} | ${rs.length} | ${rs.slice(0, 3).join(', ')} |`)
md.push('', '## Secciones sin uso en ninguna ruta ERP (vista completa)', '')
md.push(nunca.length ? nunca.map((s) => `- ${s}`).join('\n') : '(ninguna)', '')
md.push('## Casos ambiguos', '')
if (!ambiguas.length) md.push('(ninguno)')
for (const [r, v] of ambiguas) {
  md.push(`### ${r}`)
  for (const m of v.motivos_ambiguo) md.push(`- ${m}`)
}
md.push('', '## Control de cobertura', '')
md.push(`- Secciones del contrato sin bloque en drizzle-impl.ts: ${sinBloque.length ? sinBloque.join(', ') : '(ninguna)'}`)
md.push(`- Bloques en drizzle-impl.ts que no estan en el contrato: ${bloqueSinContrato.length ? bloqueSinContrato.join(', ') : '(ninguno)'}`)
md.push(`- Imports relativos o @/ no resueltos: ${unres.length}`)
md.push(`- Bridges compat detectados: ${[...COMPAT_HOOKS].sort().join(', ')}`)
fs.writeFileSync(path.join(OUT, 'resumen.md'), md.join('\n') + '\n')

console.log(JSON.stringify({ secciones: secciones.length, rutas: Object.keys(rutas).length, vacias: rutasVacias.length, ambiguas: ambiguas.length, fueraErp: Object.keys(fueraErp).length, sinBloque: sinBloque.length, bloqueSinContrato, compat: [...COMPAT_HOOKS], unres: unres.length }, null, 2))
