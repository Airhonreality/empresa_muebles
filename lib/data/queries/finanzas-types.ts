import type {
  CuentaCobroProveedor,
  CuentaFinanciera,
  MovimientoFinanciero,
  ObligacionPendiente,
  OrdenCompra,
  Parametro,
  Persona,
  Proyecto,
  Proveedor,
  RegistroGateCaja,
  Cliente,
} from '../contracts'

export type ProyectoLite = Pick<Proyecto, 'id' | 'codigo' | 'nombreProyecto'>
export type ProveedorLite = Pick<Proveedor, 'id' | 'nombre'>
export type ClienteLite = Pick<Cliente, 'id' | 'nombre'>
export type PersonaLite = Pick<Persona, 'id' | 'nombre'>

export interface FinanzasSnapshot {
  cuentas: CuentaFinanciera[]
  movimientos: MovimientoFinanciero[]
  obligaciones: ObligacionPendiente[]
  cuentasCobro: CuentaCobroProveedor[]
  ordenesCompra: OrdenCompra[]
  proveedores: ProveedorLite[]
  proyectos: ProyectoLite[]
  registrosGate: RegistroGateCaja[]
  /** Lote 5: clientes y personas (solo id y nombre) para etiquetar obligaciones; parámetros completos para la pantalla de parámetros. */
  clientes: ClienteLite[]
  personas: PersonaLite[]
  parametros: Parametro[]
}
