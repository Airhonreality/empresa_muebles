// Autorización: una sola fuente (PERMISOS_POR_ROL) más la superficie declarada.
import assert from 'node:assert/strict'
import { conPermisosRestringidos } from '../../asistente/__pruebas__/prueba-permisos'
import { puedeEjecutar, tienePermiso } from '../autorizar'
import type { SesionEmpleado } from '../../auth/session'

const sesion: SesionEmpleado = { usuarioId: '11111111-1111-4111-8111-111111111111', personaId: null, nombre: 'Prueba', email: 'p@prueba.test', rol: 'comercial' }
const op = { permiso: 'clientes:leer' as const, superficies: ['chat'] as const }

const casos: Array<[string, () => Promise<void>]> = [
  ['sin sesión nunca puede ejecutar', async () => {
    assert.equal(puedeEjecutar(null, op, 'chat'), false)
  }],
  ['permiso y superficie declarada → puede', async () => {
    assert.equal(puedeEjecutar(sesion, op, 'chat'), true)
  }],
  ['superficie no declarada → no puede, aunque el rol tenga el permiso', async () => {
    assert.equal(puedeEjecutar(sesion, op, 'mcp'), false)
  }],
  ['permiso quitado al rol → no puede, aunque la superficie esté declarada', async () => {
    await conPermisosRestringidos('comercial', ['erp:acceso'], () => {
      assert.equal(puedeEjecutar(sesion, op, 'chat'), false)
      assert.equal(tienePermiso(sesion, 'clientes:leer'), false)
    })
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
