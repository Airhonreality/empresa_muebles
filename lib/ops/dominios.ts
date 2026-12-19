// lib/ops/dominios.ts
// Metadatos de cada dominio para el mapa que ve el modelo y para la configuración del asistente (nombre y
// descripción en español). Los dominios salen del registro; esto solo añade el texto.
export const DESCRIPCION_DOMINIOS: Record<string, { nombre: string; descripcion: string }> = {
  clientes: { nombre: 'Clientes', descripcion: 'Buscar clientes; crear un cliente nuevo (requiere confirmación).' },
  catalogo: { nombre: 'Catálogo', descripcion: 'Tipos de espacio y productos del catálogo con precio público.' },
  cotizacion: { nombre: 'Cotizaciones', descripcion: 'Buscar y consultar cotizaciones; crear una cotización completa (requiere confirmación).' },
  finanzas: { nombre: 'Finanzas', descripcion: 'Cuentas y saldos; registrar una entrada o salida de dinero (requiere confirmación).' },
  ayuda: { nombre: 'Procedimientos', descripcion: 'Procedimientos de la empresa: cómo se hacen las cosas.' },
  propuestas: { nombre: 'Propuestas', descripcion: 'Ver tus propuestas pendientes de confirmación.' },
  qa: { nombre: 'Pruebas QA', descripcion: 'Listar y borrar datos de prueba (nombre con marca QA-IA-). Nada más se borra.' },
}

export interface DominioCatalogo {
  dominio: string
  nombre: string
  descripcion: string
}
