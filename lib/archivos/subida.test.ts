// Prueba unitaria de las reglas de subida (lib/archivos/subida.ts). Sin base ni R2.
// Correr: npx tsx lib/archivos/subida.test.ts
import assert from 'node:assert/strict'
import {
  LIMITE_BASE64_CARACTERES,
  LIMITE_BYTES_SUBIDA_MCP,
  decodificarBase64Canonico,
  detectarTipoArchivo,
  nombreSeguro,
} from './subida'

let pasadas = 0
function test(nombre: string, fn: () => void): void {
  fn()
  pasadas++
  console.log(`ok - ${nombre}`)
}

const PNG_FIRMA = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

test('detecta cada formato por su cabecera', () => {
  assert.deepEqual(detectarTipoArchivo(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46])), { tipo: 'jpeg', mime: 'image/jpeg', extension: '.jpg' })
  assert.deepEqual(detectarTipoArchivo(Buffer.concat([PNG_FIRMA, Buffer.alloc(8)])), { tipo: 'png', mime: 'image/png', extension: '.png' })
  const webp = Buffer.concat([Buffer.from('RIFF'), Buffer.from([0x10, 0, 0, 0]), Buffer.from('WEBPVP8 ')])
  assert.deepEqual(detectarTipoArchivo(webp), { tipo: 'webp', mime: 'image/webp', extension: '.webp' })
  assert.deepEqual(detectarTipoArchivo(Buffer.from('%PDF-1.7\n')), { tipo: 'pdf', mime: 'application/pdf', extension: '.pdf' })
})

test('rechaza HTML, SVG, ejecutables, WAV, archivos truncados y vacíos', () => {
  const rechazados = [
    Buffer.from('<html><script>alert(1)</script></html>'),
    Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'),
    Buffer.from('MZ\x90\x00\x03\x00'),
    Buffer.from([0xff, 0xd8]),
    Buffer.from('RIFF\x10\x00\x00\x00WAVEfmt '),
    Buffer.from('%PDF'),
    Buffer.from([0x89, 0x50, 0x4e]),
    Buffer.alloc(0),
  ]
  for (const bytes of rechazados) assert.equal(detectarTipoArchivo(bytes), null, `debe rechazar ${bytes.subarray(0, 8).toString('hex')}`)
})

test('base64 canónico: decodifica el contenido exacto', () => {
  const r = decodificarBase64Canonico(Buffer.from('hola').toString('base64'))
  assert.equal(r.ok, true)
  if (r.ok) assert.equal(r.bytes.toString('utf8'), 'hola')
})

test('base64: rechaza vacío, longitud no múltiplo de 4, prefijo data: y caracteres fuera del alfabeto', () => {
  const casos: Array<[string, RegExp]> = [
    ['', /vacío/],
    ['aG9sYQ=', /base64 válido/],
    ['data:image/png;base64,aG9sYQ==', /base64 válido/],
    ['aG9s!YQ=', /base64 válido/],
  ]
  for (const [texto, motivo] of casos) {
    const r = decodificarBase64Canonico(texto)
    assert.equal(r.ok, false, `debe rechazar "${texto}"`)
    if (!r.ok) assert.match(r.motivo, motivo)
  }
})

test('base64: rechaza la codificación no canónica (bits sobrantes) y nunca repite el contenido en el mensaje', () => {
  // "QR==" decodifica a la misma letra que "QQ==": dos textos distintos para un solo archivo.
  const r = decodificarBase64Canonico('QR==')
  assert.equal(r.ok, false)
  if (!r.ok) {
    assert.match(r.motivo, /canónica/)
    assert.ok(!r.motivo.includes('QR=='), 'el mensaje no debe repetir el contenido recibido')
  }
})

test('base64: el límite es exacto (3 MiB se aceptan, un carácter más se rechaza)', () => {
  const justo = decodificarBase64Canonico('A'.repeat(LIMITE_BASE64_CARACTERES))
  assert.equal(justo.ok, true)
  if (justo.ok) assert.equal(justo.bytes.length, LIMITE_BYTES_SUBIDA_MCP)
  const pasado = decodificarBase64Canonico('A'.repeat(LIMITE_BASE64_CARACTERES + 4))
  assert.equal(pasado.ok, false)
  if (!pasado.ok) assert.match(pasado.motivo, /supera el límite de 3 MB/)
})

test('nombre seguro: quita carpetas, acentos y caracteres raros, y usa la extensión del contenido', () => {
  assert.equal(nombreSeguro('../../etc/passwd', '.pdf'), 'passwd.pdf')
  assert.equal(nombreSeguro('C:\\Users\\x\\Sala final (2).png', '.png'), 'Sala_final_2.png')
  assert.equal(nombreSeguro('Ñandú.jpg', '.jpg'), 'Nandu.jpg')
  assert.equal(nombreSeguro('plano.jpg', '.pdf'), 'plano.pdf', 'la extensión la pone el contenido, no el nombre')
})

test('nombre seguro: nombres vacíos o solo símbolos caen en "archivo", y el largo se acota a 80', () => {
  assert.equal(nombreSeguro('', '.pdf'), 'archivo.pdf')
  assert.equal(nombreSeguro('....', '.jpg'), 'archivo.jpg')
  const largo = nombreSeguro(`${'x'.repeat(200)}.png`, '.png')
  assert.equal(largo, `${'x'.repeat(80)}.png`)
})

console.log(`\n${pasadas} pruebas pasaron`)
