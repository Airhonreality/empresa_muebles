// lib/ops/dominios.ts
// Metadatos de cada dominio para el mapa que ve el modelo y para la configuración del asistente (nombre y
// descripción en español). Los dominios salen del registro; esto solo añade el texto.
import { DOMINIO_CATALOGO_IA } from './entidades/catalogo-ia'
import { DOMINIO_SEGUIMIENTO } from './entidades/seguimiento'
import { DOMINIO_PROPUESTAS_IA } from './entidades/propuestas-ia'
import { DOMINIO_OPERACION_IA } from './entidades/operacion-ia'
import { DOMINIO_CONTRATO } from './entidades/contrato'
import { DOMINIO_FICHA } from './entidades/ficha'
import { DOMINIO_EQUIPO_CATALOGOS } from './entidades/equipo-catalogos'
import { DOMINIO_LECTURAS_IA } from './entidades/lecturas-ia'
import { DOMINIO_ARCHIVOS } from './entidades/archivos'

export const DESCRIPCION_DOMINIOS: Record<string, { nombre: string; descripcion: string }> = {
  cotizacion: { nombre: 'Cotizaciones', descripcion: 'Buscar y consultar cotizaciones; crear una cotización completa (requiere confirmación).' },
  finanzas: { nombre: 'Finanzas', descripcion: 'Cuentas y saldos; registrar una entrada o salida de dinero (requiere confirmación).' },
  ayuda: { nombre: 'Procedimientos', descripcion: 'Procedimientos de la empresa: cómo se hacen las cosas.' },
  propuestas: { nombre: 'Propuestas', descripcion: 'Ver tus propuestas pendientes de confirmación.' },
  qa: { nombre: 'Pruebas QA', descripcion: 'Listar y borrar datos de prueba (nombre con marca QA-IA-). Nada más se borra.' },
  // Dominios de las áreas integradas: su descripción vive junto a sus operaciones (una sola fuente).
  ...Object.fromEntries(DOMINIO_CATALOGO_IA.map((d) => [d.dominio, { nombre: d.nombre, descripcion: d.descripcion }])),
  seguimiento: { nombre: DOMINIO_SEGUIMIENTO.nombre, descripcion: DOMINIO_SEGUIMIENTO.descripcion },
  ...DOMINIO_PROPUESTAS_IA,
  ...DOMINIO_OPERACION_IA,
  contrato: { nombre: DOMINIO_CONTRATO.nombre, descripcion: DOMINIO_CONTRATO.descripcion },
  ficha: { nombre: DOMINIO_FICHA.nombre, descripcion: DOMINIO_FICHA.descripcion },
  ...DOMINIO_EQUIPO_CATALOGOS,
  lecturas: { nombre: DOMINIO_LECTURAS_IA.nombre, descripcion: DOMINIO_LECTURAS_IA.descripcion },
  ...DOMINIO_ARCHIVOS,
}

export interface DominioCatalogo {
  dominio: string
  nombre: string
  descripcion: string
}
