// lib/ops/procedencia.ts
// Procedencia de ids (plan MCP axiomático §3.2; decisión D-H). Un id solo puede usarse en una escritura si
// una búsqueda del MISMO usuario lo devolvió dentro de los últimos 60 minutos. Se guarda en la tabla propia
// procedencia_asistente, separada de la auditoría.
import { z } from 'zod'
import { EntradaInvalida, ProcedenciaInvalida } from './errores'
import type { Ejecutor } from './repositorio'

/** Minutos de vida de una fila de procedencia. */
export const MINUTOS_PROCEDENCIA = 60

/**
 * Campo de la entrada de una escritura que lleva el id de cada tipo consumido. Convención única:
 * `consume: ['clientes']` significa que la entrada trae `clienteId`, y ese id debe venir de una búsqueda.
 */
export const CAMPO_DE_TIPO: Readonly<Record<string, string>> = {
  clientes: 'clienteId',
  productos: 'productoId',
  cotizaciones: 'cotizacionId',
  cuentas: 'cuentaId',
}

export interface FilaProcedenciaNueva {
  usuarioId: string
  tipo: string
  valor: string
  creadoEn: Date
  venceEn: Date
}

export interface RepositorioProcedenciaOps {
  insertar(ex: Ejecutor, filas: readonly FilaProcedenciaNueva[]): Promise<void>
  /** true si hay una fila del mismo usuario, tipo y valor con vence_en posterior a `ahora`. */
  vigente(ex: Ejecutor, usuarioId: string, tipo: string, valor: string, ahora: Date): Promise<boolean>
}

export interface DepsProcedencia {
  repo: RepositorioProcedenciaOps
  ex: Ejecutor
  ahora: () => Date
}

const UUID = z.uuid()

/** Registra que `valor` (de tipo `tipo`) lo devolvió una lectura del usuario. Vence a los 60 minutos. */
export async function registrarProduccion(usuarioId: string, tipo: string, valor: string, deps: DepsProcedencia): Promise<void> {
  if (!UUID.safeParse(valor).success) throw new EntradaInvalida(`La procedencia de ${tipo} debe ser un id uuid.`)
  const creadoEn = deps.ahora()
  const venceEn = new Date(creadoEn.getTime() + MINUTOS_PROCEDENCIA * 60_000)
  await deps.repo.insertar(deps.ex, [{ usuarioId, tipo, valor, creadoEn, venceEn }])
}

/** Lanza ProcedenciaInvalida si el id no fue producido por una búsqueda vigente de este mismo usuario. */
export async function verificarConsumo(usuarioId: string, tipo: string, valor: string, deps: DepsProcedencia): Promise<void> {
  const vigente = UUID.safeParse(valor).success && (await deps.repo.vigente(deps.ex, usuarioId, tipo, valor, deps.ahora()))
  if (!vigente) {
    throw new ProcedenciaInvalida(
      `El ${tipo} indicado no viene de una búsqueda reciente tuya (vigencia de ${MINUTOS_PROCEDENCIA} minutos). Busca de nuevo antes de usarlo.`,
    )
  }
}
