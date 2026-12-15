// Filtro de la propuesta pública (D-N1-2, G1/G2, DT-01, DT-02). Lo usan la respuesta pública (lectura)
// y la publicación; el script de regeneración de DT-02 usa la misma función sobre las filas existentes.
// Es puro: no lee base de datos. Las tarifas por hora nunca salen del servidor (DT-01): un snapshot
// antiguo que las trae se convierte a montos de mano de obra con esas mismas tarifas congeladas.

import type { PropuestaPublicaData } from '../data/actions/public'
import { calcularManoObraPropuesta, type MontosManoObra, type TarifasManoObra } from './mano-obra'

// Campos que la propuesta pública NO lleva (ids de personal, ids internos sin uso, notas y correos
// internos del contrato, trazabilidad de plantilla).
export const CAMPOS_INTERNOS_PROYECTO = ['comercialId', 'comercialVendedorId', 'verificadorId', 'clienteId', 'descripcionSemantica', 'fechaEntradaDesarrollo', 'condicionesComerciales'] as const
export const CAMPOS_INTERNOS_CONTRATO = ['proyectoId', 'emailAsunto', 'emailCuerpo', 'holguraDias'] as const
export const CAMPOS_INTERNOS_ESPACIO = ['proyectoId', 'plantillaEspacioId'] as const

/** Forma de un snapshot tal como puede estar guardado: las versiones publicadas antes de DT-01 traen `tarifas`. */
export type SnapshotPublicoLegible = Omit<PropuestaPublicaData, 'manoObra' | 'manoObraPorVariante'> &
  Partial<Pick<PropuestaPublicaData, 'manoObra' | 'manoObraPorVariante'>> & {
    tarifas?: TarifasManoObra
  }

function omitirCampos<T extends object>(obj: T, claves: readonly string[]): T {
  const copia = { ...obj } as Record<string, unknown>
  for (const c of claves) delete copia[c]
  return copia as T
}

export function filtrarSnapshotPublico(p: SnapshotPublicoLegible): PropuestaPublicaData {
  const { tarifas, ...resto } = p
  let manoObra: MontosManoObra | undefined = resto.manoObra
  let manoObraPorVariante: Record<string, MontosManoObra> | undefined = resto.manoObraPorVariante
  if (tarifas) {
    const calculo = calcularManoObraPropuesta(resto.espacios, tarifas)
    manoObra = calculo.manoObra
    manoObraPorVariante = calculo.manoObraPorVariante
  }
  if (!manoObra || !manoObraPorVariante) {
    // Invariante: toda versión guardada trae tarifas (legado) o montos. Sin ninguno no se puede mostrar el total.
    throw new Error('snapshot de propuesta sin tarifas ni montos de mano de obra')
  }
  return {
    ...resto,
    manoObra,
    manoObraPorVariante,
    proyecto: omitirCampos(resto.proyecto, CAMPOS_INTERNOS_PROYECTO),
    espacios: resto.espacios.map((e) => omitirCampos(e, CAMPOS_INTERNOS_ESPACIO)),
    contrato: resto.contrato ? omitirCampos(resto.contrato, CAMPOS_INTERNOS_CONTRATO) : resto.contrato,
  }
}
