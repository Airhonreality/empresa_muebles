// Test de las fotos que llegan por MCP (lib/validacion/imagen-mcp.ts) contra el slot real de espacio.
// Patrón node:assert manual del repo. No importa la base de datos.
// Ejecutar: npx tsx lib/validacion/imagen-mcp.test.ts
import assert from 'node:assert/strict'
import { R2_PUBLIC_DOMAIN } from '../r2/sanitize'
import {
  PREFIJO_COTIZADOR_ARTEFACTO_ARCHIVOS,
  PREFIJO_COTIZADOR_ARTEFACTO_FOTOS,
  PREFIJO_COTIZADOR_ESPACIO_FOTOS,
  PREFIJO_GARANTIA_FOTO,
} from '../r2/prefijos'
import { SLOT_ESPACIO_FOTOS } from '../imagen/slots/cotizador'
import { SLOT_ARTEFACTO_FOTOS, SLOT_GARANTIA_FOTOS } from '../imagen/slots/internos'
import { esquemaArchivosCampoMcp, esquemaFotoMcp, esquemaFotoUnicaMcp, esquemaFotosCampoMcp, esquemaFotosCampoMcpSinRepetir, motivoValorCampo, MAX_FOTOS_MCP } from './imagen-mcp'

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

    // ── Archivos (fichas técnicas, planos) ──
    const ARTEFACTO_ARCHIVOS = PREFIJO_COTIZADOR_ARTEFACTO_ARCHIVOS
    const ARTEFACTO_FOTOS = PREFIJO_COTIZADOR_ARTEFACTO_FOTOS
    const archivos = esquemaArchivosCampoMcp(ARTEFACTO_ARCHIVOS)
    const ARCHIVO_OK = `${BUCKET}/${ARTEFACTO_ARCHIVOS}/1734-ficha.pdf`

    ok('archivo válido de la carpeta de archivos del artefacto', () => {
      assert.deepEqual(archivos.parse([ARCHIVO_OK]), [ARCHIVO_OK])
    })

    ok('lista de archivos puede omitirse (no cambia el campo)', () => {
      assert.equal(archivos.safeParse(undefined).success, true)
    })

    ok('foto de la carpeta de fotos no entra en la lista de archivos', () => {
      assert.equal(archivos.safeParse([`${BUCKET}/${ARTEFACTO_FOTOS}/1734-foto.webp`]).success, false)
    })

    ok('archivo de una subcarpeta NO entra en la lista de fotos (cotizador/artefactos/archivos dentro de fotos)', () => {
      // Antes de la regla de hijo directo esta URL pasaba como foto: la carpeta de fotos es prefijo de la de archivos.
      const r = esquemaFotosCampoMcp(SLOT_ARTEFACTO_FOTOS, ARTEFACTO_FOTOS).safeParse([{ url: ARCHIVO_OK }])
      assert.equal(r.success, false)
      assert.deepEqual(r.error?.issues[0]?.path, [0, 'url'])
    })

    ok('archivo externo se rechaza aunque esté en la carpeta', () => {
      assert.equal(archivos.safeParse(['https://evil.example/cotizador/artefactos/archivos/x.pdf']).success, false)
    })

    ok('archivos repetidos se rechazan', () => {
      const r = archivos.safeParse([ARCHIVO_OK, ARCHIVO_OK])
      assert.equal(r.success, false)
      assert.match(r.error?.issues[0]?.message ?? '', /repetidos/)
    })

    ok(`la lista de archivos admite hasta ${MAX_FOTOS_MCP} y rechaza una más`, () => {
      const lista = Array.from({ length: MAX_FOTOS_MCP }, (_, i) => `${BUCKET}/${ARTEFACTO_ARCHIVOS}/${i}.pdf`)
      assert.equal(archivos.safeParse(lista).success, true)
      assert.equal(archivos.safeParse([...lista, `${BUCKET}/${ARTEFACTO_ARCHIVOS}/extra.pdf`]).success, false)
    })

    ok('con CF_R2_PUBLIC_DOMAIN: se acepta el origen configurado y el r2.dev histórico (nuestro bucket); un host ajeno, no', () => {
      // Un reemplazo de lista debe poder reenviar lo que la lectura devolvió: el histórico sigue entrando.
      const alterno = 'https://fotos-alternas.test.example'
      process.env.CF_R2_PUBLIC_DOMAIN = alterno
      try {
        assert.equal(archivos.safeParse([`${alterno}/${ARTEFACTO_ARCHIVOS}/1734-ficha.pdf`]).success, true, 'origen configurado')
        assert.equal(archivos.safeParse([ARCHIVO_OK]).success, true, 'histórico r2.dev (nuestro bucket)')
        assert.equal(archivos.safeParse([`https://otro.example/${ARTEFACTO_ARCHIVOS}/1734-ficha.pdf`]).success, false, 'host ajeno')
      } finally {
        delete process.env.CF_R2_PUBLIC_DOMAIN
      }
    })

    // ── Slot de fotos de artefacto: solo alt y pie, sin valores declarados ──
    const fotoArtefacto = esquemaFotoMcp(SLOT_ARTEFACTO_FOTOS, ARTEFACTO_FOTOS)
    ok('foto de artefacto con alt y pie se acepta', () => {
      assert.equal(fotoArtefacto.safeParse({ url: `${BUCKET}/${ARTEFACTO_FOTOS}/1734-foto.webp`, alt: 'Horno', pie: 'Frente' }).success, true)
    })

    ok('foto de artefacto no tiene valores declarados: cualquier valor se rechaza', () => {
      const r = fotoArtefacto.safeParse({ url: `${BUCKET}/${ARTEFACTO_FOTOS}/1734-foto.webp`, valores: { descripcion: 'x' } })
      assert.equal(r.success, false)
      assert.deepEqual(r.error?.issues[0]?.path, ['valores', 'descripcion'])
    })
    ok('el tope del slot manda cuando es menor que 30: el slot de fotos de garantía acepta 5 y rechaza la sexta', () => {
      const lista = esquemaFotosCampoMcp(SLOT_GARANTIA_FOTOS, PREFIJO_GARANTIA_FOTO)
      const foto = (i: number) => ({ url: `${BUCKET}/${PREFIJO_GARANTIA_FOTO}${i}-foto.webp` })
      assert.equal(lista.safeParse(Array.from({ length: 5 }, (_, i) => foto(i))).success, true)
      const seis = lista.safeParse(Array.from({ length: 6 }, (_, i) => foto(i)))
      assert.equal(seis.success, false)
      assert.match(seis.error?.issues[0]?.message ?? '', /Máximo 5 fotos por campo/)
    })

    ok('una misma foto no puede repetirse en la lista; dos fotos distintas sí', () => {
      const lista = esquemaFotosCampoMcpSinRepetir(SLOT_GARANTIA_FOTOS, PREFIJO_GARANTIA_FOTO)
      const a = { url: `${BUCKET}/${PREFIJO_GARANTIA_FOTO}1-a.webp` }
      const b = { url: `${BUCKET}/${PREFIJO_GARANTIA_FOTO}2-b.webp` }
      assert.equal(lista.safeParse([a, b]).success, true)
      const repetida = lista.safeParse([a, a])
      assert.equal(repetida.success, false)
      assert.match(repetida.error?.issues[0]?.message ?? '', /no puede repetirse en la lista/)
    })

    ok('una foto única solo acepta una url directa en su carpeta del bucket', () => {
      const unica = esquemaFotoUnicaMcp(PREFIJO_GARANTIA_FOTO, 'MOTIVO-PRUEBA')
      assert.equal(unica.safeParse(`${BUCKET}/${PREFIJO_GARANTIA_FOTO}1-a.webp`).success, true)
      const otraCarpeta = unica.safeParse(`${BUCKET}/${PREFIJO_COTIZADOR_ESPACIO_FOTOS}/1-a.webp`)
      assert.equal(otraCarpeta.success, false)
      assert.match(otraCarpeta.error?.issues[0]?.message ?? '', /MOTIVO-PRUEBA/)
    })

    ok('una foto única rechaza subcarpetas y hosts ajenos con el motivo de su destino', () => {
      const unica = esquemaFotoUnicaMcp(PREFIJO_GARANTIA_FOTO, 'MOTIVO-PRUEBA')
      const subcarpeta = unica.safeParse(`${BUCKET}/${PREFIJO_GARANTIA_FOTO}anidada/1-a.webp`)
      assert.equal(subcarpeta.success, false)
      assert.match(subcarpeta.error?.issues[0]?.message ?? '', /MOTIVO-PRUEBA/)
      const hostAjeno = unica.safeParse(`https://otro.example/${PREFIJO_GARANTIA_FOTO}1-a.webp`)
      assert.equal(hostAjeno.success, false)
      assert.match(hostAjeno.error?.issues[0]?.message ?? '', /MOTIVO-PRUEBA/)
    })

    ok('una foto única rechaza lo que no es una url y las urls de más de 500 caracteres', () => {
      const unica = esquemaFotoUnicaMcp(PREFIJO_GARANTIA_FOTO, 'MOTIVO-PRUEBA')
      assert.equal(unica.safeParse('no-es-una-url').success, false)
      const larga = `${BUCKET}/${PREFIJO_GARANTIA_FOTO}${'x'.repeat(500)}.webp`
      assert.equal(unica.safeParse(larga).success, false)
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
