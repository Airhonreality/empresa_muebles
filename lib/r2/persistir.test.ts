// Prueba del adaptador de producción de R2 (lib/r2/persistir.ts) SIN red: se intercepta el envío de S3Client y se
// comprueba lo que llegaría al bucket (clave, tipo de contenido, caché y URL pública). Nada se sube de verdad.
// Correr: npx tsx lib/r2/persistir.test.ts
import assert from 'node:assert/strict'
import sharp from 'sharp'
import { S3Client, type PutObjectCommandInput } from '@aws-sdk/client-s3'
import { persistBufferToR2 } from './persistir'
import { PREFIJO_COTIZADOR_ARTEFACTO_ARCHIVOS, PREFIJO_PORTAFOLIO_RENDERS } from './prefijos'

process.env.CF_R2_ACCOUNT_ID = 'cuenta-de-prueba'
process.env.CF_R2_ACCESS_KEY_ID = 'clave-de-prueba'
process.env.CF_R2_SECRET_ACCESS_KEY = 'secreto-de-prueba'
process.env.CF_R2_BUCKET_NAME = 'bucket-de-prueba'
process.env.CF_R2_PUBLIC_DOMAIN = 'https://imagenes.prueba.test/'

const enviados: PutObjectCommandInput[] = []
;(S3Client.prototype as unknown as { send: (comando: { input: PutObjectCommandInput }) => Promise<unknown> }).send = async (comando) => {
  enviados.push(comando.input)
  return {}
}

let pasadas = 0
async function test(nombre: string, fn: () => Promise<void>): Promise<void> {
  await fn()
  pasadas++
  console.log(`ok - ${nombre}`)
}

async function main(): Promise<void> {
  await test('un PDF se guarda tal cual, con su tipo real, en la carpeta indicada y con caché inmutable', async () => {
    const pdf = Buffer.from('%PDF-1.7\nprueba\n')
    const url = await persistBufferToR2({ rawBuffer: pdf, mime: 'application/pdf', prefix: PREFIJO_COTIZADOR_ARTEFACTO_ARCHIVOS, fileName: 'Ficha.pdf' })
    assert.equal(enviados.length, 1)
    const envio = enviados[0]
    assert.equal(envio.Bucket, 'bucket-de-prueba')
    assert.match(String(envio.Key), new RegExp(`^${PREFIJO_COTIZADOR_ARTEFACTO_ARCHIVOS.replace(/[/]/g, '\\/')}\\/\\d+-Ficha\\.pdf$`))
    assert.equal(envio.ContentType, 'application/pdf')
    assert.equal(envio.CacheControl, 'public, max-age=31536000, immutable')
    assert.ok(Buffer.from(envio.Body as Uint8Array).equals(pdf), 'el PDF no se transforma')
    assert.equal(url, `https://imagenes.prueba.test/${envio.Key}`, 'la URL es el dominio público (sin barra doble) más la clave')
  })

  await test('una imagen PNG se optimiza a WebP y la clave termina en .webp', async () => {
    const png = await sharp({ create: { width: 4, height: 4, channels: 3, background: '#ffffff' } }).png().toBuffer()
    const url = await persistBufferToR2({ rawBuffer: png, mime: 'image/png', prefix: PREFIJO_PORTAFOLIO_RENDERS, fileName: 'Render.png' })
    const envio = enviados[1]
    assert.match(String(envio.Key), new RegExp(`^${PREFIJO_PORTAFOLIO_RENDERS}\\/\\d+-Render\\.webp$`))
    assert.equal(envio.ContentType, 'image/webp')
    assert.equal(url, `https://imagenes.prueba.test/${envio.Key}`)
  })

  console.log(`\n${pasadas} pruebas pasaron`)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
