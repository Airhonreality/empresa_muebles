// Estados operativos de herramientas (taller).

export const ETIQUETA_ESTADO_HERRAMIENTA: Record<'operativa' | 'reparacion' | 'fuera_servicio' | 'necesita_reposicion', string> = {
  operativa: 'Operativa',
  reparacion: 'En reparación',
  fuera_servicio: 'Fuera de servicio',
  necesita_reposicion: 'Necesita reposición',
}
