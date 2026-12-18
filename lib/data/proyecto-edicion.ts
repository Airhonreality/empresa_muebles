// Reglas de entrada de la cotización (proyecto) que no necesitan base de datos.
//
// Lo usan las Server Actions de lib/data/actions/core.ts y las pruebas puras de este mismo archivo.
// Aquí vive la lista blanca de campos que actualizarProyectoAction puede escribir: es exactamente lo
// que la pantalla edita hoy (EditarProyectoModal y el vínculo de cliente del contrato). Lo que queda
// fuera tiene dueño propio y no se escribe por esta vía:
//   - estado: solo por actualizarEstadoProyectoAction (matriz de transiciones + historial).
//   - montos e IVA (costos, descuento, ajuste, IVA, garantía): solo por actualizarParametrosFinancierosAction
//     (permiso de finanzas + auditoría de montos).
import type { Proyecto } from './contracts'

/** Campos que actualizarProyectoAction acepta. Lista explícita: cualquier otra clave se rechaza. */
export const CAMPOS_EDITABLES_PROYECTO = [
  'nombreProyecto',
  'clienteId',
  'tipoProyecto',
  'direccionObra',
  'descripcionSemantica',
  'diasEntregaEstimados',
] as const

export type CampoEditableProyecto = (typeof CAMPOS_EDITABLES_PROYECTO)[number]

/** Forma de la edición de datos maestros. Es la misma que ya usan la pantalla y los llamadores. */
export type DatosEdicionProyecto = Partial<Pick<Proyecto, CampoEditableProyecto>>

/** Campos de montos e IVA: su escritura pasa por actualizarParametrosFinancierosAction. */
const CAMPOS_FINANCIEROS_PROYECTO: ReadonlySet<string> = new Set([
  'aplicaIva',
  'porcentajeIva',
  'garantiaAnios',
  'costosOperativos',
  'imprevistosInstalacion',
  'descuentoComercial',
  'ajusteArbitrario',
])

/**
 * Deja solo los campos editables y lanza si aparece cualquier otra clave con valor definido.
 * No ignora en silencio: un llamador que mande estado o un descuento se entera del error.
 * Las claves con valor `undefined` se consideran ausentes (JSON no las transporta).
 */
export function filtrarEdicionProyecto(entrada: object): DatosEdicionProyecto {
  const salida: Record<string, unknown> = {}
  for (const [campo, valor] of Object.entries(entrada)) {
    if (valor === undefined) continue
    if (campo === 'estado') {
      throw new Error(
        'actualizarProyectoAction: el estado no se cambia por esta acción. Usá actualizarEstadoProyectoAction (matriz de transiciones).',
      )
    }
    if (CAMPOS_FINANCIEROS_PROYECTO.has(campo)) {
      throw new Error(
        `actualizarProyectoAction: "${campo}" es un monto o impuesto y no se edita por esta acción. Usá actualizarParametrosFinancierosAction.`,
      )
    }
    if (!(CAMPOS_EDITABLES_PROYECTO as readonly string[]).includes(campo)) {
      throw new Error(`actualizarProyectoAction: el campo "${campo}" no es editable desde la cotización.`)
    }
    salida[campo] = valor
  }
  return salida as DatosEdicionProyecto
}

/**
 * La cotización nueva nace siempre en 'activa'. El input de crear ya no lleva estado; se tolera
 * exactamente 'activa' porque hay payloads encolados sin conexión creados antes de este cambio.
 * Cualquier otro estado se rechaza: crear no puede saltarse la matriz.
 */
export function exigirEstadoInicialProyecto(estado: unknown): void {
  if (estado === undefined || estado === 'activa') return
  throw new Error(
    `crearProyectoAction: el estado inicial es siempre "activa". No se acepta "${String(estado)}" al crear; cambiá el estado con actualizarEstadoProyectoAction.`,
  )
}
