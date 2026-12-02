import type { Herramienta, OrdenCompra, Proveedor } from '../contracts'

// Snapshot de lectura de la pantalla ERP de herramientas (lecturas-herramientas.ts).
export interface HerramientasSnapshot {
  herramientas: Herramienta[]
  proveedores: Proveedor[]
  ordenesCompra: OrdenCompra[]
}
