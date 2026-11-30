import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { cifrar, descifrar } from './cifrado'

const SECRETO_VALIDO = randomBytes(32).toString('hex')
const SECRETO_ORIGINAL = process.env.SESSION_SECRET
process.env.SESSION_SECRET = SECRETO_VALIDO

const MENSAJE_RE_INGRESO = /no se pudo descifrar la clave guardada: vuelva a ingresarla en Configuración del asistente/

function conSecreto(valor: string | undefined, fn: () => void): void {
  if (valor === undefined) delete process.env.SESSION_SECRET
  else process.env.SESSION_SECRET = valor
  try {
    fn()
  } finally {
    process.env.SESSION_SECRET = SECRETO_VALIDO
  }
}

const casos: Array<[string, () => void]> = [
  ['round-trip v1 recupera el texto original', () => {
    const texto = 'texto-de-prueba-no-es-clave-1234'
    const cifrado = cifrar(texto)
    assert.ok(cifrado.startsWith('v1:'), 'el cifrado debe llevar prefijo v1:')
    assert.equal(descifrar(cifrado), texto)
  }],
  ['dos cifrados del mismo texto son distintos (IV aleatorio)', () => {
    assert.notEqual(cifrar('mismo texto'), cifrar('mismo texto'))
  }],
  ['el texto cifrado no contiene el texto en claro', () => {
    const texto = 'clave-secreta-visible'
    assert.ok(!Buffer.from(cifrar(texto).slice(3), 'base64').toString('utf8').includes(texto))
  }],
  ['texto sin prefijo de versión se rechaza con formato no reconocido', () => {
    const sinPrefijo = Buffer.from(cifrar('dato').slice(3), 'base64').toString('base64')
    assert.throws(() => descifrar(sinPrefijo), /formato de clave no reconocido/)
  }],
  ['versión desconocida se rechaza', () => {
    const v2 = `v2:${cifrar('dato').slice(3)}`
    assert.throws(() => descifrar(v2), /versión de clave no soportada/)
  }],
  ['manipular un byte del cifrado hace fallar el descifrado con mensaje de re-ingreso', () => {
    const cifrado = cifrar('dato')
    const datos = Buffer.from(cifrado.slice(3), 'base64')
    datos[datos.length - 1] ^= 0x01
    assert.throws(() => descifrar(`v1:${datos.toString('base64')}`), MENSAJE_RE_INGRESO)
  }],
  ['cambiar SESSION_SECRET da el mensaje de re-ingreso sin revelar el motivo', () => {
    const cifrado = cifrar('dato')
    conSecreto(randomBytes(32).toString('hex'), () => {
      assert.throws(() => descifrar(cifrado), (err: Error) => MENSAJE_RE_INGRESO.test(err.message) && !/secreto|alterado/.test(err.message))
    })
  }],
  ['sin SESSION_SECRET cifrar lanza error', () => {
    conSecreto(undefined, () => {
      assert.throws(() => cifrar('x'), /SESSION_SECRET no definida/)
    })
  }],
  ['SESSION_SECRET demasiado corta lanza error', () => {
    conSecreto('corta', () => {
      assert.throws(() => cifrar('x'), /demasiado corta/)
    })
  }],
]

let fallos = 0
for (const [nombre, fn] of casos) {
  try {
    fn()
    console.log(`ok - ${nombre}`)
  } catch (err) {
    fallos++
    console.error(`FALLO - ${nombre}:`, err)
  }
}
if (SECRETO_ORIGINAL === undefined) delete process.env.SESSION_SECRET
else process.env.SESSION_SECRET = SECRETO_ORIGINAL
if (fallos > 0) process.exit(1)
console.log(`${casos.length} casos ok`)
