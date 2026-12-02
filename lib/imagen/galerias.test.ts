// Pruebas de las galerías públicas (WS-D). Correr con: npx tsx lib/imagen/galerias.test.ts
// Regla central: la entrada vieja (lista de URLs) y la nueva (objetos con alt) producen la MISMA
// lista de URLs y la MISMA salida de JSON-LD que antes del cambio.
import assert from 'node:assert/strict'
import { urlsDe } from './persistencia'
import { conservarAtributos, fotosPublicasPortafolio, galeriaAGuardar, imagenesJsonLdPortafolio } from './galerias'

let casos = 0
const caso = (nombre: string, fn: () => void) => { fn(); casos++; console.log(`✓ ${nombre}`) }

const R2 = 'https://pub-ce098e41ccfb4f699b43c40e3e668d44.r2.dev'
const VIEJA = [`${R2}/a.webp`, `${R2}/b.webp`, `${R2}/c.webp`]
const NUEVA = [
  { url: `${R2}/a.webp`, alt: 'Cocina vista frontal' },
  { url: `${R2}/b.webp` },
  { url: `${R2}/c.webp`, alt: 'Detalle del tirador' },
]

caso('galería vieja y nueva: mismas URLs para cualquier lector', () => {
  assert.deepEqual(urlsDe(VIEJA), urlsDe(NUEVA))
  assert.deepEqual(urlsDe(VIEJA), VIEJA)
})

caso('galeriaAGuardar acepta strings y objetos, conserva alt y no repite URLs', () => {
  assert.deepEqual(galeriaAGuardar(VIEJA), VIEJA.map((url) => ({ url })))
  assert.deepEqual(galeriaAGuardar(NUEVA), NUEVA)
  assert.deepEqual(galeriaAGuardar([VIEJA[0], VIEJA[0], '   ']), [{ url: VIEJA[0] }])
})

caso('galeriaAGuardar descarta URLs que no son de R2 o son efímeras (blob, preview de Vercel)', () => {
  const res = galeriaAGuardar(['blob:https://x/1', `${R2}/ok.webp`, 'https://foo.vercel.app/p.webp', 'ftp://x'])
  assert.deepEqual(res, [{ url: `${R2}/ok.webp` }])
})

caso('conservarAtributos reconecta alt a las URLs que siguen y deja strings para las nuevas', () => {
  const editadas = [`${R2}/c.webp`, `${R2}/nueva.webp`]
  assert.deepEqual(conservarAtributos(editadas, NUEVA), [
    { url: `${R2}/c.webp`, alt: 'Detalle del tirador' },
    `${R2}/nueva.webp`,
  ])
  assert.deepEqual(conservarAtributos(editadas, undefined), editadas)
})

caso('detalle de portafolio: misma lista de URLs con entrada vieja y nueva, y alt guardado gana', () => {
  const portada = `${R2}/a.webp`
  const viejas = fotosPublicasPortafolio(portada, VIEJA)
  const nuevas = fotosPublicasPortafolio(portada, NUEVA)
  assert.deepEqual(viejas.map((f) => f.url), nuevas.map((f) => f.url))
  // Sin alt guardado la foto no trae alt: el detalle pone su alt por defecto.
  assert.deepEqual(viejas, VIEJA.map((url) => ({ url })))
  assert.deepEqual(nuevas, [
    { url: `${R2}/a.webp`, alt: 'Cocina vista frontal' },
    { url: `${R2}/b.webp` },
    { url: `${R2}/c.webp`, alt: 'Detalle del tirador' },
  ])
})

caso('detalle de portafolio: la portada se deduplica contra la galería (igual que antes)', () => {
  const res = fotosPublicasPortafolio(VIEJA[1], VIEJA)
  assert.deepEqual(res.map((f) => f.url), [VIEJA[1], VIEJA[0], VIEJA[2]])
})

caso('JSON-LD del portafolio: salida idéntica con entrada vieja y nueva (incluye repetidos, como hoy)', () => {
  const portada = VIEJA[0]
  // Lo que la página calculaba antes del cambio: [portada, ...urlsDe(galeria)].filter(Boolean)
  const antes = [portada, ...VIEJA].filter(Boolean)
  assert.deepEqual(imagenesJsonLdPortafolio(portada, VIEJA), antes)
  assert.deepEqual(imagenesJsonLdPortafolio(portada, NUEVA), antes)
  assert.deepEqual(imagenesJsonLdPortafolio(null, NUEVA), VIEJA)
  assert.deepEqual(imagenesJsonLdPortafolio(null, []), [])
})

caso('catálogo público: galería vieja y nueva dan la misma lista para la propuesta', () => {
  assert.deepEqual(urlsDe(NUEVA), urlsDe(VIEJA))
  assert.deepEqual(urlsDe(null), [])
})

console.log(`\n${casos} casos OK`)
