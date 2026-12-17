// Pruebas de contrato GENERADAS: se recorre cada operación del registro y se generan los casos:
//   - entrada inválida se rechaza sin ejecutar
//   - permiso denegado: no aparece en operacionesDeDominio y ejecutar lo rechaza
//   - superficie no declarada: no se expone en operacionesDeDominio y ejecutar la trata como inexistente
//   - el JSON Schema de la entrada y de la salida se puede generar (z.toJSONSchema)
// Las pruebas de reglas de negocio de cada operación van en su propio archivo, no aquí.
import assert from 'node:assert/strict'
import { z } from 'zod'
import type { SesionEmpleado } from '../../auth/session'
import { conPermisosRestringidos } from '../../asistente/__pruebas__/prueba-permisos'
import { SUPERFICIES, type Superficie } from '../autorizar'
import { definir, type Accion, type ContextoAccion, type Lectura, type OperacionDefinida } from '../definir'
import { ejecutar } from '../ejecutar'
import { NoAutorizado, NoEncontrado, EntradaInvalida, ConfiguracionInvalida } from '../errores'
import { OPERACIONES, buscarOperacion, crearRegistro, operacionesDeDominio } from '../registro'
import { configurarPrueba } from './configurar'
import { depsMemoria } from './memoria'

const sesion: SesionEmpleado = { usuarioId: '11111111-1111-4111-8111-111111111111', personaId: null, nombre: 'Prueba', email: 'p@prueba.test', rol: 'comercial' }
/** Sesión admin: para las operaciones que solo un admin ve (disponible). Las demás usan la del comercial. */
const sesionAdmin: SesionEmpleado = { ...sesion, rol: 'admin' }
/** Sesión con la que se prueba la operación: la del comercial, salvo que la operación esté restringida a otro rol. */
const sesionPara = (op: OperacionDefinida): SesionEmpleado => (op.disponible?.(sesion) === false ? sesionAdmin : sesion)

/** Copia de la operación que cuenta cada invocación de su lógica. La definición se revalida con definir(). */
function conEspia(op: OperacionDefinida) {
  let llamadas = 0
  // Lecturas y acciones ejecutan directo; las escrituras cuentan proponer y aplicar.
  let espiada: OperacionDefinida
  if (op.tipo === 'escritura') {
    espiada = definir({
      ...op,
      proponer: async (e, c) => { llamadas++; return op.proponer(e, c) },
      aplicar: async (p, tx, c) => { llamadas++; return op.aplicar(p, tx, c) },
    })
  } else {
    const original = op as Lectura<z.ZodType, z.ZodType> | Accion<z.ZodType, z.ZodType>
    espiada = definir({ ...original, ejecutar: async (e: unknown, c: ContextoAccion) => { llamadas++; return original.ejecutar(e as never, c) } })
  }
  return { op: espiada as OperacionDefinida, llamadas: () => llamadas }
}

// Pruebas generadas sobre las dos operaciones de prueba Y sobre TODAS las operaciones reales del registro de producción.
const espiadas = [...configurarPrueba(), ...OPERACIONES].map(conEspia)
const registro = crearRegistro(espiadas.map((e) => e.op))

