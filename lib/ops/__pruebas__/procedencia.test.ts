// Procedencia: vigencia de 60 minutos, pertenencia al usuario y tipo.
import assert from 'node:assert/strict'
import { MINUTOS_PROCEDENCIA, registrarProduccion, verificarConsumo } from '../procedencia'
import { ProcedenciaInvalida } from '../errores'
import { ID_CLIENTE_PRUEBA } from './operaciones-prueba'
import { repoProcedenciaMemoria, EJECUTOR_FALSO } from './memoria'

const USUARIO = '11111111-1111-4111-8111-111111111111'
const OTRO = '22222222-2222-4222-8222-222222222222'

function entorno() {
  const repo = repoProcedenciaMemoria()
  let reloj = new Date('2026-11-29T12:00:00.000Z').getTime()
  const deps = { repo, ex: EJECUTOR_FALSO, ahora: () => new Date(reloj) }
  return { repo, deps, avanzar: (m: number) => (reloj += m * 60_000) }
}

const casos: Array<[string, () => Promise<void>]> = [
  ['la vigencia es de 60 minutos', async () => {
    assert.equal(MINUTOS_PROCEDENCIA, 60)
    const { repo, deps } = entorno()
    await registrarProduccion(USUARIO, 'clientes', ID_CLIENTE_PRUEBA, deps)
    assert.equal(repo.filas[0].venceEn.getTime() - repo.filas[0].creadoEn.getTime(), 60 * 60_000)
  }],
  ['un id producido hace menos de 60 minutos se consume', async () => {
    const { deps, avanzar } = entorno()
    await registrarProduccion(USUARIO, 'clientes', ID_CLIENTE_PRUEBA, deps)
    avanzar(59)
    await verificarConsumo(USUARIO, 'clientes', ID_CLIENTE_PRUEBA, deps)
  }],
  ['a los 61 minutos ya no se consume', async () => {
    const { deps, avanzar } = entorno()
    await registrarProduccion(USUARIO, 'clientes', ID_CLIENTE_PRUEBA, deps)
    avanzar(61)
    await assert.rejects(verificarConsumo(USUARIO, 'clientes', ID_CLIENTE_PRUEBA, deps), ProcedenciaInvalida)
  }],
  ['otro usuario no puede consumir el id', async () => {
    const { deps } = entorno()
    await registrarProduccion(USUARIO, 'clientes', ID_CLIENTE_PRUEBA, deps)
    await assert.rejects(verificarConsumo(OTRO, 'clientes', ID_CLIENTE_PRUEBA, deps), ProcedenciaInvalida)
  }],
  ['un id de otro tipo no sirve', async () => {
    const { deps } = entorno()
    await registrarProduccion(USUARIO, 'clientes', ID_CLIENTE_PRUEBA, deps)
    await assert.rejects(verificarConsumo(USUARIO, 'productos', ID_CLIENTE_PRUEBA, deps), ProcedenciaInvalida)
  }],
  ['un valor que no es uuid se rechaza al registrar', async () => {
    const { deps } = entorno()
    await assert.rejects(registrarProduccion(USUARIO, 'clientes', 'no-es-uuid', deps), /debe ser un id uuid/)
  }],
]

async function principal(): Promise<void> {
  let fallos = 0
  for (const [nombre, fn] of casos) {
    try {
      await fn()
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
}

void principal()
