// Prueba unitaria de la decisión de la subida del ERP (lib/archivos/subida-erp.ts). Sin cookies, base ni R2.
// Correr: npx tsx lib/archivos/subida-erp.test.ts
import assert from 'node:assert/strict'
import type { SesionEmpleado } from '../auth/session'
import { PREFIJO_CATALOGO_FICHA_TECNICA, PREFIJO_COTIZADOR_ARTEFACTO_ARCHIVOS, PREFIJO_COTIZADOR_ESPACIO_FOTOS, PREFIJO_FINANZAS_COMPROBANTES } from '../r2/prefijos'
import { DESTINOS_ARCHIVO } from './destinos'
import { LIMITE_BYTES_SUBIDA_ERP, decidirSubidaErp } from './subida-erp'

let pasadas = 0
function test(nombre: string, fn: () => void): void {
  fn()
  pasadas++
  console.log(`ok - ${nombre}`)
}

// Sesiones con los roles de la prueba del MCP: admin tiene todos los permisos; comercial tiene proyectos, pero no catálogo.
const admin = { rol: 'admin' } as Pick<SesionEmpleado, 'rol'>
const comercial = { rol: 'comercial' } as Pick<SesionEmpleado, 'rol'>

const PDF = Buffer.from('%PDF-1.7\n% prueba\n')
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(8)])
const DWG = Buffer.concat([Buffer.from('AC1015'), Buffer.alloc(8)])
const ZIP = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0, 0, 0, 0])
const HTML = Buffer.from('<html><script>alert(1)</script></html>')
const SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')
const GIF = Buffer.concat([Buffer.from('GIF89a'), Buffer.alloc(8)])

function motivoDe(r: ReturnType<typeof decidirSubidaErp>): string {
  assert.equal(r.ok, false, 'debe rechazarse')
  return r.ok ? '' : r.motivo
}

test('sin sesión de empleado no se sube nada', () => {
  const m = motivoDe(decidirSubidaErp({ sesion: null, prefijo: PREFIJO_COTIZADOR_ARTEFACTO_ARCHIVOS, nombre: 'ficha.pdf', bytes: PDF }))
  assert.match(m, /Inicia sesión/)
})

test('un nombre vacío se rechaza', () => {
  assert.match(motivoDe(decidirSubidaErp({ sesion: admin, prefijo: PREFIJO_COTIZADOR_ARTEFACTO_ARCHIVOS, nombre: '  ', bytes: PDF })), /no tiene nombre/)
})

test('una carpeta que no es de ningún destino se rechaza, aunque la sesión sea admin', () => {
  for (const prefijo of ['', 'archivos', 'cotizador/otra-carpeta']) {
    assert.match(motivoDe(decidirSubidaErp({ sesion: admin, prefijo, nombre: 'x.pdf', bytes: PDF })), /no admite subidas desde el ERP/, prefijo)
  }
})

test('el rol debe tener el permiso del destino: comercial no sube fichas de producto (catálogo)', () => {
  const m = motivoDe(decidirSubidaErp({ sesion: comercial, prefijo: PREFIJO_CATALOGO_FICHA_TECNICA, nombre: 'ficha.pdf', bytes: PDF }))
  assert.match(m, /Tu rol no puede subir/)
})

test('comercial sí sube fichas de artefacto (proyectos): PDF aceptado, con nombre seguro y su MIME', () => {
  const r = decidirSubidaErp({ sesion: comercial, prefijo: PREFIJO_COTIZADOR_ARTEFACTO_ARCHIVOS, nombre: 'Ficha horno (final).pdf', bytes: PDF })
  assert.equal(r.ok, true)
  if (r.ok) {
    assert.equal(r.destino, DESTINOS_ARCHIVO.artefacto_archivo)
    assert.equal(r.formato.tipo, 'pdf')
    assert.equal(r.formato.mime, 'application/pdf')
    assert.equal(r.nombre, 'Ficha_horno_final.pdf')
  }
})

