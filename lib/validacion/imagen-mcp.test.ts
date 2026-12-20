// Test de las fotos que llegan por MCP (lib/validacion/imagen-mcp.ts) contra el slot real de espacio.
// Patrón node:assert manual del repo. No importa la base de datos.
// Ejecutar: npx tsx lib/validacion/imagen-mcp.test.ts
import assert from 'node:assert/strict'
import { R2_PUBLIC_DOMAIN } from '../r2/sanitize'
import { PREFIJO_COTIZADOR_ESPACIO_FOTOS } from '../r2/prefijos'
import { SLOT_ESPACIO_FOTOS } from '../imagen/slots/cotizador'
import { esquemaFotoMcp, esquemaFotosCampoMcp, motivoValorCampo, MAX_FOTOS_MCP } from './imagen-mcp'

const BUCKET = R2_PUBLIC_DOMAIN
const FOTO_OK = `${BUCKET}/${PREFIJO_COTIZADOR_ESPACIO_FOTOS}/1734-foto.webp`
let total = 0

function ok(nombre: string, fn: () => void) {
  fn()
  total += 1
  console.log(`  ok: ${nombre}`)
}

async function main() {
  const antes = process.env.CF_R2_PUBLIC_DOMAIN
  // Origen fijo para la prueba: el dominio público por defecto, sin variable de entorno.
  delete process.env.CF_R2_PUBLIC_DOMAIN
  try {
    const foto = esquemaFotoMcp(SLOT_ESPACIO_FOTOS, PREFIJO_COTIZADOR_ESPACIO_FOTOS)

    ok('foto válida con alt, pie y valores declarados', () => {
      const entrada = { url: FOTO_OK, alt: 'Cocina', pie: 'Vista general', valores: { descripcion: 'Texto público' } }
      assert.deepEqual(foto.parse(entrada), entrada)
    })

    ok('foto mínima: solo url', () => {
      assert.deepEqual(foto.parse({ url: FOTO_OK }), { url: FOTO_OK })
    })

    ok('url de otra carpeta del bucket se rechaza en el campo url', () => {
      const r = foto.safeParse({ url: `${BUCKET}/finanzas/comprobantes/x.pdf` })
      assert.equal(r.success, false)
      assert.deepEqual(r.error?.issues[0]?.path, ['url'])
    })

    ok('url externa se rechaza aunque sea https', () => {
      const r = foto.safeParse({ url: 'https://evil.example/cotizador/espacio/x.webp' })
      assert.equal(r.success, false)
    })

    ok('valor no declarado se rechaza', () => {
      const r = foto.safeParse({ url: FOTO_OK, valores: { foto: 'x' } })
      assert.equal(r.success, false)
      assert.deepEqual(r.error?.issues[0]?.path, ['valores', 'foto'])
    })

    ok('clave heredada de Object ("constructor") se rechaza sin romper la validación', () => {
      const r = foto.safeParse({ url: FOTO_OK, valores: { constructor: 'x' } })
      assert.equal(r.success, false)
      assert.deepEqual(r.error?.issues[0]?.path, ['valores', 'constructor'])
    })

    ok('descripción de más de 600 caracteres se rechaza', () => {
      const r = foto.safeParse({ url: FOTO_OK, valores: { descripcion: 'a'.repeat(601) } })
      assert.equal(r.success, false)
    })

    ok('descripción de exactamente 600 caracteres se acepta', () => {
      assert.equal(foto.safeParse({ url: FOTO_OK, valores: { descripcion: 'a'.repeat(600) } }).success, true)
    })

    ok('valor booleano en un campo de texto se rechaza', () => {
      assert.equal(foto.safeParse({ url: FOTO_OK, valores: { descripcion: true } }).success, false)
    })

    ok('alt de más de 200 caracteres se rechaza', () => {
      assert.equal(foto.safeParse({ url: FOTO_OK, alt: 'a'.repeat(201) }).success, false)
    })

    ok('campo fuera del esquema (strict) se rechaza', () => {
      assert.equal(foto.safeParse({ url: FOTO_OK, extra: 1 }).success, false)
    })

    const lista = esquemaFotosCampoMcp(SLOT_ESPACIO_FOTOS, PREFIJO_COTIZADOR_ESPACIO_FOTOS)
    ok('la lista puede omitirse (no cambia el campo)', () => {
      assert.equal(lista.safeParse(undefined).success, true)
    })

    ok(`la lista admite hasta ${MAX_FOTOS_MCP} fotos y rechaza una más`, () => {
      const fotos = Array.from({ length: MAX_FOTOS_MCP }, (_, i) => ({ url: `${BUCKET}/${PREFIJO_COTIZADOR_ESPACIO_FOTOS}/${i}.webp` }))
      assert.equal(lista.safeParse(fotos).success, true)
      assert.equal(lista.safeParse([...fotos, { url: FOTO_OK }]).success, false)
    })

    ok('motivoValorCampo: booleano acepta solo true/false', () => {
      assert.equal(motivoValorCampo({ tipo: 'booleano', etiqueta: 'Público' }, true), null)
      assert.notEqual(motivoValorCampo({ tipo: 'booleano', etiqueta: 'Público' }, 'si'), null)
    })

    ok('motivoValorCampo: selección acepta solo sus opciones', () => {
      const sel = { tipo: 'seleccion', etiqueta: 'Nivel', opciones: ['alto', 'bajo'] } as const
      assert.equal(motivoValorCampo(sel, 'alto'), null)
      assert.match(motivoValorCampo(sel, 'medio') ?? '', /debe ser una de: alto, bajo/)
    })
  } finally {
    if (antes === undefined) delete process.env.CF_R2_PUBLIC_DOMAIN
    else process.env.CF_R2_PUBLIC_DOMAIN = antes
  }
  console.log(`imagen-mcp: ${total} pruebas pasaron`)
}

main().catch((err) => {
  console.error('FALLO imagen-mcp.test:', err)
  process.exit(1)
})
