// lib/ops/ejecutar.ts
// Entrada única del núcleo: ejecutar(nombre, entrada, opciones, deps). Es el orden de comprobación de
// cualquier operación, desde cualquier superficie:
//   1. existe y está declarada para la superficie (si no, NoEncontrado)
//   2. hay sesión (NoAutenticado) y el rol tiene el permiso (NoAutorizado); después, disponible para la sesión (NoEncontrado)
//   3. la entrada cumple su esquema (EntradaInvalida) — antes de tocar nada
//   4. lectura: ejecuta y registra la procedencia de lo que produce
//      acción: ejecuta directo (sin propuesta), con el ciclo de propuestas y la superficie de la llamada
//      escritura: verifica la procedencia de lo que consume, y solo entonces propone
import { z } from 'zod'
import type { SesionEmpleado } from '../auth/session'
import { tienePermiso, type Superficie } from './autorizar'
import { buscarOperacion, OPERACIONES } from './registro'
import type { ContextoAccion, ContextoLectura, OperacionDefinida } from './definir'
import { ConfiguracionInvalida, EntradaInvalida, NoAutenticado, NoAutorizado, NoEncontrado } from './errores'
import { IDS_CONSUMIDOS, registrarProduccion, verificarConsumo, type RepositorioProcedenciaOps } from './procedencia'
import { proponer, type DepsEscrituras, type RepositorioPropuestasOps } from './escrituras'
import type { Ejecutor } from './repositorio'
import type { AlmacenArchivos } from '../archivos/subida'

export interface OpcionesEjecutar {
  sesion: SesionEmpleado | null
  superficie: Superficie
  /** Obligatoria para escrituras: la propuesta se guarda dentro de esta conversación. */
  conversacionId?: string
}

export interface DepsOps {
  operaciones?: readonly OperacionDefinida[]
  ex: Ejecutor
  transaccion: DepsEscrituras['transaccion']
  ahora: () => Date
  propuestas: RepositorioPropuestasOps
  procedencia: RepositorioProcedenciaOps
  /**
   * Almacén de archivos. Sin él, archivos.subir no escribe nada y responde con error de configuración: nunca
   * cae a un destino por defecto.
   */
  archivos?: AlmacenArchivos
}

export type ResultadoEjecutar =
  | { tipo: 'lectura'; salida: unknown }
  | { tipo: 'accion'; salida: unknown }
  | { tipo: 'escritura'; propuestaId: string; resumen: string; venceEn: Date }

function mensajeDeEntrada(error: z.ZodError): string {
  return `Entrada inválida: ${error.issues.map((i) => i.message).join('; ')}`
}

export async function ejecutar(
  nombre: string,
  entradaCruda: unknown,
  opciones: OpcionesEjecutar,
  deps: DepsOps,
): Promise<ResultadoEjecutar> {
  const ops = deps.operaciones ?? OPERACIONES
  const op = buscarOperacion(nombre, ops)
  // Inexistente, fuera de alcance y no declarada para la superficie dan el mismo mensaje.
  if (!op || !op.superficies.includes(opciones.superficie)) {
    throw new NoEncontrado(`Operación no disponible: ${nombre}`)
  }
  const sesion = opciones.sesion
  if (!sesion) throw new NoAutenticado()
  if (!tienePermiso(sesion, op.permiso)) throw new NoAutorizado(op.permiso)
  // Disponible para la sesión (p. ej. hay temas visibles): si no, responde como inexistente.
  if (op.disponible && !op.disponible(sesion)) throw new NoEncontrado(`Operación no disponible: ${nombre}`)

  const esquema = op.entradaPara?.(sesion) ?? op.entrada
  const entrada = esquema.safeParse(entradaCruda)
  if (!entrada.success) throw new EntradaInvalida(mensajeDeEntrada(entrada.error))

  const procedencia = { repo: deps.procedencia, ex: deps.ex, ahora: deps.ahora }

  if (op.tipo === 'lectura' || op.tipo === 'accion') {
    const base: ContextoLectura = {
      usuario: sesion,
      ex: deps.ex,
      ahora: deps.ahora,
      producir: async (tipo, valor) => {
        if (!op.produce?.includes(tipo)) {
          throw new ConfiguracionInvalida(`Operación "${op.nombre}" produce "${tipo}" sin declararlo en produce`)
        }
        await registrarProduccion(sesion.usuarioId, tipo, valor, procedencia)
      },
    }
    const salida =
      op.tipo === 'accion'
        ? await op.ejecutar(entrada.data as never, {
            ...base,
            superficie: opciones.superficie,
            ciclo: { repo: deps.propuestas, procedencia: deps.procedencia, ex: deps.ex, transaccion: deps.transaccion, ahora: deps.ahora, operaciones: ops },
            archivos: deps.archivos,
          } satisfies ContextoAccion)
        : await op.ejecutar(entrada.data as never, base)
    const valida = op.salida.safeParse(salida)
    if (!valida.success) throw new ConfiguracionInvalida(`Operación "${op.nombre}": la salida no cumple su esquema`)
    return { tipo: op.tipo, salida: valida.data }
  }

  // Escritura: primero la procedencia de todo lo que consume; si falla, no se propone nada.
  const datos = entrada.data as Record<string, unknown>
  for (const tipo of op.consume ?? []) {
    for (const valor of IDS_CONSUMIDOS[tipo](datos)) {
      await verificarConsumo(sesion.usuarioId, tipo, valor, procedencia)
    }
  }
  if (!opciones.conversacionId) throw new ConfiguracionInvalida(`La escritura "${op.nombre}" necesita una conversación para su propuesta`)
  const propuesta = await proponer(op, entrada.data, { usuario: sesion, conversacionId: opciones.conversacionId }, {
    repo: deps.propuestas,
    procedencia: deps.procedencia,
    ex: deps.ex,
    transaccion: deps.transaccion,
    ahora: deps.ahora,
    operaciones: ops,
  })
  return { tipo: 'escritura', ...propuesta }
}
