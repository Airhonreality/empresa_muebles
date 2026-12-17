// Prueba de equivalencia (WS-H, deuda técnica cero): fija los valores de las constantes de dominio
// extraídas de las pantallas. Los valores esperados se copiaron del código ORIGINAL (antes de
// mover las constantes a lib/dominio/). No cambiarlos para "hacer pasar" un cambio: si cambian,
// es una regresión visible.
import assert from 'node:assert/strict'
import { ETIQUETA_TIPO_PROYECTO, TIPOS_PROYECTO_EDITABLES, opcionesTipoProyectoEditable } from './tipos-proyecto-cotizador'
import {
  ETIQUETA_ESTADO_PROYECTO_CUENTA,
  ETIQUETA_ESTADO_PROYECTO_ERP,
  ESTADOS_PROYECTO_CUENTA,
  TONO_ESTADO_PROYECTO_CUENTA,
} from './estados-proyecto'
import { ESTADOS_GARANTIA, ETIQUETA_ESTADO_GARANTIA, TONO_ESTADO_GARANTIA } from './estados-garantia'
import { ESTADOS_MODULO, ETIQUETA_ESTADO_MODULO, ETIQUETA_ESTADO_INSTALACION } from './estados-taller'
import { ETIQUETA_ESTADO_HERRAMIENTA } from './estados-herramientas'
import { TIPOS_PROYECTO } from '../catalogos/tipos-proyecto'

// Tipo de proyecto del cotizador: el selector de edición tenía este orden y estas etiquetas.
assert.deepEqual(opcionesTipoProyectoEditable(), [
  { codigo: 'personalizado', label: 'Proyecto a medida' },
  { codigo: 'producto_fijo', label: 'Producto fijo' },
])
assert.deepEqual(TIPOS_PROYECTO_EDITABLES, ['personalizado', 'producto_fijo'])
assert.deepEqual(ETIQUETA_TIPO_PROYECTO, {
  producto_fijo: 'Producto fijo',
  proyecto_a_medida: 'Proyecto a medida',
  personalizado: 'Proyecto a medida',
  servicio_tecnico: 'Servicio técnico',
})

// El tipo de ficha de portafolio NO es el del cotizador: la lista compartida no cambió.
assert.deepEqual([...TIPOS_PROYECTO], ['Residencial', 'Comercial', 'Oficina', 'Hotel', 'Otro'])

// Estados de proyecto, pipeline ERP (comercial, clientes, cabecera del cotizador).
assert.deepEqual(ETIQUETA_ESTADO_PROYECTO_ERP, {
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
})

// Estados de proyecto, vista de cuenta del cliente: 19 códigos, mismas etiquetas y tonos.
assert.equal(ESTADOS_PROYECTO_CUENTA.length, 19)
assert.deepEqual(ETIQUETA_ESTADO_PROYECTO_CUENTA, {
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
})
assert.deepEqual(TONO_ESTADO_PROYECTO_CUENTA, {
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
})

// Garantía: orden de la lista y etiquetas/tonos (ERP y cuenta).
assert.deepEqual([...ESTADOS_GARANTIA], ['reportado', 'diagnosticado', 'en_reparacion', 'resuelto', 'cerrado'])
assert.deepEqual(ETIQUETA_ESTADO_GARANTIA, {
  reportado: 'Reportado',
  diagnosticado: 'Diagnosticado',
  en_reparacion: 'En reparación',
  resuelto: 'Resuelto',
  cerrado: 'Cerrado',
})
assert.deepEqual(TONO_ESTADO_GARANTIA, {
  reportado: 'warning',
  diagnosticado: 'info',
  en_reparacion: 'warning',
  resuelto: 'info',
  cerrado: 'neutral',
})

// Taller: orden de módulos, etiquetas de módulo e instalación.
assert.deepEqual([...ESTADOS_MODULO], ['por_armar', 'en_armado', 'armado', 'en_calidad'])
assert.deepEqual(ETIQUETA_ESTADO_MODULO, {
  por_armar: 'Por armar',
  en_armado: 'En armado',
  armado: 'Armado',
  en_calidad: 'En calidad',
})
assert.deepEqual(ETIQUETA_ESTADO_INSTALACION, {
  programada: 'Programada',
  en_curso: 'En curso',
  instalada: 'Instalada',
  fallida: 'Fallida',
})

// Herramientas: etiquetas de estado operativo.
assert.deepEqual(ETIQUETA_ESTADO_HERRAMIENTA, {
  operativa: 'Operativa',
  reparacion: 'En reparación',
  fuera_servicio: 'Fuera de servicio',
  necesita_reposicion: 'Necesita reposición',
})

console.log('dominio.test.ts: OK')
