// Prueba unitaria de las reglas de subida (lib/archivos/subida.ts). Sin base ni R2.
// Correr: npx tsx lib/archivos/subida.test.ts
import assert from 'node:assert/strict'
import {
  LIMITE_BASE64_CARACTERES,
  LIMITE_BYTES_SUBIDA_MCP,
  decodificarBase64Canonico,
  extensionDeclarada,
  identificarArchivo,
  listarFormatos,
  nombreSeguro,
} from './subida'

let pasadas = 0
function test(nombre: string, fn: () => void): void {
  fn()
  pasadas++
  console.log(`ok - ${nombre}`)
}

const PNG_FIRMA = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
const OLE2_FIRMA = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])
const ZIP_FIRMA = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0, 0, 0, 0])
const DXF = Buffer.from('  0\r\nSECTION\r\n  2\r\nHEADER\r\n  9\r\n$ACADVER\r\n  1\r\nAC1015\r\n')

/** El formato reconocido, o null si el contenido se rechaza. */
function formatoDe(bytes: Buffer, nombre: string) {
  const r = identificarArchivo(bytes, nombre)
  return r.ok ? r.formato : null
}

function motivoDe(bytes: Buffer, nombre: string): string {
  const r = identificarArchivo(bytes, nombre)
  assert.equal(r.ok, false, `debe rechazar "${nombre}"`)
  return r.ok ? '' : r.motivo
}

test('detecta imágenes y PDF por su cabecera', () => {
  assert.deepEqual(formatoDe(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46]), 'foto.jpg'), { tipo: 'jpeg', mime: 'image/jpeg', extension: '.jpg' })
  assert.deepEqual(formatoDe(Buffer.concat([PNG_FIRMA, Buffer.alloc(8)]), 'x.png'), { tipo: 'png', mime: 'image/png', extension: '.png' })
  const webp = Buffer.concat([Buffer.from('RIFF'), Buffer.from([0x10, 0, 0, 0]), Buffer.from('WEBPVP8 ')])
  assert.deepEqual(formatoDe(webp, 'x.webp'), { tipo: 'webp', mime: 'image/webp', extension: '.webp' })
  assert.deepEqual(formatoDe(Buffer.from('%PDF-1.7\n'), 'x.pdf'), { tipo: 'pdf', mime: 'application/pdf', extension: '.pdf' })
})

test('detecta planos: DWG por "AC10" + versión, DXF por su sección de cabecera', () => {
  const dwg = Buffer.concat([Buffer.from('AC1015'), Buffer.alloc(8)])
  assert.deepEqual(formatoDe(dwg, 'plano.dwg'), { tipo: 'dwg', mime: 'application/octet-stream', extension: '.dwg' })
  assert.deepEqual(formatoDe(DXF, 'plano.dxf'), { tipo: 'dxf', mime: 'application/octet-stream', extension: '.dxf' })
  assert.equal(formatoDe(Buffer.from('999\nGenerado por CAD\n0\nSECTION\n2\nHEADER\n'), 'x.dxf')?.tipo, 'dxf', 'DXF con comentario 999 al principio')
})

test('detecta documentos de oficina: OLE2 sirve a .doc y .xls; ZIP a .zip, .docx y .xlsx (el nombre elige)', () => {
  const ole = Buffer.concat([OLE2_FIRMA, Buffer.alloc(8)])
  assert.deepEqual(formatoDe(ole, 'ficha.doc'), { tipo: 'doc', mime: 'application/msword', extension: '.doc' })
  assert.deepEqual(formatoDe(ole, 'hoja.xls'), { tipo: 'xls', mime: 'application/vnd.ms-excel', extension: '.xls' })
  assert.equal(formatoDe(ZIP_FIRMA, 'ficha.docx')?.tipo, 'docx')
  assert.equal(formatoDe(ZIP_FIRMA, 'lista.xlsx')?.tipo, 'xlsx')
  assert.equal(formatoDe(ZIP_FIRMA, 'paquete.zip')?.tipo, 'zip')
  assert.equal(formatoDe(Buffer.from([0x50, 0x4b, 0x05, 0x06, 0, 0, 0, 0]), 'vacio.zip')?.tipo, 'zip', 'ZIP vacío')
})

test('ZIP, DOC y XLS: el nombre declarado debe coincidir con el contenido', () => {
  assert.match(motivoDe(ZIP_FIRMA, 'ficha.pdf'), /debe terminar en \.docx, \.xlsx, \.zip \(ahora termina en \.pdf\)/)
  assert.match(motivoDe(ZIP_FIRMA, 'ficha'), /no tiene extensión/)
  assert.match(motivoDe(Buffer.concat([OLE2_FIRMA, Buffer.alloc(8)]), 'plano.zip'), /debe terminar en \.doc, \.xls/)
})

test('el contenido decide: un PDF llamado .docx sigue siendo PDF; un DWG sin extensión sigue siendo DWG', () => {
  assert.equal(formatoDe(Buffer.from('%PDF-1.7\n'), 'x.docx')?.tipo, 'pdf')
  assert.equal(formatoDe(Buffer.concat([Buffer.from('AC1015'), Buffer.alloc(4)]), 'plano')?.tipo, 'dwg')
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
    Buffer.from('AC10'),
    Buffer.alloc(0),
  ]
  for (const bytes of rechazados) assert.equal(identificarArchivo(bytes, 'x.pdf').ok, false, `debe rechazar ${bytes.subarray(0, 8).toString('hex')}`)
})

test('DXF: un texto sin la estructura de sección o con bytes nulos no es DXF', () => {
  assert.equal(formatoDe(Buffer.from('hola\n0\nSECTION\n2\nHEADER\n'), 'x.dxf'), null, 'el texto no empieza por la sección')
  assert.equal(formatoDe(Buffer.from('0\nSECTION\n  2\nHEADER\n\u0000\u0000'), 'x.dxf'), null, 'un byte nulo en la cabecera descarta el texto')
  assert.equal(formatoDe(Buffer.from('<html>0\nSECTION\n2\n'), 'x.dxf'), null, 'HTML con texto parecido no es DXF')
})

test('extensión declarada: minúsculas, y vacía si no hay', () => {
  assert.equal(extensionDeclarada('Plano.DWG'), '.dwg')
  assert.equal(extensionDeclarada('x.tar.gz'), '.gz')
  assert.equal(extensionDeclarada('ficha'), '')
  assert.equal(extensionDeclarada(''), '')
})

test('listarFormatos: lista legible para los mensajes', () => {
  assert.equal(listarFormatos(['jpeg', 'png', 'webp', 'pdf']), 'JPEG, PNG, WebP o PDF')
  assert.equal(listarFormatos(['pdf']), 'PDF')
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
