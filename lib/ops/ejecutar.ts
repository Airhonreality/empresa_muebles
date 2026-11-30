// lib/ops/ejecutar.ts
// Entrada única del núcleo: ejecutar(nombre, entrada, opciones, deps). Es el orden de comprobación de
// cualquier operación, desde cualquier superficie:
//   1. existe y está declarada para la superficie y dentro del alcance de dominios (si no, NoEncontrado)
//   2. hay sesión (NoAutenticado) y el rol tiene el permiso (NoAutorizado)
//   3. la entrada cumple su esquema (EntradaInvalida) — antes de tocar nada
//   4. lectura: ejecuta y registra la procedencia de lo que produce
//      escritura: verifica la procedencia de lo que consume, y solo entonces propone
import { z } from 'zod'
import type { SesionEmpleado } from '../auth/session'
import { tienePermiso, type Superficie } from './autorizar'
import { buscarOperacion, dentroDeAlcance, OPERACIONES } from './registro'
import type { ContextoLectura, OperacionDefinida } from './definir'
import { ConfiguracionInvalida, EntradaInvalida, NoAutenticado, NoAutorizado, NoEncontrado } from './errores'
import { CAMPO_DE_TIPO, registrarProduccion, verificarConsumo, type RepositorioProcedenciaOps } from './procedencia'
import { proponer, type DepsEscrituras, type RepositorioPropuestasOps } from './escrituras'
import type { Ejecutor } from './repositorio'

export interface OpcionesEjecutar {
  sesion: SesionEmpleado | null
  superficie: Superficie
  /** Obligatoria para escrituras: la propuesta se guarda dentro de esta conversación. */
  conversacionId?: string
  /** Alcance por dominio (token MCP, D-G). null o ausente = sin restricción adicional. */
  dominiosPermitidos?: readonly string[] | null
}

export interface DepsOps {
  operaciones?: readonly OperacionDefinida[]
  ex: Ejecutor
  transaccion: DepsEscrituras['transaccion']
  ahora: () => Date
  propuestas: RepositorioPropuestasOps
  procedencia: RepositorioProcedenciaOps
}

export type ResultadoEjecutar =
  | { tipo: 'lectura'; salida: unknown }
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
  if (!op || !dentroDeAlcance(op, opciones.dominiosPermitidos) || !op.superficies.includes(opciones.superficie)) {
    throw new NoEncontrado(`Operación no disponible: ${nombre}`)
  }
  const sesion = opciones.sesion
  if (!sesion) throw new NoAutenticado()
  if (!tienePermiso(sesion, op.permiso)) throw new NoAutorizado(op.permiso)

  const entrada = op.entrada.safeParse(entradaCruda)
  if (!entrada.success) throw new EntradaInvalida(mensajeDeEntrada(entrada.error))

  const procedencia = { repo: deps.procedencia, ex: deps.ex, ahora: deps.ahora }

  if (op.tipo === 'lectura') {
    const ctx: ContextoLectura = {
      usuario: sesion,
      producir: async (tipo, valor) => {
        if (!op.produce?.includes(tipo)) {
          throw new ConfiguracionInvalida(`Operación "${op.nombre}" produce "${tipo}" sin declararlo en produce`)
        }
        await registrarProduccion(sesion.usuarioId, tipo, valor, procedencia)
      },
    }
    const salida = await op.ejecutar(entrada.data, ctx)
    const valida = op.salida.safeParse(salida)
    if (!valida.success) throw new ConfiguracionInvalida(`Operación "${op.nombre}": la salida no cumple su esquema`)
    return { tipo: 'lectura', salida: valida.data }
  }

  // Escritura: primero la procedencia de todo lo que consume; si falla, no se propone nada.
  for (const tipo of op.consume ?? []) {
    const campo = CAMPO_DE_TIPO[tipo]
    const valor = (entrada.data as Record<string, unknown>)[campo]
    await verificarConsumo(sesion.usuarioId, tipo, typeof valor === 'string' ? valor : '', procedencia)
  }
  if (!opciones.conversacionId) throw new ConfiguracionInvalida(`La escritura "${op.nombre}" necesita una conversación para su propuesta`)
  const propuesta = await proponer(op, entrada.data, { usuario: sesion, conversacionId: opciones.conversacionId }, {
    repo: deps.propuestas,
    ex: deps.ex,
    transaccion: deps.transaccion,
    ahora: deps.ahora,
    operaciones: ops,
  })
  return { tipo: 'escritura', ...propuesta }
}