test('plano DWG en una ficha de artefacto: aceptado, con mime de descarga y extensión .dwg', () => {
  const r = decidirSubidaErp({ sesion: admin, prefijo: PREFIJO_COTIZADOR_ARTEFACTO_ARCHIVOS, nombre: 'Planta cocina.dwg', bytes: DWG })
  assert.equal(r.ok, true)
  if (r.ok) {
    assert.equal(r.formato.tipo, 'dwg')
    assert.equal(r.formato.mime, 'application/octet-stream')
    assert.equal(r.nombre, 'Planta_cocina.dwg')
  }
})

test('plano DWG en una ficha de producto: aceptado (el selector del producto ofrece DWG)', () => {
  const r = decidirSubidaErp({ sesion: admin, prefijo: PREFIJO_CATALOGO_FICHA_TECNICA, nombre: 'plano.dwg', bytes: DWG })
  assert.equal(r.ok, true)
})

test('plano DWG en un comprobante: rechazado, y el motivo dice qué formatos admite', () => {
  const m = motivoDe(decidirSubidaErp({ sesion: admin, prefijo: PREFIJO_FINANZAS_COMPROBANTES, nombre: 'plano.dwg', bytes: DWG }))
  assert.match(m, /Este campo solo admite JPEG, PNG, WebP o PDF/)
})

test('HTML con nombre .pdf: rechazado (el contenido manda, no el nombre)', () => {
  assert.match(motivoDe(decidirSubidaErp({ sesion: admin, prefijo: PREFIJO_COTIZADOR_ARTEFACTO_ARCHIVOS, nombre: 'ficha.pdf', bytes: HTML })), /no es JPEG/)
})

test('SVG en un comprobante y en una foto de espacio: rechazado en ambos', () => {
  assert.equal(decidirSubidaErp({ sesion: admin, prefijo: PREFIJO_FINANZAS_COMPROBANTES, nombre: 'logo.svg', bytes: SVG }).ok, false)
  assert.equal(decidirSubidaErp({ sesion: admin, prefijo: PREFIJO_COTIZADOR_ESPACIO_FOTOS, nombre: 'logo.svg', bytes: SVG }).ok, false)
})

test('GIF en un comprobante: rechazado (el selector ya no lo ofrece y el servidor tampoco lo guarda)', () => {
  assert.equal(decidirSubidaErp({ sesion: admin, prefijo: PREFIJO_FINANZAS_COMPROBANTES, nombre: 'recibo.gif', bytes: GIF }).ok, false)
})

test('ZIP con nombre .pdf: rechazado; el nombre debe decir el formato de la familia ZIP', () => {
  const m = motivoDe(decidirSubidaErp({ sesion: admin, prefijo: PREFIJO_CATALOGO_FICHA_TECNICA, nombre: 'ficha.pdf', bytes: ZIP }))
  assert.match(m, /debe terminar en \.docx, \.xlsx, \.zip/)
})

test('archivo por encima de 8 MiB: rechazado antes de identificarlo', () => {
  const grande = Buffer.alloc(LIMITE_BYTES_SUBIDA_ERP + 1)
  Buffer.from('%PDF-1.7').copy(grande)
  assert.match(motivoDe(decidirSubidaErp({ sesion: admin, prefijo: PREFIJO_COTIZADOR_ARTEFACTO_ARCHIVOS, nombre: 'grande.pdf', bytes: grande })), /supera el límite de 8 MB/)
})

test('el MIME que declara el navegador no entra en la decisión: PDF con nombre .jpg se guarda como PDF', () => {
  const r = decidirSubidaErp({ sesion: admin, prefijo: PREFIJO_COTIZADOR_ARTEFACTO_ARCHIVOS, nombre: 'foto.jpg', bytes: PDF })
  assert.equal(r.ok, true)
  if (r.ok) {
    assert.equal(r.formato.tipo, 'pdf')
    assert.equal(r.nombre, 'foto.pdf')
  }
})

test('PNG en un comprobante, con sesión admin: aceptado con mime image/png', () => {
  const r = decidirSubidaErp({ sesion: admin, prefijo: PREFIJO_FINANZAS_COMPROBANTES, nombre: 'recibo.png', bytes: PNG })
  assert.equal(r.ok, true)
  if (r.ok) assert.equal(r.formato.mime, 'image/png')
})

console.log(`\n${pasadas} pruebas pasaron`)
