import type { CasoGarantia, Cliente, Instalacion, Modulo, Proyecto } from '../contracts'

// Snapshot de lectura de la pantalla ERP de taller (lecturas-taller.ts).
export interface TallerSnapshot {
  proyectos: Proyecto[]
  clientes: Cliente[]
  modulos: Modulo[]
  instalaciones: Instalacion[]
  casosGarantia: CasoGarantia[]
}
