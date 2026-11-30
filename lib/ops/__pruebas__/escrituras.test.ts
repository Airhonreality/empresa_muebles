// Ciclo completo de escritura en memoria: lectura -> procedencia -> proponer -> confirmar (idempotente) ->
// cancelar, y procedencia vencida. La versión contra base real está en lib/db/__pruebas__/ops.integracion.ts.
import assert from 'node:assert/strict'
import { ejecutar } from '../ejecutar'
import { CONTADORES_PRUEBA, ID_CLIENTE_PRUEBA, escrituraPrueba, lecturaPrueba } from './operaciones-prueba'
import { configurarPrueba } from './configurar'
import { depsMemoria } from './memoria'
import { cancelar, confirmar } from '../escrituras'
import { ConflictoEstado, EntradaInvalida, NoEncontrado, ProcedenciaInvalida } from '../errores'
import type { SesionEmpleado } from '../../auth/session'

const USUARIO = '11111111-1111-4111-8111-111111111111'
const OTRO = '22222222-2222-4222-8222-222222222222'
const sesion = (usuarioId = USUARIO): SesionEmpleado => ({ usuarioId, personaId: null, nombre: 'Prueba', email: 'p@prueba.test', rol: 'comercial' })
const ops = configurarPrueba()

/** Búsqueda previa del mismo usuario: deja procedencia del cliente de prueba. */
async function buscar(deps: ReturnType<typeof depsMemoria>['deps'], usuarioId = USUARIO) {
  return ejecutar(lecturaPrueba.nombre, { texto: 'PRUEBA' }, { sesion: sesion(usuarioId), superficie: 'chat' }, { ...deps, operaciones: ops })
}

async function proponerNota(deps: ReturnType<typeof depsMemoria>['deps'], texto = 'llamar mañana', usuarioId = USUARIO) {
  return ejecutar(
    escrituraPrueba.nombre,
    { clienteId: ID_CLIENTE_PRUEBA, texto },
    { sesion: sesion(usuarioId), superficie: 'chat', conversacionId: 'conv-1' },
    { ...deps, operaciones: ops },
  )
}

