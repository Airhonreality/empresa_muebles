// lib/asistente/__pruebas__/prueba-permisos.ts
// SOLO PRUEBAS. Restringe el permiso de un rol en memoria durante `fn` (la matriz única de permisos)
// y lo restaura después. Así se prueba que un rol NO ve o NO puede ejecutar algo.
import { PERMISOS_POR_ROL, type Permiso } from '../../auth/permisos'
import type { RolCanonico } from '../../data/contracts'

export async function conPermisosRestringidos<T>(
  rol: RolCanonico,
  permisos: readonly Permiso[],
  fn: () => Promise<T> | T,
): Promise<T> {
  const previo = PERMISOS_POR_ROL[rol]
  PERMISOS_POR_ROL[rol] = permisos
  try {
    return await fn()
  } finally {
    PERMISOS_POR_ROL[rol] = previo
  }
}
