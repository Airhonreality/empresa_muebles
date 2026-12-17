// Estados de proyecto y sus etiquetas por vista. Un mismo código puede mostrarse con otra
// etiqueta según la vista (p. ej. `activa` es "Lead" en el ERP y "Activa" en la cuenta del
// cliente); por eso hay un mapa por vista. Valores visibles idénticos a los originales.

// Pipeline del ERP: comercial, ficha de cliente y cabecera del cotizador.
export const ETIQUETA_ESTADO_PROYECTO_ERP: Record<string, string> = {
  activa: 'Lead',
  enviada: 'Propuesta',
  negociacion: 'En Negociación',
  en_contrato: 'En Contrato',
  retoma: 'Retoma de Medidas',
  pre_produccion: 'Pre-Producción',
  desarrollo: 'Desarrollo',
  produccion: 'Producción',
  entregado: 'Entregado',
  perdida: 'Perdida',
  cancelada: 'Cancelada',
}

// Vista del cliente (cuenta): listado de proyectos y detalle.
export const ESTADOS_PROYECTO_CUENTA = [
  'borrador', 'en_revision', 'cotizado', 'negociacion', 'en_contrato', 'desarrollo',
  'aprobado_compras', 'armado', 'verificado', 'en_instalacion', 'instalado', 'entregado',
  'perdida', 'cancelada', 'activa', 'enviada', 'pre_produccion', 'produccion', 'retoma',
] as const

export type EstadoProyectoCuenta = (typeof ESTADOS_PROYECTO_CUENTA)[number]

export const ETIQUETA_ESTADO_PROYECTO_CUENTA: Record<EstadoProyectoCuenta, string> = {
  borrador: 'Borrador',
  en_revision: 'En revisión',
  cotizado: 'En diseño',
  negociacion: 'Negociación',
  en_contrato: 'En contrato',
  desarrollo: 'Desarrollo',
  aprobado_compras: 'Aprobado compras',
  armado: 'En taller',
  verificado: 'Verificado',
  en_instalacion: 'En instalación',
  instalado: 'Instalado',
  entregado: 'Entregado',
  perdida: 'Perdida',
  cancelada: 'Cancelada',
  activa: 'Activa',
  enviada: 'Enviada',
  pre_produccion: 'Pre-producción',
  produccion: 'Producción',
  retoma: 'Retoma',
}

export const TONO_ESTADO_PROYECTO_CUENTA: Record<EstadoProyectoCuenta, 'neutral' | 'info' | 'warning' | 'danger'> = {
  borrador: 'neutral',
  en_revision: 'neutral',
  cotizado: 'info',
  negociacion: 'info',
  en_contrato: 'info',
  desarrollo: 'info',
  aprobado_compras: 'info',
  armado: 'warning',
  verificado: 'warning',
  en_instalacion: 'warning',
  instalado: 'info',
  entregado: 'info',
  perdida: 'danger',
  cancelada: 'danger',
  activa: 'info',
  enviada: 'info',
  pre_produccion: 'info',
  produccion: 'warning',
  retoma: 'warning',
}