const casos: Array<[string, () => Promise<void>]> = [
  ['lectura: devuelve el resultado validado y deja procedencia del id', async () => {
    const { deps, procedencia } = depsMemoria()
    const r = await buscar(deps)
    assert.equal(r.tipo, 'lectura')
    assert.equal(procedencia.filas.length, 1)
    assert.equal(procedencia.filas[0].valor, ID_CLIENTE_PRUEBA)
  }],
  ['proponer guarda una propuesta pendiente con vencimiento de 48 h y no aplica nada', async () => {
    const { deps, propuestas } = depsMemoria()
    await buscar(deps)
    const antes = CONTADORES_PRUEBA.aplicar
    const r = await proponerNota(deps)
    assert.equal(r.tipo, 'escritura')
    assert.equal(propuestas.filas.length, 1)
    assert.equal(propuestas.filas[0].estado, 'pendiente')
    assert.equal(r.tipo === 'escritura' && r.venceEn.getTime() - propuestas.filas[0].venceEn.getTime(), 0)
    assert.equal(CONTADORES_PRUEBA.aplicar, antes, 'proponer no aplica')
  }],
  ['confirmar aplica una vez; la segunda confirmación no hace nada (idempotente)', async () => {
    const { deps, propuestas } = depsMemoria()
    await buscar(deps)
    const r = await proponerNota(deps)
    if (r.tipo !== 'escritura') throw new Error('se esperaba escritura')
    const aplicarAntes = CONTADORES_PRUEBA.aplicar
    const primera = await confirmar(r.propuestaId, sesion(), 'chat', { ...deps, operaciones: ops })
    const segunda = await confirmar(r.propuestaId, sesion(), 'chat', { ...deps, operaciones: ops })
    assert.equal(primera.sinCambios, false)
    assert.equal(segunda.sinCambios, true)
    assert.equal(CONTADORES_PRUEBA.aplicar - aplicarAntes, 1, 'aplicar corre una sola vez')
    assert.equal(propuestas.filas[0].estado, 'ejecutada')
  }],
  ['cancelar una pendiente la deja cancelada; confirmarla después da conflicto', async () => {
    const { deps, propuestas } = depsMemoria()
    await buscar(deps)
    const r = await proponerNota(deps)
    if (r.tipo !== 'escritura') throw new Error('se esperaba escritura')
    const c = await cancelar(r.propuestaId, sesion(), { ...deps, operaciones: ops })
    assert.equal(c.estado, 'cancelada')
    assert.equal(propuestas.filas[0].estado, 'cancelada')
    await assert.rejects(confirmar(r.propuestaId, sesion(), 'chat', { ...deps, operaciones: ops }), ConflictoEstado)
  }],
  ['una ejecutada no se cancela', async () => {
    const { deps } = depsMemoria()
    await buscar(deps)
    const r = await proponerNota(deps)
    if (r.tipo !== 'escritura') throw new Error('se esperaba escritura')
    await confirmar(r.propuestaId, sesion(), 'chat', { ...deps, operaciones: ops })
    await assert.rejects(cancelar(r.propuestaId, sesion(), { ...deps, operaciones: ops }), ConflictoEstado)
  }],
  ['si aplicar falla, la propuesta queda fallida y el error se propaga', async () => {
    const { deps, propuestas } = depsMemoria()
    await buscar(deps)
    const r = await proponerNota(deps, 'FALLA')
    if (r.tipo !== 'escritura') throw new Error('se esperaba escritura')
    await assert.rejects(confirmar(r.propuestaId, sesion(), 'chat', { ...deps, operaciones: ops }), /falla de prueba/)
    assert.equal(propuestas.filas[0].estado, 'fallida')
  }],
  ['una propuesta vencida no se confirma: pasa a vencida', async () => {
    const { deps, propuestas, avanzarMinutos } = depsMemoria()
    await buscar(deps)
    const r = await proponerNota(deps)
    if (r.tipo !== 'escritura') throw new Error('se esperaba escritura')
    avanzarMinutos(48 * 60 + 1)
    await assert.rejects(confirmar(r.propuestaId, sesion(), 'chat', { ...deps, operaciones: ops }), ConflictoEstado)
    assert.equal(propuestas.filas[0].estado, 'vencida')
  }],
  ['una propuesta ajena se trata como inexistente', async () => {
    const { deps } = depsMemoria()
    await buscar(deps)
    const r = await proponerNota(deps)
    if (r.tipo !== 'escritura') throw new Error('se esperaba escritura')
    await assert.rejects(confirmar(r.propuestaId, sesion(OTRO), 'chat', { ...deps, operaciones: ops }), NoEncontrado)
  }],
  ['procedencia vencida (61 min) → la escritura no se propone', async () => {
    const { deps, propuestas, avanzarMinutos } = depsMemoria()
    await buscar(deps)
    avanzarMinutos(61)
    await assert.rejects(proponerNota(deps), ProcedenciaInvalida)
    assert.equal(propuestas.filas.length, 0)
  }],
  ['procedencia de otro usuario no sirve', async () => {
    const { deps } = depsMemoria()
    await buscar(deps, OTRO)
    await assert.rejects(proponerNota(deps, 'hola', USUARIO), ProcedenciaInvalida)
  }],
  ['entrada inválida: no se propone nada', async () => {
    const { deps, propuestas } = depsMemoria()
    await assert.rejects(
      ejecutar(escrituraPrueba.nombre, { clienteId: 'no-uuid', texto: '' }, { sesion: sesion(), superficie: 'chat', conversacionId: 'c' }, { ...deps, operaciones: ops }),
      EntradaInvalida,
    )
    assert.equal(propuestas.filas.length, 0)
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
