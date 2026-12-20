// lib/ops/registro.ts
// Lista única de operaciones, agrupada por dominio. Las funciones reciben la lista para que las pruebas
// usen un registro propio; la producción usa OPERACIONES. Se llena operación por operación en M2.
import type { SesionEmpleado } from '../auth/session'
import { puedeEjecutar, type Superficie } from './autorizar'
import { ConfiguracionInvalida } from './errores'
import type { OperacionDefinida } from './definir'
import { cargarDocumentosDe } from '../asistente/conocimiento'
import { DOCUMENTOS_CONOCIMIENTO, INDICE_CONOCIMIENTO } from '../asistente/conocimiento-generado'
import { catalogoEspacios, catalogoProductosBuscar } from './entidades/catalogo'
import { cotizacionBuscar, cotizacionConsultar, cotizacionCrearCompleta } from './entidades/cotizacion'
import { finanzasCuentas, finanzasMovimientoRegistrar } from './entidades/finanzas'
import { finanzasLoteMovimientos } from './entidades/finanzas-lote'
import { ayudaProcedimiento } from './entidades/ayuda'
import { propuestasCancelar, propuestasConfirmar, propuestasListar } from './entidades/propuestas'
import { clientesBuscar, clientesConsultar, clientesCrear } from './entidades/clientes'
import { proveedoresBuscar, proveedoresConsultar, proveedoresCrear } from './entidades/proveedores'
import { catalogoProductoCrear } from './entidades/productos'
import { qaClienteBorrar, qaCotizacionBorrar, qaListar } from './entidades/qa'
import { OPERACIONES_CATALOGO_IA } from './entidades/catalogo-ia'
import { OPERACIONES_SEGUIMIENTO } from './entidades/seguimiento'
import { OPERACIONES_PROPUESTAS_IA } from './entidades/propuestas-ia'
import { OPERACIONES_OPERACION_IA } from './entidades/operacion-ia'
import { OPERACIONES_FINANZAS_IA } from './entidades/finanzas-ia'
import { OPERACIONES_CONTRATO } from './entidades/contrato'
import { OPERACIONES_FICHA } from './entidades/ficha'
import { OPERACIONES_EQUIPO_CATALOGOS } from './entidades/equipo-catalogos'
import { OPERACIONES_LECTURAS_IA } from './entidades/lecturas-ia'
import { OPERACIONES_ARCHIVOS } from './entidades/archivos'

/** Registro de producción (M2): operaciones portadas del asistente. Cada una pasó su equivalencia (ver evidencia M2). */
export const OPERACIONES: readonly OperacionDefinida[] = Object.freeze([
  clientesBuscar,
  clientesCrear,
  clientesConsultar,
  proveedoresBuscar,
  proveedoresCrear,
  proveedoresConsultar,
  catalogoProductoCrear,
  catalogoEspacios,
  catalogoProductosBuscar,
  cotizacionBuscar,
  cotizacionConsultar,
  cotizacionCrearCompleta,
  finanzasCuentas,
  finanzasMovimientoRegistrar,
  finanzasLoteMovimientos,
  ...ayudaProcedimiento(cargarDocumentosDe(DOCUMENTOS_CONOCIMIENTO), INDICE_CONOCIMIENTO),
  propuestasListar,
  propuestasConfirmar,
  propuestasCancelar,
  qaListar,
  qaCotizacionBorrar,
  qaClienteBorrar,
  ...OPERACIONES_CATALOGO_IA,
  ...OPERACIONES_SEGUIMIENTO,
  ...OPERACIONES_PROPUESTAS_IA,
  ...OPERACIONES_OPERACION_IA,
  ...OPERACIONES_FINANZAS_IA,
  ...OPERACIONES_CONTRATO,
  ...OPERACIONES_FICHA,
  ...OPERACIONES_EQUIPO_CATALOGOS,
  ...OPERACIONES_LECTURAS_IA,
  ...OPERACIONES_ARCHIVOS,
])

/** Valida que no haya nombres repetidos y devuelve la lista congelada. */
export function crearRegistro(ops: readonly OperacionDefinida[]): readonly OperacionDefinida[] {
  const nombres = new Set<string>()
  for (const op of ops) {
    if (nombres.has(op.nombre)) throw new ConfiguracionInvalida(`Operación duplicada en el registro: ${op.nombre}`)
    nombres.add(op.nombre)
  }
  return Object.freeze([...ops])
}

export function buscarOperacion(nombre: string, ops: readonly OperacionDefinida[] = OPERACIONES): OperacionDefinida | null {
  return ops.find((o) => o.nombre === nombre) ?? null
}

/** Operaciones de un dominio que la sesión puede ejecutar desde una superficie (permiso y superficie). */
export function operacionesDeDominio(
  dominio: string,
  sesion: SesionEmpleado | null,
  superficie: Superficie,
  ops: readonly OperacionDefinida[] = OPERACIONES,
): OperacionDefinida[] {
  return ops.filter((o) => o.dominio === dominio && puedeEjecutar(sesion, o, superficie))
}

