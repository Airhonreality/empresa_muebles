// Pruebas de definir(): una definición inválida falla al crearse, con motivo; una válida queda congelada.
import assert from 'node:assert/strict'
import { z } from 'zod'
import { definir } from '../definir'
import { ConfiguracionInvalida } from '../errores'

const base = {
  descripcion: 'Operación de prueba.',
  nombre: 'clientes.buscar',
  dominio: 'clientes',
  permiso: 'clientes:leer' as const,
  superficies: ['ui'] as const,
  entrada: z.object({}),
  salida: z.object({}),
}
const ejecutar = async () => ({})
const proponer = async () => ({ resumen: 'x', payload: {} })
const aplicar = async () => ({})

const casos: Array<[string, () => void]> = [
  ['una lectura válida se congela', () => {
    const op = definir({ ...base, tipo: 'lectura', ejecutar })
    assert.ok(Object.isFrozen(op))
    assert.ok(Object.isFrozen(op.superficies))
  }],
  ['una escritura válida exige proponer y aplicar', () => {
    const op = definir({ ...base, nombre: 'clientes.crear', tipo: 'escritura', proponer, aplicar })
    assert.equal(op.tipo, 'escritura')
  }],
  ['una escritura sin aplicar se rechaza', () => {
    assert.throws(() => definir({ ...base, nombre: 'clientes.crear', tipo: 'escritura', proponer } as never), ConfiguracionInvalida)
  }],
  ['una lectura sin ejecutar se rechaza', () => {
    assert.throws(() => definir({ ...base, tipo: 'lectura' } as never), /exige ejecutar/)
  }],
  ['un permiso inexistente se rechaza al definir', () => {
    assert.throws(() => definir({ ...base, permiso: 'inventado:leer' as never, tipo: 'lectura', ejecutar }), /no existe en lib\/auth\/permisos/)
  }],
  ['el nombre debe empezar con el dominio', () => {
    assert.throws(() => definir({ ...base, nombre: 'finanzas.buscar', tipo: 'lectura', ejecutar }), /dominio\.operacion/)
  }],
  ['superficies vacías o inválidas se rechazan', () => {
    assert.throws(() => definir({ ...base, superficies: [], tipo: 'lectura', ejecutar }), /al menos una superficie/)
    assert.throws(() => definir({ ...base, superficies: ['web'] as never, tipo: 'lectura', ejecutar }), /superficies inválidas/)
  }],
  ['consume en una lectura se rechaza y produce de tipo desconocido también', () => {
    // Una escritura puede declarar produce: solo para ids que devuelve al rechazar por duplicado (M2).
    assert.doesNotThrow(() => definir({ ...base, nombre: 'clientes.crear', tipo: 'escritura', proponer, aplicar, produce: ['clientes'] }))
    assert.throws(() => definir({ ...base, tipo: 'lectura', ejecutar, consume: ['clientes'] }), /no puede declarar consume/)
  }],
  ['una acción válida se congela y no es lectura ni escritura', () => {
    const op = definir({ ...base, nombre: 'propuestas.confirmar', dominio: 'propuestas', permiso: 'erp:acceso', superficies: ['chat', 'mcp'], tipo: 'accion', ejecutar })
    assert.equal(op.tipo, 'accion')
    assert.ok(Object.isFrozen(op))
  }],
  ['una acción sin ejecutar, con consume, o con proponer/aplicar se rechaza', () => {
    assert.throws(() => definir({ ...base, tipo: 'accion' } as never), /una acción exige ejecutar/)
    assert.throws(() => definir({ ...base, tipo: 'accion', ejecutar, consume: ['clientes'] }), /no puede declarar consume/)
    assert.throws(() => definir({ ...base, tipo: 'accion', ejecutar, proponer } as never), /no puede declarar proponer ni aplicar/)
  }],
  ['un tipo desconocido se rechaza y lo nombra', () => {
    assert.throws(() => definir({ ...base, tipo: 'mutacion' } as never), /"lectura", "accion" o "escritura"/)
  }],
  ['un tipo de procedencia desconocido se rechaza', () => {
    assert.throws(() => definir({ ...base, tipo: 'lectura', ejecutar, produce: ['marcianos'] }), /tipo de procedencia desconocido/)
  }],
]

let fallos = 0
for (const [nombre, fn] of casos) {
  try {
    fn()
    console.log(`ok - ${nombre}`)
  } catch (err) {
    fallos++
    console.log(`FALLA - ${nombre}\n${(err as Error).message}`)
  }
}
if (fallos > 0) {
  console.log(`${fallos} caso(s) fallaron`)
  process.exit(1)
}