function generarCasos(): Array<[string, () => Promise<void>]> {
  const casos: Array<[string, () => Promise<void>]> = []
  espiadas.forEach(({ op, llamadas }) => {
    const superficieDeclarada = op.superficies[0] as Superficie
    const superficieNoDeclarada = SUPERFICIES.find((s) => !op.superficies.includes(s))
    const sesion = sesionPara(op)

    casos.push([`${op.nombre}: entrada inválida se rechaza sin ejecutar`, async () => {
      const { deps } = depsMemoria({ operaciones: registro })
      const antes = llamadas()
      await assert.rejects(
        // Admin: el permiso se valida antes que la entrada; aquí se prueba solo la validación.
        ejecutar(op.nombre, { entradaQueNoExiste: true }, { sesion: sesionAdmin, superficie: superficieDeclarada, conversacionId: 'c' }, { ...deps, operaciones: registro }),
        EntradaInvalida,
      )
      assert.equal(llamadas(), antes, 'la lógica de la operación no debe correr')
    }])

    casos.push([`${op.nombre}: permiso denegado no aparece y ejecutar lo rechaza`, async () => {
      const { deps } = depsMemoria({ operaciones: registro })
      await conPermisosRestringidos(sesion.rol, [], async () => {
        const visibles = operacionesDeDominio(op.dominio, sesion, superficieDeclarada, registro)
        assert.equal(visibles.some((o) => o.nombre === op.nombre), false)
        const antes = llamadas()
        await assert.rejects(
          ejecutar(op.nombre, {}, { sesion, superficie: superficieDeclarada, conversacionId: 'c' }, { ...deps, operaciones: registro }),
          NoAutorizado,
        )
        assert.equal(llamadas(), antes)
      })
    }])

    casos.push([`${op.nombre}: restringida por rol: el comercial no la ve y ejecutar la trata como inexistente`, async () => {
      if (op.disponible?.(sesion) !== false) return // operación sin restricción por rol: no hay caso que probar
      const { deps } = depsMemoria({ operaciones: registro })
      assert.equal(operacionesDeDominio(op.dominio, sesion, superficieDeclarada, registro).some((o) => o.nombre === op.nombre), false)
      await assert.rejects(
        ejecutar(op.nombre, {}, { sesion, superficie: superficieDeclarada, conversacionId: 'c' }, { ...deps, operaciones: registro }),
        NoEncontrado,
      )
    }])

    casos.push([`${op.nombre}: superficie no declarada no se expone`, async () => {
      if (!superficieNoDeclarada) return // la operación declara las tres superficies: no hay caso que probar
      const { deps } = depsMemoria({ operaciones: registro })
      assert.equal(operacionesDeDominio(op.dominio, sesion, superficieNoDeclarada, registro).some((o) => o.nombre === op.nombre), false)
      await assert.rejects(
        ejecutar(op.nombre, {}, { sesion, superficie: superficieNoDeclarada, conversacionId: 'c' }, { ...deps, operaciones: registro }),
        NoEncontrado,
      )
    }])

    casos.push([`${op.nombre}: el JSON Schema de entrada y salida se genera`, async () => {
      const entrada = z.toJSONSchema(op.entrada) as Record<string, unknown>
      const salida = z.toJSONSchema(op.salida) as Record<string, unknown>
      assert.equal(entrada.type, 'object')
      assert.equal(salida.type, 'object')
    }])
  })

  casos.push(['registro: nombres repetidos se rechazan', async () => {
    assert.throws(() => crearRegistro([espiadas[0].op, espiadas[0].op]), ConfiguracionInvalida)
  }])
  casos.push(['registro: buscarOperacion encuentra por nombre y devuelve null si no existe', async () => {
    assert.equal(buscarOperacion(espiadas[0].op.nombre, registro)?.nombre, espiadas[0].op.nombre)
    assert.equal(buscarOperacion('no.existe', registro), null)
  }])
  casos.push(['registro de producción: está congelado y sus nombres son únicos', async () => {
    assert.ok(Object.isFrozen(OPERACIONES))
    assert.doesNotThrow(() => crearRegistro(OPERACIONES))
  }])
  return casos
}

async function principal(): Promise<void> {
  let fallos = 0
  const casos = generarCasos()
  for (const [nombre, fn] of casos) {
    try {
      await fn()
      console.log(`ok - ${nombre}`)
    } catch (err) {
      fallos++
      console.log(`FALLA - ${nombre}\n${(err as Error).message}`)
    }
  }
  console.log(`${casos.length} casos generados sobre ${espiadas.length} operaciones (de prueba y de producción)`)
  if (fallos > 0) {
    console.log(`${fallos} caso(s) fallaron`)
    process.exit(1)
  }
}

void principal()
