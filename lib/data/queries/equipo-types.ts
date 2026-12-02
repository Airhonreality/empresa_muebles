import type { ObligacionPendiente, Persona, PersonaRol, Proyecto } from '../contracts'

// Snapshot de lectura de las pantallas ERP de equipo (lecturas-equipo.ts).
export interface EquipoSnapshot {
  personas: Persona[]
  personasRoles: PersonaRol[]
  proyectos: Proyecto[]
  obligacionesPendientes: ObligacionPendiente[]
}
