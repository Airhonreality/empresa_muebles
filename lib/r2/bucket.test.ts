// Test del origen único del bucket y de las comprobaciones de URL (lib/r2/bucket.ts).
// Patrón node:assert manual del repo. No importa la base de datos: solo funciones puras.
// Ejecutar: npx tsx lib/r2/bucket.test.ts
import assert from 'node:assert/strict'
import { R2_PUBLIC_DOMAIN } from './sanitize'
import { esUrlDeCarpetaDelBucket, esUrlDelBucket, origenPublicoR2 } from './bucket'

const ORIGEN = 'https://bucket.test.example'
const CARPETA = 'cotizador/espacio'

async function main() {
  // origenPublicoR2: misma regla que usaba la subida del ERP.
  assert.equal(origenPublicoR2({}), R2_PUBLIC_DOMAIN, 'sin variable: dominio público por defecto')
  assert.equal(origenPublicoR2({ CF_R2_PUBLIC_DOMAIN: 'https://fotos.ejemplo.test/' }), 'https://fotos.ejemplo.test', 'quita la barra final')
  assert.equal(
    origenPublicoR2({ CF_R2_PUBLIC_DOMAIN: 'https://cuenta.r2.cloudflarestorage.com' }),
    R2_PUBLIC_DOMAIN,
    'nunca el endpoint privado',
  )
  console.log('  origenPublicoR2: 3 casos ok')

  // esUrlDelBucket: https, sin credenciales, host exacto.
  assert.equal(esUrlDelBucket('https://bucket.test.example/x/y.webp', ORIGEN), true)
  assert.equal(esUrlDelBucket('http://bucket.test.example/x/y.webp', ORIGEN), false, 'http no')
  assert.equal(esUrlDelBucket('https://otro.example/x/y.webp', ORIGEN), false, 'otro host')
  assert.equal(esUrlDelBucket('https://bucket.test.example.evil.example/x.webp', ORIGEN), false, 'host parecido')
  assert.equal(esUrlDelBucket('https://usuario:clave@bucket.test.example/x.webp', ORIGEN), false, 'con credenciales')
  assert.equal(esUrlDelBucket('https://bucket.test.example:8443/x.webp', ORIGEN), false, 'otro puerto')
  assert.equal(esUrlDelBucket('no es una url', ORIGEN), false, 'texto que no parsea')
  console.log('  esUrlDelBucket: 7 casos ok')

  // esUrlDeCarpetaDelBucket: dentro de la carpeta, sin escapes.
  const ok = (u: string) => esUrlDeCarpetaDelBucket(u, CARPETA, ORIGEN)
  assert.equal(ok('https://bucket.test.example/cotizador/espacio/1734-foto.webp'), true, 'archivo de la carpeta')
  assert.equal(ok('https://bucket.test.example/cotizador/espacio/foto%20uno.webp'), true, 'nombre con espacio codificado')
  assert.equal(ok('https://bucket.test.example/cotizador/espacio-otro/x.webp'), false, 'carpeta hermana con guion')
  assert.equal(ok('https://bucket.test.example/finanzas/comprobantes/x.pdf'), false, 'otra carpeta del bucket')
  assert.equal(ok('https://bucket.test.example/cotizador/espacio/../../finanzas/comprobantes/x.pdf'), false, 'recorrido con ..')
  assert.equal(ok('https://bucket.test.example/cotizador/espacio/%2e%2e/%2e%2e/finanzas/x.pdf'), false, 'recorrido con %2e%2e')
  assert.equal(ok('https://bucket.test.example/cotizador/espacio%2F..%2Ffinanzas%2Fx.pdf'), false, 'barra codificada')
  assert.equal(ok('https://bucket.test.example/cotizador/espacio/'), false, 'solo la carpeta')
  assert.equal(ok('https://bucket.test.example/cotizador/espacio/x.webp?v=1'), false, 'con consulta')
  assert.equal(ok('https://bucket.test.example/cotizador/espacio/x.webp#a'), false, 'con fragmento')
  assert.equal(ok('https://bucket.test.example/cotizador/espacio/a%00b.webp'), false, 'byte nulo codificado')
  assert.equal(ok('http://bucket.test.example/cotizador/espacio/x.webp'), false, 'http no')
  assert.equal(esUrlDeCarpetaDelBucket('https://bucket.test.example/x.webp', '/', ORIGEN), false, 'carpeta vacía')
  console.log('  esUrlDeCarpetaDelBucket: 12 casos ok')
  console.log('bucket: 22 pruebas pasaron')
}

main().catch((err) => {
  console.error('FALLO bucket.test:', err)
  process.exit(1)
})
