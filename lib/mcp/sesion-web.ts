// lib/mcp/sesion-web.ts
// Puerta trasera de inicio de sesión en el navegador con el token MCP (orden del Supervisor, 2026-12-19).
// Canjea un token válido por la sesión de ERP de su dueño: la misma cookie y los mismos campos que crea el login con
// contraseña (loginEmpleado). Reglas:
//   - El token debe ser válido en ese instante (existe, no revocado, usuario activo con rol). Sin vencimiento.
//   - La sesión es la del dueño del token: nunca de otra persona y con su rol real.
//   - El canje NO crea tokens, NO cambia roles y NO emite sesiones distintas. Solo traduce el token a sesión.
//   - Mismo límite por minuto que el MCP (lib/mcp/limites.ts). Se cuenta solo después de verificar el token.
// Lógica pura: la escritura de la cookie y la verificación entran por dependencias (ver composicion.ts y la ruta
// app/api/mcp/sesion/route.ts).
import type { SesionEmpleado } from '../auth/session'
import type { AlcanceTokenMcp } from './tokens'
import { LIMITE_PETICIONES_POR_MINUTO, segundosHastaSiguienteVentana, ventanaDeMinuto, type RepositorioLimiteMcp } from './limites'

export interface DepsSesionWeb {
  /** Verifica el token (null si no es válido en este instante). */
  verificar: (token: string) => Promise<AlcanceTokenMcp | null>
  /** Escribe la cookie de sesión del ERP con la identidad del dueño del token. */
  guardarSesion: (sesion: SesionEmpleado) => Promise<void>
  limite: RepositorioLimiteMcp
  ahora: () => Date
}

export type ResultadoSesionWeb =
  | { ok: true; usuario: { nombre: string; rol: SesionEmpleado['rol'] } }
  | { ok: false; status: 401 }
  | { ok: false; status: 429; segundosReintento: number }

const NO_AUTORIZADO: ResultadoSesionWeb = { ok: false, status: 401 }

/** Canjea el token (del encabezado Authorization) por la sesión web de su dueño. */
export async function iniciarSesionConToken(token: string | null, deps: DepsSesionWeb): Promise<ResultadoSesionWeb> {
  if (!token) return NO_AUTORIZADO
  const alcance = await deps.verificar(token)
  if (!alcance) return NO_AUTORIZADO

  const ahora = deps.ahora()
  const peticiones = await deps.limite.incrementar(alcance.tokenId, ventanaDeMinuto(ahora))
  if (peticiones > LIMITE_PETICIONES_POR_MINUTO) {
    return { ok: false, status: 429, segundosReintento: segundosHastaSiguienteVentana(ahora) }
  }

  await deps.guardarSesion(alcance.sesion)
  return { ok: true, usuario: { nombre: alcance.sesion.nombre, rol: alcance.sesion.rol } }
}
