import type { Cliente, Proyecto, TransicionesProyecto } from '../contracts'

// Snapshot de lectura del tablero comercial (lecturas-comercial.ts). Espacios e ítems llevan solo los
// campos que usa el conteo de cada tarjeta.
export interface ComercialSnapshot {
  proyectos: Proyecto[]
  clientes: Cliente[]
  espacios: { id: string; proyectoId: string; activa: boolean }[]
  items: { varianteId: string; anulado: boolean }[]
  transicionesProyecto: TransicionesProyecto
}
