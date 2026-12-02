// Guardado completo de una plantilla de espacio (plantilla + grupos + ítems) como una sola operación.
//
// Antes, PlantillaEditorModal llamaba en secuencia a crearPlantillaEspacioAction (o
// actualizar + resetearContenidoPlantillaAction), luego a crearPlantillaGrupoAction una vez por
// grupo y a crearPlantillaItemAction una vez por ítem. Cada llamada commiteaba por su cuenta, así
// que un fallo a mitad dejaba una plantilla parcial (o, en edición, una plantilla vacía después
// del reset).
//
// Esta función recibe un puerto de repositorio (RepoPlantillas). La acción de servidor la ejecuta
// dentro de db.transaction con un puerto Drizzle atado al `tx` (ver core.ts); las pruebas la
// ejecutan con un puerto en memoria. Las reglas (validación, orden de inserción, orden de grupos
// por profundidad, mapeo de ids temporales) son las mismas que tenían las acciones antiguas.
import { plantillaActualizarSchema, plantillaCrearSchema, plantillaItemCrearSchema } from '../../validacion/cotizador'
import type { PlantillaActualizarInput, PlantillaCrearInput, PlantillaItemCrearInput } from '../../validacion/cotizador'
import { validarEntrada } from '../../validacion/validar'

export type FuenteReferencialPlantilla = 'electrodomestico' | 'obra_civil' | 'servicio_tercero' | 'otro'

/** Campos de la plantilla base, con la misma forma que enviaba el modal a las acciones antiguas. */
export interface DatosPlantillaGuardar {
  nombre: string
  tipoEspacio: string
  descripcion: string | null
  icono: string | null
  orden: number
  activa: boolean
  jornadasDesarrolloTecnico: string
  jornadasEnsamblajeTaller: string
  jornadasInstalacionObra: string
}

export interface GrupoGuardar {
  /** Id temporal del borrador (tmp-...) o id real si el grupo ya existía. */
  id: string
  nombre: string
  padreId: string | null
}

export interface ItemGuardar {
  grupoId: string | null
  nombrePersonalizado: string
  cantidad: string
  precioUnitario: string
  esReferencial: boolean
  fuenteReferencial: FuenteReferencialPlantilla | null
  grupoReferencial: string | null
  orden: number
}

export interface PayloadGuardarPlantilla {
  /** Id de la plantilla existente, o null para crear una nueva. */
  id: string | null
  datos: DatosPlantillaGuardar
  grupos: GrupoGuardar[]
  items: ItemGuardar[]
}

/**
 * Puerto de persistencia. Cada método corresponde a una operación de las acciones antiguas:
 * - crearPlantilla / actualizarPlantilla: crearPlantillaEspacioAction / actualizarPlantillaEspacioAction
 * - vaciarContenido: resetearContenidoPlantillaAction
 * - insertarGrupo: crearPlantillaGrupoAction (orden = cantidad de hermanos existentes)
 * - insertarItem: crearPlantillaItemAction
 */
export interface RepoPlantillas {
  crearPlantilla(datos: PlantillaCrearInput): Promise<string>
  /** Devuelve null si no existe la plantilla. */
  actualizarPlantilla(id: string, patch: PlantillaActualizarInput): Promise<string | null>
  vaciarContenido(plantillaEspacioId: string): Promise<void>
  insertarGrupo(plantillaEspacioId: string, nombre: string, padreId: string | null): Promise<string>
  insertarItem(datos: PlantillaItemCrearInput): Promise<void>
}

/** Profundidad de un grupo en el árbol de borradores (los padres se insertan antes que los hijos). */
export function profundidadGrupo(g: GrupoGuardar, grupos: GrupoGuardar[], visitados = new Set<string>()): number {
  if (!g.padreId || visitados.has(g.id)) return 0
  visitados.add(g.id)
  const padre = grupos.find((x) => x.id === g.padreId)
  return padre ? 1 + profundidadGrupo(padre, grupos, visitados) : 0
}

/**
 * Escribe la plantilla completa a través del puerto. Devuelve el id de la plantilla.
 * No abre transacción por sí misma: quien llama debe pasar un puerto que ya esté dentro de una
 * transacción (o de un mecanismo equivalente). Si cualquier paso lanza, el llamador deshace todo.
 */
export async function guardarPlantillaCompleta(repo: RepoPlantillas, payload: PayloadGuardarPlantilla): Promise<string> {
  // 1. Plantilla base (crear o actualizar; en edición se vacía su contenido anterior).
  let plantillaId: string
  if (payload.id) {
    const patch = validarEntrada(plantillaActualizarSchema, payload.datos)
    const actualizadaId = await repo.actualizarPlantilla(payload.id, patch)
    if (!actualizadaId) throw new Error('No se pudo actualizar la plantilla')
    plantillaId = actualizadaId
    await repo.vaciarContenido(plantillaId)
  } else {
    const datos = validarEntrada(plantillaCrearSchema, payload.datos)
    plantillaId = await repo.crearPlantilla(datos)
  }

  // 2. Grupos, padres antes que hijos, mapeando id temporal -> id real.
  const gruposOrdenados = [...payload.grupos].sort((a, b) => profundidadGrupo(a, payload.grupos) - profundidadGrupo(b, payload.grupos))
  const mapaIdGrupo = new Map<string, string>()
  for (const g of gruposOrdenados) {
    const nuevoPadreId = g.padreId ? mapaIdGrupo.get(g.padreId) ?? null : null
    const creadoId = await repo.insertarGrupo(plantillaId, g.nombre, nuevoPadreId)
    mapaIdGrupo.set(g.id, creadoId)
  }

  // 3. Ítems, con la validación que tenía crearPlantillaItemAction.
  for (const it of payload.items) {
    const grupoRealId = it.grupoId ? mapaIdGrupo.get(it.grupoId) ?? null : null
    const validado = validarEntrada(plantillaItemCrearSchema, {
      plantillaEspacioId: plantillaId,
      plantillaGrupoId: grupoRealId,
      nombrePersonalizado: it.nombrePersonalizado,
      cantidad: it.cantidad ?? '1',
      precioUnitario: it.precioUnitario ?? '0',
      esReferencial: it.esReferencial ?? false,
      fuenteReferencial: it.fuenteReferencial ?? null,
      grupoReferencial: it.grupoReferencial ?? null,
      orden: it.orden,
    })
    await repo.insertarItem(validado)
  }

  return plantillaId
}
