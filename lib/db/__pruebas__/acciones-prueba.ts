// SOLO PRUEBAS. Carga las Server Actions reales de lib/data/actions/* contra una base efímera.
//
// Las acciones usan el cliente `db` de lib/db/client.ts (que se construye al importarse con DATABASE_URL) y
// `protegerAccion` (que lee la sesión de la cookie). Este helper: 1) apunta DATABASE_URL a la base efímera,
// 2) reemplaza la sesión de empleado por una fija de administrador (mismo mecanismo que n1-propuesta-publica),
// 3) importa las acciones después de eso, para que el cliente y la protección queden ya apuntados.
// Nunca se usa contra producción: quien lo llama pasa una URL que ya pasó verificarUrlSegura.
import { randomBytes } from 'node:crypto'
import { verificarUrlSegura } from './base-efimera'
import { SEMBRADO } from './m2-datos'

export const SESION_PRUEBA = {
  usuarioId: SEMBRADO.usuario,
  personaId: null,
  nombre: 'Prueba reglas',
  email: 'm2-admin@prueba.test',
  rol: 'admin' as const,
}

export interface AccionesPrueba {
  /** Módulo de acciones de cotizador (lib/data/actions/core.ts). */
  core: typeof import('../../data/actions/core')
  f3: typeof import('../../data/actions/f3')
  f4: typeof import('../../data/actions/f4')
  f5: typeof import('../../data/actions/f5')
  f6: typeof import('../../data/actions/f6')
  /** Cuentas de cobro de proveedor y documentos (lib/data/actions/f7-tienda.ts). */
  f7: typeof import('../../data/actions/f7-tienda')
  /** Acciones públicas y del portal cliente (lib/data/actions/public.ts). */
  publico: typeof import('../../data/actions/public')
  /** Cierra el pool del cliente `db` para que el proceso termine. */
  cerrar: () => Promise<void>
}

/**
 * Apunta el proceso a la base efímera y carga las acciones reales. Llamar una sola vez por proceso.
 * `clienteId`, si se pasa, es la sesión de cliente del portal (obtenerProyectoClienteAction y similares).
 */
export async function prepararAcciones(url: string, opciones: { clienteId?: string } = {}): Promise<AccionesPrueba> {
  verificarUrlSegura(url)
  process.env.DATABASE_URL = url
  // exigirVerificadorValido y otras validaciones consultan la base solo con DATA_IMPL=drizzle.
  process.env.DATA_IMPL = 'drizzle'
  process.env.SESSION_SECRET ??= randomBytes(32).toString('hex')
  const rutaSesion = require.resolve('../../auth/session')
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const sesionReal = require(rutaSesion) as Record<string, unknown>
  const sobreescritura: Record<string, unknown> = { ...sesionReal, requireSesionEmpleado: async () => SESION_PRUEBA }
  if (opciones.clienteId) sobreescritura.requireSesionCliente = async () => opciones.clienteId ?? null
  require.cache[rutaSesion]!.exports = sobreescritura

  const dbClient = await import('../client')
  // Guarda: lib/db/client.ts carga .env.local con dotenv. Si por cualquier motivo el cliente conectó a otro host
  // distinto del de la base efímera, se aborta antes de escribir nada.
  const hostEsperado = new URL(url).hostname
  const hostsCliente = (dbClient.client as unknown as { options: { host: string[] } }).options.host
  if (!hostsCliente.includes(hostEsperado)) {
    throw new Error(`ABORTADO: el cliente de BD conecta a ${hostsCliente.join(',')} y no a la base efímera (${hostEsperado}).`)
  }
  const core = await import('../../data/actions/core')
  const f3 = await import('../../data/actions/f3')
  const f4 = await import('../../data/actions/f4')
  const f5 = await import('../../data/actions/f5')
  const f6 = await import('../../data/actions/f6')
  const f7 = await import('../../data/actions/f7-tienda')
  const publico = await import('../../data/actions/public')
  return { core, f3, f4, f5, f6, f7, publico, cerrar: () => dbClient.client.end() }
}
