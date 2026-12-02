import type { CasoGarantia, CitaGarantia, Cliente, Modulo, OrdenTrabajo, Proyecto } from '../contracts'

// Snapshot de lectura de la pantalla ERP de garantía (lecturas-garantia.ts).
export interface GarantiaSnapshot {
  proyectos: Proyecto[]
  casos: CasoGarantia[]
  citas: CitaGarantia[]
  modulos: Pick<Modulo, 'id' | 'nombre' | 'proyectoId'>[]
  /** Solo las OT de tipo garantía: la pantalla solo cuenta por proyecto. */
  ordenesGarantia: Pick<OrdenTrabajo, 'id' | 'proyectoId'>[]
  /** Solo los clientes referenciados por algún caso. */
  clientes: Pick<Cliente, 'id' | 'nombre'>[]
}
