import type { Cliente, Proyecto } from '../contracts'
import type { UltimaVersionLista } from '@/lib/propuesta/ultima-version-lista'

export interface CotizadorListaSnapshot {
  proyectos: Proyecto[]
  clientes: Cliente[]
  /** proyectoId -> última versión publicada. Ausente = el proyecto nunca publicó. */
  ultimasVersiones: Record<string, UltimaVersionLista>
  /** Valor crudo del parámetro `transiciones_proyecto` (JSON). Null = no existe; el cliente cae al default. */
  transicionesProyecto: string | null
}

export const COTIZADOR_LISTA_VACIO: CotizadorListaSnapshot = {
  proyectos: [],
  clientes: [],
  ultimasVersiones: {},
  transicionesProyecto: null,
}
