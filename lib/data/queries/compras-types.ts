import type {
  Banco, BomMaterial, CuentaCobroProveedor, ItemOrdenCompra, ObligacionPendiente, OrdenCompra, ProductoCatalogo,
  Proveedor, ProveedorCuentaBancaria, Proyecto, RegistroGateCaja, RecepcionMaterial, SchemaProyecto, Verificacion,
} from '../contracts'

// Snapshot de lectura de las pantallas ERP de compras y proveedores (lecturas-compras.ts).
export interface ComprasSnapshot {
  ordenesCompra: OrdenCompra[]
  itemsOrdenCompra: ItemOrdenCompra[]
  proveedores: Proveedor[]
  proveedoresCuentasBancarias: ProveedorCuentaBancaria[]
  bancos: Banco[]
  cuentasCobroProveedor: CuentaCobroProveedor[]
  obligacionesPendientes: ObligacionPendiente[]
  registrosGateCaja: RegistroGateCaja[]
  proyectos: Proyecto[]
  productos: ProductoCatalogo[]
  verificaciones: Verificacion[]
  schemas: SchemaProyecto[]
  bom: BomMaterial[]
  recepcionesMaterial: RecepcionMaterial[]
}
