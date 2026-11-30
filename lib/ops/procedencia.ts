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
 * Extrae de la entrada validada de una escritura los ids de cada tipo que consume. Un id ausente cuenta como
 * '' para que la verificación falle (no se consume nada sin procedencia).
 */
export type ExtractorIds = (entrada: Record<string, unknown>) => string[]

const campo = (nombre: string): ExtractorIds => (entrada) => [typeof entrada[nombre] === 'string' ? (entrada[nombre] as string) : '']

/**
 * Tipos de id que las operaciones declaran en `produce` y `consume`. Única fuente: definir() valida contra estas
 * claves y ejecutar() usa estos extractores.
 *  - clientes: entrada.clienteId · cuentas: entrada.cuentaId · proveedores: entrada.proveedorId · cotizaciones: entrada.cotizacionId
 *  - productos: entrada.espacios[].items[].productoId (todas las líneas de la cotización)
 */
export const IDS_CONSUMIDOS: Readonly<Record<string, ExtractorIds>> = {
  clientes: campo('clienteId'),
  cuentas: campo('cuentaId'),
  proveedores: campo('proveedorId'),
  cotizaciones: campo('cotizacionId'),
  productos: (entrada) => {
    const espacios = Array.isArray(entrada.espacios) ? (entrada.espacios as Array<{ items?: unknown }>) : []
    return espacios.flatMap((esp) => {
      const items = Array.isArray(esp.items) ? (esp.items as Array<{ productoId?: unknown }>) : []
      return items.map((it) => (typeof it.productoId === 'string' ? it.productoId : ''))
    })
  },
}

export function esTipoDeProcedencia(tipo: string): boolean {
  return Object.prototype.hasOwnProperty.call(IDS_CONSUMIDOS, tipo)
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
