import type { ContenedorDescriptivo, ItemVariante } from '@/lib/data'

/** Campos de un ítem que el editor de estancia puede modificar en línea. */
export type CampoItemEditable = 'cantidad' | 'precioUnitario' | 'nombrePersonalizado' | 'esReferencial' | 'fuenteReferencial' | 'grupoReferencial'

export type ActualizarCampoItem = (id: string, field: CampoItemEditable, value: string | boolean) => Promise<void>

export type ActualizarComentarioItem = (id: string, value: string) => Promise<void>

export type ItemDeEstancia = ItemVariante

/** Estado del modal de detalles de un grupo (ContenedorDescriptivo) dentro de la estancia. */
export interface ContenedorModalEstado {
  grupoId: string
  contenedor: ContenedorDescriptivo | null
  cargando: boolean
  error: string | null
}

/** A quién escribe el editor de estancia: una variante de proyecto, o una variante de plantilla del catálogo.
 *  El destino plantilla escribe SOLO con acciones de plantilla (ver EstanciaPlantillaFuente). */
export type DestinoEstancia =
  | { tipo: 'proyecto'; espacioVarianteId: string }
  | { tipo: 'plantilla'; plantillaEspacioId: string; nombreVariante: string }
