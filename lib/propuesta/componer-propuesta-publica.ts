// H-4 (decisión del director, opción 1): la lectura de la versión y la hidratación van separadas.
//
//   - leerVersionPublica(proyectoId, version?)  → snapshot publicado (lib/data/actions/public.ts).
//   - hidratarClientePropuesta({ proyectoId })  → lo que se rehidrata desde la base por id (cliente,
//                                                  acabados, contenedores descriptivos).
//   - componerPropuestaPublica(snapshot, h)     → esta función: une ambos y aplica el filtro G2.
//
// Sin 'use server': es una función pura, no una acción. Mantiene la misma lógica que tenía
// hidratarClienteSinFiltrar + quitarCamposInternos, pero sin consultar la base.

import type { PropuestaPublicaData } from '@/lib/data/actions/public'
import { aplicarContenedoresAEspacios, aplicarContenedoresAGrupos, normalizarDescripcion } from '@/lib/data/contenedores'
import type { ContenedorDescriptivo } from '@/lib/data/contracts'
import { filtrarSnapshotPublico } from '@/lib/propuesta/snapshot-publico'
import type { CondicionesComercialesPropuesta } from '@/lib/propuesta/condiciones-comerciales'

export interface HidratacionPropuesta {
  /** Cliente leído del proyecto en base (G2). Nunca viene del snapshot. */
  cliente: PropuestaPublicaData['cliente']
  /**
   * Garantía, plazo y medios de pago resueltos en vivo (contrato > proyecto > parámetros > código).
   * Solo se usan si el snapshot NO trae su propio bloque `condiciones`: versiones publicadas antes de
   * que el bloque se congelara. Las versiones nuevas siempre sirven el bloque del snapshot.
   */
  condiciones: CondicionesComercialesPropuesta
  /** Acabados por espacio leídos de base. Solo se usan si el snapshot no los trae (snapshots antiguos). */
  acabadosPorEspacio: PropuestaPublicaData['acabadosPorEspacio']
  /** Contenedores descriptivos de los espacios del proyecto. `null` cuando la base no es drizzle. */
  contenedoresEspacios: ContenedorDescriptivo[] | null
  /** Contenedores descriptivos de los grupos de ítems del proyecto. `null` cuando la base no es drizzle. */
  contenedoresGrupos: ContenedorDescriptivo[] | null
}

export function componerPropuestaPublica(
  snapshot: PropuestaPublicaData | null,
  hidratacion: HidratacionPropuesta,
): PropuestaPublicaData | null {
  if (!snapshot) return null

  let espacios: PropuestaPublicaData['espacios'] = snapshot.espacios
  let gruposItem: NonNullable<PropuestaPublicaData['gruposItem']> = snapshot.gruposItem ?? []
  if (hidratacion.contenedoresEspacios) {
    espacios = aplicarContenedoresAEspacios(espacios, hidratacion.contenedoresEspacios) as unknown as PropuestaPublicaData['espacios']
  }
  if (hidratacion.contenedoresGrupos) {
    gruposItem = aplicarContenedoresAGrupos(gruposItem, hidratacion.contenedoresGrupos) as unknown as typeof gruposItem
  }

  const compuesta: PropuestaPublicaData = {
    ...snapshot,
    cliente: hidratacion.cliente,
    condiciones: snapshot.condiciones ?? hidratacion.condiciones,
    acabadosPorEspacio: snapshot.acabadosPorEspacio ?? hidratacion.acabadosPorEspacio,
    // Markdown: se normaliza solo para la propuesta (pantalla y PDF), igual que antes.
    espacios: espacios.map((e) => ({ ...e, descripcion: normalizarDescripcion(e.descripcion) })),
    gruposItem: gruposItem.map((g) => ({ ...g, descripcion: normalizarDescripcion(g.descripcion) })),
  }
  return filtrarSnapshotPublico(compuesta)
}
