// Medición objetiva de tipografía de la portada (WS-A2, deuda técnica cero).
// Uso:
//   npx tsx tests/regresion/tipografia/medicion.ts medir <url-base> <carpeta-salida>
//   npx tsx tests/regresion/tipografia/medicion.ts comparar-json <carpetaA> <carpetaB>
//   npx tsx tests/regresion/tipografia/medicion.ts comparar-png <carpetaA> <carpetaB>
// No sustituye a la lectura visual: mide propiedades computadas, cajas, fuentes
// realmente descargadas (hash del binario) y diferencia de píxeles.
import { chromium, type Page } from '@playwright/test'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const VISTAS = [
  { nombre: '1280x900', ancho: 1280, alto: 900 },
  { nombre: '390x844', ancho: 390, alto: 844 },
] as const

// Desactiva animaciones CSS y transiciones para que la captura sea determinista.
const CSS_SIN_ANIMACION =
  '*,*::before,*::after{animation:none!important;transition:none!important;scroll-behavior:auto!important;caret-color:transparent!important}'

type Elemento = {
  ambito: string
  tag: string
  texto: string
  fontFamily: string
  fontWeight: string
  fontSize: string
  fontStyle: string
  fontStretch: string
  letterSpacing: string
  lineHeight: string
  textTransform: string
  fontFeatureSettings: string
  fontVariationSettings: string
  fontOpticalSizing: string
  caja: { x: number; y: number; w: number; h: number }
  cajaTexto: { x: number; y: number; w: number; h: number }
}

type Medicion = {
  url: string
  vista: string
  fuentesDeclaradas: Array<{ family: string; weight: string; style: string; status: string; unicodeRange: string; display: string }>
  fuentesDescargadas: Array<{ url: string; bytes: number; sha256: string }>
  elementos: Elemento[]
  origenes: { header: { x: number; y: number; w: number; h: number } | null; hero: { x: number; y: number; w: number; h: number } | null }
}

function sha256(buf: Buffer): string {
  return createHash('sha256').update(buf).digest('hex')
}

async function preparar(page: Page, url: string, ancho: number, alto: number): Promise<void> {
  await page.setViewportSize({ width: ancho, height: alto })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(url, { waitUntil: 'load', timeout: 120_000 })
  await page.addStyleTag({ content: CSS_SIN_ANIMACION })
  await page.waitForTimeout(1500)
  await page.evaluate(async () => {
    window.scrollTo(0, 0)
    await document.fonts.ready
    for (const a of document.getAnimations()) {
      try {
        a.finish()
      } catch {
        /* animaciones infinitas: se pausan en el siguiente paso */
      }
    }
    for (const a of document.getAnimations()) {
      try {
        a.pause()
      } catch {
        /* ignorar */
      }
    }
  })
  await page.waitForTimeout(500)
}

const PAGINA_MEDIR = `(() => {
  const recoger = (raiz, ambito) => {
    const salida = [];
    const todos = [raiz, ...Array.from(raiz.querySelectorAll('*'))];
    for (const el of todos) {
      const nodosTexto = Array.from(el.childNodes).filter(
        (n) => n.nodeType === Node.TEXT_NODE && (n.textContent || '').trim().length > 0);
      if (nodosTexto.length === 0) continue;
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      const rango = document.createRange();
      rango.selectNodeContents(nodosTexto[0]);
      const rt = rango.getBoundingClientRect();
      salida.push({
        ambito: ambito, tag: el.tagName.toLowerCase(),
        texto: nodosTexto.map((n) => n.textContent || '').join(' ').trim().slice(0, 60),
        fontFamily: cs.fontFamily, fontWeight: cs.fontWeight, fontSize: cs.fontSize,
        fontStyle: cs.fontStyle, fontStretch: cs.fontStretch, letterSpacing: cs.letterSpacing,
        lineHeight: cs.lineHeight, textTransform: cs.textTransform,
        fontFeatureSettings: cs.fontFeatureSettings, fontVariationSettings: cs.fontVariationSettings,
        fontOpticalSizing: cs.fontOpticalSizing,
        caja: { x: r.x, y: r.y, w: r.width, h: r.height },
        cajaTexto: { x: rt.x, y: rt.y, w: rt.width, h: rt.height },
      });
    }
    return salida;
  };
  const header = document.querySelector('header');
  const hero = document.querySelector('main section') || document.querySelector('section');
  const elementos = [
    ...(header ? recoger(header, 'header') : []),
    ...(hero ? recoger(hero, 'hero') : []),
  ];
  const fuentesDeclaradas = Array.from(document.fonts).map((f) => ({
    family: f.family, weight: f.weight, style: f.style, status: f.status,
    unicodeRange: f.unicodeRange, display: f.display,
  }));
  const origen = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; };
  return { elementos: elementos, fuentesDeclaradas: fuentesDeclaradas, origenes: { header: origen(header), hero: origen(hero) } };
})()`

