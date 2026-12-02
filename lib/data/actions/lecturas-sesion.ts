'use server'

import { requireSesionEmpleado } from '@/lib/auth/session'
import { protegerAccion } from '@/lib/auth/accion'
import type { UsuarioMock } from '../contracts'

// Identidad del empleado en sesión (antes store.auth.usuarioActual()). Solo lectura de la cookie.
export const obtenerUsuarioActualAction = protegerAccion({ permiso: "erp:acceso" }, async function obtenerUsuarioActualAction(): Promise<UsuarioMock | null> {
  const sesion = await requireSesionEmpleado()
  if (!sesion) return null
  return { id: sesion.usuarioId, email: sesion.email, nombre: sesion.nombre, rol: sesion.rol }
});
