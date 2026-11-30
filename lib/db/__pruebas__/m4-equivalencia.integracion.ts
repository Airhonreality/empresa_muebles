// Equivalencia de clientes.buscar y clientes.crear (plan M4, aceptación §5): la versión declarativa
// (lib/ops/entidades/clientes.ts, generada por especificacion.ts) frente a la versión anterior (copia de 8fbdde4 en
// lib/ops/__pruebas__/referencia/clientes-8fbdde4.ts). Mismo escenario en dos bases efímeras: se compara la salida de
// cada paso (errores incluidos) y el efecto en base (volcado de tablas, sin ids ni marcas de tiempo).
// Correr: npm run test:integracion (lo orquesta scripts/test-integracion.ts).
import assert from 'node:assert/strict'
import postgres from 'postgres'
import { drizzle } from 'drizzle-orm/postgres-js'
import * as schema from '../schema'
import { crearBaseEfimera, verificarUrlSegura } from './base-efimera'
import { AHORA, SEMBRADO, sembrar, sinUuid, volcar } from './m2-datos'
import type { SesionEmpleado } from '../../auth/session'
import type { OperacionDefinida } from '../../ops/definir'
import { ejecutar, type DepsOps } from '../../ops/ejecutar'
import { OPERACIONES } from '../../ops/registro'
import { repositorioPropuestasDrizzle, repositorioProcedenciaDrizzle } from '../../ops/repositorio'
import * as nueva from '../../ops/entidades/clientes'
import * as anterior from '../../ops/__pruebas__/referencia/clientes-8fbdde4'

const SESION: SesionEmpleado = { usuarioId: SEMBRADO.usuario, personaId: null, nombre: 'Prueba M4', email: 'm2-admin@prueba.test', rol: 'admin' }

/** Pasos del escenario. Cada uno produce un registro comparable (salida o error). */
type Paso =
  | { tipo: 'lectura'; op: 'clientes.buscar'; entrada: unknown }
  | { tipo: 'escritura'; op: 'clientes.crear'; entrada: unknown }
  | { tipo: 'confirmar' }

const ESCENARIO: Paso[] = [
  { tipo: 'lectura', op: 'clientes.buscar', entrada: { texto: 'prueba' } },
  { tipo: 'lectura', op: 'clientes.buscar', entrada: { texto: 'garcia', limite: 5 } },
  { tipo: 'lectura', op: 'clientes.buscar', entrada: { texto: '1001' } },
  { tipo: 'lectura', op: 'clientes.buscar', entrada: { texto: 'nadie existe' } },
  { tipo: 'lectura', op: 'clientes.buscar', entrada: { texto: '   ' } }, // texto vacío: error de entrada
  { tipo: 'escritura', op: 'clientes.crear', entrada: { nombre: 'Muñoz Nuevo', documento: '3003', telefono: '300-333', email: 'm@prueba.test', domicilio: 'Calle 3 3-33' } },
  { tipo: 'confirmar' },
  { tipo: 'escritura', op: 'clientes.crear', entrada: { nombre: 'Otra Garcia', documento: '1001' } }, // documento repetido
  { tipo: 'escritura', op: 'clientes.crear', entrada: { nombre: 'Sin documento' } },
  { tipo: 'confirmar' },
  { tipo: 'escritura', op: 'clientes.crear', entrada: { nombre: '' } }, // nombre vacío: error de entrada
  { tipo: 'escritura', op: 'clientes.crear', entrada: { nombre: 'Mal correo', email: 'no-es-correo' } },
  { tipo: 'lectura', op: 'clientes.buscar', entrada: { texto: 'munoz' } },
  { tipo: 'lectura', op: 'clientes.buscar', entrada: { texto: 'sin documento' } },
]

async function correrEscenario(suite: string, operaciones: readonly OperacionDefinida[]) {
  const base = await crearBaseEfimera(suite)
  const raw = postgres(verificarUrlSegura(base.url), { prepare: false, max: 1 })
  const salidas: unknown[] = []
  try {
    await sembrar(raw)
    const ex = drizzle(raw, { schema })
    const deps: DepsOps = {
      ex,
      transaccion: (fn) => ex.transaction(fn),
      ahora: () => AHORA,
      propuestas: repositorioPropuestasDrizzle,
      procedencia: repositorioProcedenciaDrizzle,
      operaciones,
    }
    let ultimaPropuesta = ''
    for (const paso of ESCENARIO) {
      try {
        if (paso.tipo === 'confirmar') {
          const r = await ejecutar('propuestas.confirmar', { id: ultimaPropuesta }, { sesion: SESION, superficie: 'mcp' }, deps)
          salidas.push({ confirmar: (r as { salida: unknown }).salida })
        } else {
          const r = await ejecutar(paso.op, paso.entrada, { sesion: SESION, superficie: 'chat', conversacionId: SEMBRADO.conversacion }, deps)
          if (r.tipo === 'escritura') {
            ultimaPropuesta = r.propuestaId
            salidas.push({ propuesta: { resumen: r.resumen, venceEn: r.venceEn.toISOString() } })
          } else {
            salidas.push({ lectura: r.salida })
          }
        }
      } catch (e) {
        const err = e as { name: string; codigo?: string; message: string; idExistente?: string }
        salidas.push({ error: { nombre: err.name, codigo: err.codigo, mensaje: err.message, idExistente: err.idExistente } })
      }
    }
    const efectos = await volcar(raw)
    return { salidas: sinUuid(salidas), efectos: sinUuid(efectos) }
  } finally {
    await raw.end({ timeout: 5 })
    await base.destruir()
  }
}

async function main() {
  // Operaciones bajo prueba: las dos versiones de clientes.buscar y clientes.crear, más el resto del registro (propuestas).
  const resto = OPERACIONES.filter((o) => !o.nombre.startsWith('clientes.'))
  const versionAnterior = [anterior.clientesBuscar, anterior.clientesCrear, ...resto]
  const versionNueva = [nueva.clientesBuscar, nueva.clientesCrear, ...resto]

  const a = await correrEscenario('m4eqanterior', versionAnterior)
  const b = await correrEscenario('m4eqnueva', versionNueva)

  assert.deepStrictEqual(b.salidas, a.salidas, 'salidas de cada paso iguales a la versión anterior')
  console.log('ok   clientes.buscar y clientes.crear: salidas y errores de cada paso iguales a la versión anterior')
  assert.deepStrictEqual(b.efectos, a.efectos, 'efectos en base iguales a la versión anterior')
  console.log('ok   clientes.crear: efectos en base iguales (clientes, propuestas, procedencia)')

  // Comprobación de que el escenario ejercita lo que dice (no es una equivalencia vacía).
  const clientesFinales = a.efectos.clientes.length
  assert.equal(clientesFinales, 4, '2 sembrados + 1 nuevo + 1 sin documento')
  const errores = a.salidas.filter((x) => typeof x === 'object' && x !== null && 'error' in x).length
  assert.equal(errores, 4, 'cuatro errores esperados: texto vacío, documento repetido, nombre vacío y correo inválido')
  console.log(`ok   el escenario ejercita aciertos y errores: ${clientesFinales} clientes finales, ${errores} errores`)

  console.log('m4-equivalencia: completo')
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
