import type {
  ActaEntrega,
  CitacionCalidad,
  Cliente,
  Cronograma,
  CronogramaEtapa,
  CheckProduccion,
  ComunicacionProgreso,
  CuentaFinanciera,
  DesfaseCronograma,
  DocumentoProyecto,
  EspacioArtefacto,
  EspacioVariante,
  Instalacion,
  ItemVariante,
  Modulo,
  ModuloArtefacto,
  NotaReunion,
  NovedadCritica,
  ObligacionPendiente,
  OrdenCompra,
  ProductoCatalogo,
  Proyecto,
  RecepcionMaterial,
  Reproceso,
  Verificacion,
} from '../contracts'

export interface ProyectoSnapshot {
  proyecto: Proyecto | null
  cliente: Cliente | null
  espacios: EspacioVariante[]
  items: ItemVariante[]
  artefactos: EspacioArtefacto[]
  modulos: Modulo[]
  cronograma: Cronograma | null
  cronogramaEtapas: CronogramaEtapa[]
  desfases: DesfaseCronograma[]
  verificaciones: Verificacion[]
  recepciones: RecepcionMaterial[]
  citaciones: CitacionCalidad[]
  reprocesos: Reproceso[]
  instalaciones: Instalacion[]
  acta: ActaEntrega | null
  obligaciones: ObligacionPendiente[]
  ordenesCompra: OrdenCompra[]
  notas: NotaReunion[]
  modulosArtefactos: ModuloArtefacto[]
  catalogo: ProductoCatalogo[]
  cuentas: CuentaFinanciera[]
  /** Lote 5: checks, novedades, comunicaciones y documentos del proyecto (pantallas de cronograma y documentos). */
  checks: CheckProduccion[]
  novedades: NovedadCritica[]
  comunicaciones: ComunicacionProgreso[]
  documentos: DocumentoProyecto[]
}

export const PROYECTO_VACIO: ProyectoSnapshot = {
  proyecto: null,
  cliente: null,
  espacios: [],
  items: [],
  artefactos: [],
  modulos: [],
  cronograma: null,
  cronogramaEtapas: [],
  desfases: [],
  verificaciones: [],
  recepciones: [],
  citaciones: [],
  reprocesos: [],
  instalaciones: [],
  acta: null,
  obligaciones: [],
  ordenesCompra: [],
  notas: [],
  modulosArtefactos: [],
  catalogo: [],
  cuentas: [],
  checks: [],
  novedades: [],
  comunicaciones: [],
  documentos: [],
}
