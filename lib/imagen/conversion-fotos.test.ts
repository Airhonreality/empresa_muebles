// WS-C: pruebas del conversor de referencia (réplica del USING) y del lector de compatibilidad.
import assert from 'node:assert/strict'
import { arrayAFotos, textoAFotos } from './conversion-fotos'
import { leerFotoEscalar, leerImagenes, urlsDe } from './persistencia'
import { fotosInternas, imagenesDocumento } from './interno'

function test(nombre: string, fn: () => void) {
  fn()
  console.log(`ok - ${nombre}`)
}

test('textoAFotos: URL -> [{url}]; null y vacío -> []', () => {
  assert.deepEqual(textoAFotos('https://r2.dev/a.jpg'), [{ url: 'https://r2.dev/a.jpg' }])
  assert.deepEqual(textoAFotos('  https://r2.dev/b.jpg  '), [{ url: 'https://r2.dev/b.jpg' }])
  assert.deepEqual(textoAFotos(null), [])
  assert.deepEqual(textoAFotos(''), [])
  assert.deepEqual(textoAFotos('   '), [])
})

test('arrayAFotos: string[] -> objetos; descarta vacíos; [] -> []', () => {
  assert.deepEqual(arrayAFotos(['https://r2.dev/a.jpg', ' https://r2.dev/b.jpg ', '']), [
    { url: 'https://r2.dev/a.jpg' },
    { url: 'https://r2.dev/b.jpg' },
  ])
  assert.deepEqual(arrayAFotos([]), [])
})

test('lector: forma vieja (string) se lee como { url }', () => {
  assert.deepEqual(leerFotoEscalar('https://r2.dev/a.jpg'), [{ url: 'https://r2.dev/a.jpg' }])
  assert.deepEqual(leerImagenes('https://r2.dev/a.jpg'), [])
  assert.deepEqual(leerImagenes(['https://r2.dev/a.jpg']), [{ url: 'https://r2.dev/a.jpg' }])
})

test('lector: string[] (forma vieja de arreglo) y objeto nuevo', () => {
  assert.deepEqual(leerImagenes(['https://r2.dev/a.jpg', 'https://r2.dev/b.jpg']), [
    { url: 'https://r2.dev/a.jpg' },
    { url: 'https://r2.dev/b.jpg' },
  ])
  assert.deepEqual(leerImagenes([{ url: 'https://r2.dev/a.jpg' }]), [{ url: 'https://r2.dev/a.jpg' }])
})

test('lector: null y [] -> []', () => {
  assert.deepEqual(leerImagenes(null), [])
  assert.deepEqual(leerImagenes(undefined), [])
  assert.deepEqual(leerImagenes([]), [])
  assert.deepEqual(urlsDe(null), [])
})

test('lector: objeto con alt y pie conserva ambos atributos', () => {
  const raw = [{ url: 'https://r2.dev/a.jpg', alt: '  Fachada sur ', pie: 'Mayo 2026' }]
  assert.deepEqual(leerImagenes(raw), [{ url: 'https://r2.dev/a.jpg', alt: 'Fachada sur', pie: 'Mayo 2026' }])
  assert.deepEqual(urlsDe(raw), ['https://r2.dev/a.jpg'])
})

test('lector: descarta entradas sin URL usable (objeto sin url, número, cadena vacía)', () => {
  assert.deepEqual(leerImagenes([{ alt: 'sin url' }, 42, '  ', { url: '' }, 'https://r2.dev/ok.jpg']), [
    { url: 'https://r2.dev/ok.jpg' },
  ])
})

test('saneamiento interno: conserva alt y pie; mismo criterio que fotosGuardadas de f5 (sanitizarUrlsFotos por defecto)', () => {
  const r2 = 'https://pub-ce098e41ccfb4f699b43c40e3e668d44.r2.dev/equipo/p1.jpg'
  const resultado = fotosInternas([{ url: r2, alt: 'Foto', pie: 'Pie' }, { url: 'javascript:alert(1)' }, { url: '' }])
  assert.deepEqual(resultado, [{ url: r2, alt: 'Foto', pie: 'Pie' }])
})

test('documento drive: enlace http(s) se conserva sin whitelist y solo un elemento', () => {
  const drive = 'https://drive.google.com/file/d/abc/view'
  assert.deepEqual(imagenesDocumento('drive_veta_erp', [{ url: drive }, { url: 'https://otro.example/x' }]), [{ url: drive }])
  assert.deepEqual(imagenesDocumento('drive_veta_erp', [{ url: 'javascript:alert(1)' }]), [])
})

test('documento r2: URL no http se descarta', () => {
  assert.deepEqual(imagenesDocumento('r2', [{ url: 'javascript:alert(1)' }]), [])
})
