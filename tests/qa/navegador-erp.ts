// Prueba de navegador (Chromium headless, Playwright) de la puerta trasera token → sesión ERP (lib/mcp/sesion-web.ts).
// Pasos:
//   a) Sin token: POST /api/mcp/sesion → 401; abrir /erp/cotizador → redirige a /erp/login (no entra).
//   b) Con token (Authorization: Bearer desde VDO_MCP_TOKEN): POST /api/mcp/sesion en el MISMO contexto del navegador
//      → 200 y {ok:true, usuario:{rol:"admin"}}; el contexto queda con la cookie veta_erp_session.
//   c) Con esa sesión: abrir /erp/cotizador y /erp/clientes → no redirige a login; captura PNG en tests/qa/out/.
//   d) Token inexistente → 401 y ninguna cookie nueva en un contexto limpio.
//
// Uso (desde la raíz del repo, con el entorno cargado):
//   set -a; . /tmp/veta-navegador.env; set +a      # define VDO_MCP_TOKEN (no se imprime)
//   npx tsx tests/qa/navegador-erp.ts [http://localhost:3100]
// Por defecto solo acepta localhost/127.0.0.1. Para otro host hace falta VETA_NAV_CONFIRMAR_HOST=1 (y
// eso es una decisión explícita del Supervisor: el canje toca la base que sirva ese host).
// Nunca imprime el token ni valores de cookies: solo nombres, códigos HTTP y URLs.
import { existsSync, mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { chromium, type BrowserContext } from '@playwright/test'

const BASE = process.argv[2] ?? process.env.VETA_NAV_BASE ?? 'http://localhost:3100'
const CARPETA_CAPTURAS = join(process.cwd(), 'tests', 'qa', 'out')
const TOKEN = process.env.VDO_MCP_TOKEN ?? ''
const TOKEN_INEXISTENTE = 'vdo_mcp_' + 'A'.repeat(43)
const COOKIE_ERP = 'veta_erp_session'

type Paso = { nombre: string; ok: boolean; detalle: string }
const pasos: Paso[] = []
const registrar = (nombre: string, ok: boolean, detalle: string) => {
  pasos.push({ nombre, ok, detalle })
  console.log(`${ok ? 'ok   ' : 'FALLO'} ${nombre} — ${detalle}`)
}

async function canjear(contexto: BrowserContext, bearer: string | null) {
  const cabeceras: Record<string, string> = { 'content-type': 'application/json' }
  if (bearer !== null) cabeceras.authorization = `Bearer ${bearer}`
  const r = await contexto.request.post(`${BASE}/api/mcp/sesion`, { headers: cabeceras, failOnStatusCode: false })
  let cuerpo: unknown = null
  try {
    cuerpo = await r.json()
  } catch {
    cuerpo = null
  }
  return { status: r.status(), cuerpo }
}

async function cookiesErp(contexto: BrowserContext) {
  return (await contexto.cookies()).filter((c) => c.name === COOKIE_ERP)
}

async function abrir(pagina: import('@playwright/test').Page, ruta: string, captura?: string) {
  await pagina.goto(`${BASE}${ruta}`, { waitUntil: 'domcontentloaded', timeout: 180_000 })
  await pagina.waitForLoadState('networkidle', { timeout: 60_000 }).catch(() => {})
  if (captura) await pagina.screenshot({ path: join(CARPETA_CAPTURAS, captura), fullPage: false })
  return pagina.url()
}

async function main(): Promise<number> {
  const host = new URL(BASE).hostname
  if (!['localhost', '127.0.0.1'].includes(host) && process.env.VETA_NAV_CONFIRMAR_HOST !== '1') {
    console.error(`Negado: ${host} no es local. Usa VETA_NAV_CONFIRMAR_HOST=1 solo con autorización explícita.`)
    return 2
  }
  if (!TOKEN) {
    console.error('Falta VDO_MCP_TOKEN en el entorno (no se imprime).')
    return 2
  }
  mkdirSync(CARPETA_CAPTURAS, { recursive: true })

  // Binario de Chromium: VETA_NAV_CHROMIUM, o el headless shell ya instalado en la caché de Playwright
  // (la versión del paquete puede esperar otra revisión; no se descarga nada).
  const candidatos = [
    process.env.VETA_NAV_CHROMIUM,
    join(homedir(), '.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell'),
    join(homedir(), '.cache/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-linux64/chrome-headless-shell'),
  ].filter((c): c is string => !!c)
  const ejecutable = candidatos.find((c) => existsSync(c))
  if (!ejecutable) {
    console.error('No hay Chromium instalado. Define VETA_NAV_CHROMIUM con la ruta a un binario.')
    return 2
  }
  const navegador = await chromium.launch({ headless: true, executablePath: ejecutable })
  try {
    // a) Sin token.
    const anonimo = await navegador.newContext()
    const sinToken = await canjear(anonimo, null)
    registrar('a1 POST /api/mcp/sesion sin token', sinToken.status === 401, `HTTP ${sinToken.status}`)
    const urlAnonimo = await abrir(await anonimo.newPage(), '/erp/cotizador')
    registrar('a2 /erp/cotizador sin sesión redirige a login', urlAnonimo.includes('/erp/login'), `URL final ${new URL(urlAnonimo).pathname}`)
    await anonimo.close()

    // b) Con token, en el mismo contexto del navegador.
    const contexto = await navegador.newContext()
    const conToken = await canjear(contexto, TOKEN)
    const cuerpo = conToken.cuerpo as { ok?: boolean; usuario?: { rol?: string; nombre?: string } } | null
    registrar('b1 POST /api/mcp/sesion con token → 200', conToken.status === 200, `HTTP ${conToken.status}`)
    registrar('b2 respuesta ok y rol admin', cuerpo?.ok === true && cuerpo?.usuario?.rol === 'admin', `ok=${cuerpo?.ok} rol=${cuerpo?.usuario?.rol}`)
    const cookies = await cookiesErp(contexto)
    registrar('b3 cookie veta_erp_session escrita', cookies.length === 1, `cookies con ese nombre: ${cookies.length}, httpOnly=${cookies[0]?.httpOnly ?? 'n/a'}`)

    // c) La sesión abre el ERP.
    const pagina = await contexto.newPage()
    const urlCot = await abrir(pagina, '/erp/cotizador', 'navegador-cotizador.png')
    const tituloCot = await pagina.title()
    registrar('c1 /erp/cotizador NO redirige a login', !urlCot.includes('/erp/login'), `URL final ${new URL(urlCot).pathname}; título "${tituloCot.slice(0, 60)}"`)
    const urlCli = await abrir(pagina, '/erp/clientes', 'navegador-clientes.png')
    registrar('c2 /erp/clientes NO redirige a login', !urlCli.includes('/erp/login'), `URL final ${new URL(urlCli).pathname}`)
    const encabezado = await pagina.locator('h1').first().textContent({ timeout: 5_000 }).catch(() => null)
    registrar('c3 la página muestra un encabezado', encabezado !== null && encabezado.trim().length > 0, `h1: "${(encabezado ?? '').trim().slice(0, 60)}"`)
    await contexto.close()

    // d) Token inexistente: 401 y ninguna cookie.
    const malo = await navegador.newContext()
    const inexistente = await canjear(malo, TOKEN_INEXISTENTE)
    const cookiesMalo = await cookiesErp(malo)
    registrar('d1 token inexistente → 401 sin cookie', inexistente.status === 401 && cookiesMalo.length === 0, `HTTP ${inexistente.status}, cookies ${cookiesMalo.length}`)
    await malo.close()
  } finally {
    await navegador.close()
  }

  const fallos = pasos.filter((p) => !p.ok).length
  console.log(`\n${pasos.length - fallos}/${pasos.length} pasos ok · capturas en tests/qa/out/`)
  return fallos > 0 ? 1 : 0
}

main().then(
  (codigo) => process.exit(codigo),
  (err: unknown) => {
    console.error(`Error de la prueba: ${(err as Error).name}: ${(err as Error).message.split('\n')[0].slice(0, 200)}`)
    process.exit(1)
  },
)
