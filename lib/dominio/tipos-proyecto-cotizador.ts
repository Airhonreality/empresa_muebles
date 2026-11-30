// Tipo de proyecto del cotizador (columna tipo_proyecto de proyectos). NO es el tipo de ficha
// de portafolio (Residencial/Comercial/...), que vive en lib/catalogos/tipos-proyecto.ts.
// Valores guardados tal cual; las etiquetas son las que ya veía el usuario.

// Códigos que el usuario puede elegir al editar un proyecto, en el orden del formulario.
export const TIPOS_PROYECTO_EDITABLES = ['personalizado', 'producto_fijo'] as const

// Etiquetas de todos los códigos conocidos en las vistas ERP y del cotizador.
export const ETIQUETA_TIPO_PROYECTO: Record<string, string> = {
  producto_fijo: 'Producto fijo',
  proyecto_a_medida: 'Proyecto a medida',
  personalizado: 'Proyecto a medida',
  servicio_tecnico: 'Servicio técnico',
}

// Forma `{codigo, label}` que consume el selector de tipo de proyecto, derivada de la lista editable.
export function opcionesTipoProyectoEditable(): { codigo: string; label: string }[] {
  return TIPOS_PROYECTO_EDITABLES.map((codigo) => ({ codigo, label: ETIQUETA_TIPO_PROYECTO[codigo] }))
}
