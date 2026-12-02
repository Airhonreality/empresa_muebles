import type { CatalogoEspacioArquitectonico, EspacioVariante, Portafolio, Proyecto } from '../contracts'

// Snapshot de lectura de las pantallas ERP de portafolio (lecturas-portafolio.ts).
export interface PortafolioSnapshot {
  portafolio: Portafolio[]
  proyectos: Proyecto[]
  espacios: EspacioVariante[]
  catalogosEspacios: CatalogoEspacioArquitectonico[]
}
