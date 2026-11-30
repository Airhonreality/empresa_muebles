// Estados de módulo en taller/calidad y de instalación. Etiquetas compartidas entre el tablero
// de taller, calidad y la ficha de proyecto.

export const ESTADOS_MODULO = ['por_armar', 'en_armado', 'armado', 'en_calidad'] as const

export type EstadoModuloDominio = (typeof ESTADOS_MODULO)[number]

export const ETIQUETA_ESTADO_MODULO: Record<EstadoModuloDominio, string> = {
  por_armar: 'Por armar',
  en_armado: 'En armado',
  armado: 'Armado',
  en_calidad: 'En calidad',
}

export const ETIQUETA_ESTADO_INSTALACION: Record<'programada' | 'en_curso' | 'instalada' | 'fallida', string> = {
  programada: 'Programada',
  en_curso: 'En curso',
  instalada: 'Instalada',
  fallida: 'Fallida',
}
