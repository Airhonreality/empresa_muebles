import type { ItemVariante } from '@/lib/data'

/** Campos de un ítem que el editor de estancia puede modificar en línea. */
export type CampoItemEditable = 'cantidad' | 'precioUnitario' | 'nombrePersonalizado' | 'esReferencial' | 'fuenteReferencial' | 'grupoReferencial'

export type ActualizarCampoItem = (id: string, field: CampoItemEditable, value: string | boolean) => Promise<void>

export type ActualizarComentarioItem = (id: string, value: string) => Promise<void>

export type ItemDeEstancia = ItemVariante