async function medir(url: string, carpeta: string): Promise<void> {
  mkdirSync(carpeta, { recursive: true })
  const navegador = await chromium.launch()
  try {
    for (const vista of VISTAS) {
      const contexto = await navegador.newContext({ viewport: { width: vista.ancho, height: vista.alto } })
      const page = await contexto.newPage()
      const descargas: Promise<{ url: string; bytes: number; sha256: string }>[] = []
      page.on('response', (res) => {
        const u = res.url()
        if (/\.woff2(\?|$)/.test(u)) {
          descargas.push(
            res.body().then((b) => ({ url: u, bytes: b.length, sha256: sha256(b) })).catch(() => ({ url: u, bytes: -1, sha256: 'error' })),
          )
        }
      })
      await preparar(page, url, vista.ancho, vista.alto)

      const datos = (await page.evaluate(PAGINA_MEDIR)) as { elementos: Elemento[]; fuentesDeclaradas: Medicion["fuentesDeclaradas"]; origenes: Medicion["origenes"] }

      const fuentesDescargadas = (await Promise.all(descargas)).sort((a, b) => a.url.localeCompare(b.url))
      const medicion: Medicion = {
        url,
        vista: vista.nombre,
        fuentesDeclaradas: datos.fuentesDeclaradas,
        fuentesDescargadas,
        elementos: datos.elementos,
        origenes: datos.origenes,
      }
      writeFileSync(join(carpeta, `${vista.nombre}.json`), JSON.stringify(medicion, null, 2))

      const header = page.locator('header').first()
      if ((await header.count()) > 0) {
        await header.screenshot({ path: join(carpeta, `${vista.nombre}-header.png`), animations: 'disabled', caret: 'hide' })
      }
      const hero = page.locator('main section, section').first()
      await hero.screenshot({ path: join(carpeta, `${vista.nombre}-hero.png`), animations: 'disabled', caret: 'hide' })
      // Variante sin imágenes ni canvas: aísla el texto de posibles diferencias de carrusel o WebGL.
      await page.addStyleTag({ content: 'img,picture,canvas,video,svg{visibility:hidden!important}' })
      await hero.screenshot({ path: join(carpeta, `${vista.nombre}-hero-sin-imagenes.png`), animations: 'disabled', caret: 'hide' })
      await contexto.close()
      console.log(`medido ${vista.nombre}: ${medicion.elementos.length} elementos de texto, ${fuentesDescargadas.length} woff2`)
    }
  } finally {
    await navegador.close()
  }
}

type Elem = Elemento
function compararJson(carpetaA: string, carpetaB: string): void {
  for (const vista of VISTAS) {
    const a = JSON.parse(readFileSync(join(carpetaA, `${vista.nombre}.json`), 'utf8')) as Medicion
    const b = JSON.parse(readFileSync(join(carpetaB, `${vista.nombre}.json`), 'utf8')) as Medicion
    const diffs: string[] = []
    if (a.elementos.length !== b.elementos.length) diffs.push(`nº de elementos: ${a.elementos.length} vs ${b.elementos.length}`)
    const claves: (keyof Elem)[] = [
      'tag', 'texto', 'fontFamily', 'fontWeight', 'fontSize', 'fontStyle', 'fontStretch', 'letterSpacing',
      'lineHeight', 'textTransform', 'fontFeatureSettings', 'fontVariationSettings', 'fontOpticalSizing',
    ]
    const n = Math.min(a.elementos.length, b.elementos.length)
    for (let i = 0; i < n; i++) {
      const ea = a.elementos[i]
      const eb = b.elementos[i]
      for (const k of claves) {
        if (ea[k] !== eb[k]) diffs.push(`[${i}] ${ea.ambito} "${ea.texto.slice(0, 24)}" ${String(k)}: "${ea[k]}" vs "${eb[k]}"`)
      }
      for (const caja of ['caja', 'cajaTexto'] as const) {
        for (const d of ['x', 'y', 'w', 'h'] as const) {
          if (Math.abs(ea[caja][d] - eb[caja][d]) > 0.5) {
            diffs.push(`[${i}] ${ea.ambito} "${ea.texto.slice(0, 24)}" ${caja}.${d}: ${ea[caja][d].toFixed(2)} vs ${eb[caja][d].toFixed(2)}`)
          }
        }
      }
    }
    const hashesA = new Set(a.fuentesDescargadas.map((f) => f.sha256))
    const hashesB = new Set(b.fuentesDescargadas.map((f) => f.sha256))
    const soloA = [...hashesA].filter((h) => !hashesB.has(h)).length
    const soloB = [...hashesB].filter((h) => !hashesA.has(h)).length
    console.log(`== ${vista.nombre}: ${diffs.length} diferencias de propiedades/cajas`)
    console.log(`   woff2 A=${a.fuentesDescargadas.length} B=${b.fuentesDescargadas.length}; binarios solo en A=${soloA}, solo en B=${soloB}`)
    for (const d of diffs.slice(0, 200)) console.log('   - ' + d)
    if (diffs.length > 200) console.log(`   ... ${diffs.length - 200} más`)
  }
}

