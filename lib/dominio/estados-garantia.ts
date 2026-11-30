// Estados de un caso de garantía. Etiquetas y tonos compartidos por el ERP y por la cuenta del cliente.

export const ESTADOS_GARANTIA = ['reportado', 'diagnosticado', 'en_reparacion', 'resuelto', 'cerrado'] as const

export type EstadoGarantiaDominio = (typeof ESTADOS_GARANTIA)[number]

export const ETIQUETA_ESTADO_GARANTIA: Record<EstadoGarantiaDominio, string> = {
  reportado: 'Reportado',
  diagnosticado: 'Diagnosticado',
  en_reparacion: 'En reparación',
  resuelto: 'Resuelto',
  cerrado: 'Cerrado',
}

export const TONO_ESTADO_GARANTIA: Record<EstadoGarantiaDominio, 'neutral' | 'info' | 'warning' | 'danger'> = {
  reportado: 'warning',
  diagnosticado: 'info',
  en_reparacion: 'warning',
  resuelto: 'info',
  cerrado: 'neutral',
}
