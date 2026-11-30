// lib/ops/__pruebas__/configurar.ts
// SOLO PRUEBAS. Registro de prueba con las dos operaciones de prueba. Nunca incluye el registro de producción.
import { crearRegistro } from '../registro'
import { escrituraPrueba, lecturaPrueba } from './operaciones-prueba'

export function configurarPrueba(extra: Parameters<typeof crearRegistro>[0] = []) {
  return crearRegistro([lecturaPrueba, escrituraPrueba, ...extra])
}
