// DT-09: el duplicado de documento se identifica por código tipado, no por texto.
// Uso: npx tsx lib/data/errors.test.ts
import assert from 'node:assert/strict'
import { CODIGO_DOCUMENTO_DUPLICADO, DocumentoDuplicado, esDocumentoDuplicado } from './errors'

// La clase lleva el código tipado.
const e = new DocumentoDuplicado()
assert.equal(e.codigo, 'DOCUMENTO_DUPLICADO')
assert.equal(CODIGO_DOCUMENTO_DUPLICADO, e.codigo)
assert.ok(esDocumentoDuplicado(e), 'la instancia tipada se reconoce')

// Un error que cruzó el límite de la acción de servidor (sin la clase, solo message = código) también se reconoce.
const cruzado = new Error(CODIGO_DOCUMENTO_DUPLICADO)
assert.ok(esDocumentoDuplicado(cruzado), 'el código en message se reconoce')

// Otros errores no se confunden, aunque tengan el texto antiguo visible.
assert.equal(esDocumentoDuplicado(new Error('documento_duplicado')), false, 'el texto antiguo ya no es código')
assert.equal(esDocumentoDuplicado(new Error('otro')), false)
assert.equal(esDocumentoDuplicado('documento_duplicado'), false)
assert.equal(esDocumentoDuplicado(undefined), false)

console.log('errors.test.ts: ok')
