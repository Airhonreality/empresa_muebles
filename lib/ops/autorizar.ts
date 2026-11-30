// lib/ops/autorizar.ts
// Autorización de operaciones. UNA sola fuente: PERMISOS_POR_ROL (lib/auth/permisos.ts) más la superficie
// declarada por la operación. No existe otra matriz (plan F6, decisiones D-A y D-F).
import { PERMISOS_POR_ROL, type Permiso } from '../auth/permisos'
import type { SesionEmpleado } from '../auth/session'

export const SUPERFICIES = ['ui', 'chat', 'mcp'] as const
export type Superficie = (typeof SUPERFICIES)[number]

export interface PermisoDeclarado {
  permiso: Permiso
  superficies: readonly Superficie[]
}

/** ¿El rol de la sesión tiene el permiso? Sin sesión, nunca. */
export function tienePermiso(sesion: Pick<SesionEmpleado, 'rol'> | null | undefined, permiso: Permiso): boolean {
  if (!sesion) return false
  return (PERMISOS_POR_ROL[sesion.rol] ?? []).includes(permiso)
}

/** ¿La operación puede ejecutarse desde esta superficie por esta sesión? Permiso Y superficie declarada. */
export function puedeEjecutar(
  sesion: Pick<SesionEmpleado, 'rol'> | null | undefined,
  operacion: PermisoDeclarado,
  superficie: Superficie,
): boolean {
  return operacion.superficies.includes(superficie) && tienePermiso(sesion, operacion.permiso)
}
