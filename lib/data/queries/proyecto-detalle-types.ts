import type { BomMaterial, CitacionCalidad, Modulo, Proyecto, Reproceso, SchemaProyecto, Verificacion } from '../contracts'

// Snapshots por proyecto de las pantallas de calidad y desarrollo (lecturas-proyecto-detalle.ts).
export interface CalidadSnapshot {
  proyecto: Proyecto | null
  citaciones: CitacionCalidad[]
  modulos: Modulo[]
  verificaciones: Verificacion[]
  reprocesos: Reproceso[]
}

export interface DesarrolloSnapshot {
  proyecto: Proyecto | null
  schemas: SchemaProyecto[]
  verificaciones: Verificacion[]
  bom: BomMaterial[]
}