// Cuerpo de la comparación de píxeles: se ejecuta en el navegador con los PNG en base64.
const CUERPO_PNG = `
  const cargar = (src) => new Promise((res, rej) => {
    const i = new Image(); i.onload = () => res(i);
    i.onerror = () => rej(new Error('no se pudo cargar la imagen')); i.src = src; });
  const ia = await cargar('data:image/png;base64,' + a);
  const ib = await cargar('data:image/png;base64,' + b);
  if (ia.width !== ib.width || ia.height !== ib.height) {
    return { error: 'tamaños distintos ' + ia.width + 'x' + ia.height + ' vs ' + ib.width + 'x' + ib.height };
  }
  const w = ia.width, h = ia.height;
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(ia, 0, 0); const da = ctx.getImageData(0, 0, w, h).data;
  ctx.clearRect(0, 0, w, h); ctx.drawImage(ib, 0, 0); const db = ctx.getImageData(0, 0, w, h).data;
  let distintos = 0, mayores40 = 0;
  for (let i = 0; i < da.length; i += 4) {
    const d = Math.max(Math.abs(da[i] - db[i]), Math.abs(da[i + 1] - db[i + 1]), Math.abs(da[i + 2] - db[i + 2]));
    if (d > 0) distintos++;
    if (d > 40) mayores40++;
  }
  const total = w * h;
  return { tamano: w + 'x' + h, pctDistintos: distintos / total * 100, pctMayor40: mayores40 / total * 100 };
`


async function compararPng(carpetaA: string, carpetaB: string): Promise<void> {
  const navegador = await chromium.launch()
  try {
    const page = await navegador.newPage()
    await page.setContent('<html><body></body></html>')
    const archivos = readdirSync(carpetaA).filter((f) => f.endsWith('.png')).sort()
    for (const f of archivos) {
      const bufA = readFileSync(join(carpetaA, f)).toString('base64')
      const bufB = readFileSync(join(carpetaB, f)).toString('base64')
      const r = (await page.evaluate(`(async () => { const a = ${JSON.stringify(bufA)}; const b = ${JSON.stringify(bufB)}; ${CUERPO_PNG} })()`)) as
        | { error: string }
        | { tamano: string; pctDistintos: number; pctMayor40: number }
      if ('error' in r) {
        console.log(`${f}: ${r.error}`)
      } else {
        console.log(`${f} [${r.tamano}]: ${r.pctDistintos.toFixed(4)} % píxeles distintos; ${r.pctMayor40.toFixed(4)} % con diferencia > 40`)
      }
    }
  } finally {
    await navegador.close()
  }
}

// Barrido de pesos: ancho de una misma cadena para cada familia y peso (diagnóstico de variación).
async function barridoPesos(url: string, carpeta: string): Promise<void> {
  mkdirSync(carpeta, { recursive: true })
  const navegador = await chromium.launch()
  try {
    const page = await navegador.newPage({ viewport: { width: 1280, height: 900 } })
    await page.goto(url, { waitUntil: 'load', timeout: 120_000 })
    await page.waitForTimeout(1000)
    const resultado = await page.evaluate(`(async () => {
      await document.fonts.ready;
      const familias = ['Fraunces', 'Teachers', 'IBM Plex Mono'];
      const pesos = [300, 400, 500, 600, 700, 800];
      const estilos = ['normal', 'italic'];
      const salida = {};
      for (const fam of familias) for (const est of estilos) for (const w of pesos) {
        await document.fonts.load(est + ' ' + w + ' 24px "' + fam + '"', 'Veta Dorada Carpintería');
        const span = document.createElement('span');
        span.textContent = 'Veta Dorada Carpintería';
        span.style.cssText = 'position:absolute;top:0;left:0;white-space:nowrap;font-size:24px;font-family:"' + fam + '";font-weight:' + w + ';font-style:' + est;
        document.body.appendChild(span);
        salida[fam + ' ' + est + ' ' + w] = Math.round(span.getBoundingClientRect().width * 100) / 100;
        span.remove();
      }
      return salida;
    })()`)
    writeFileSync(join(carpeta, 'pesos.json'), JSON.stringify(resultado, null, 2))
    console.log(JSON.stringify(resultado, null, 1))
  } finally {
    await navegador.close()
  }
}

async function main(): Promise<void> {
  const [modo, a, b] = process.argv.slice(2)
  if (modo === 'pesos' && a && b) return barridoPesos(a, b)
  if (modo === 'medir' && a && b) return medir(a, b)
  if (modo === 'comparar-json' && a && b) return compararJson(a, b)
  if (modo === 'comparar-png' && a && b) return compararPng(a, b)
  console.error('Uso: medicion.ts medir <url> <carpeta> | comparar-json <A> <B> | comparar-png <A> <B>')
  process.exit(2)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
