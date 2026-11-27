// Traducción pura entre el editor de estancia (forma de ItemVariante / GrupoItem) y las acciones de
// plantilla (forma de plantilla_items / plantilla_grupos). Sin DB, sin React.
// Las reglas de clase (catálogo vs referencial) se validan en las acciones; aquí solo se decide QUÉ
// datos enviar para que la acción acepte la operación que pidió el usuario.
import type { GrupoItem, ItemVariante, PlantillaGrupo, PlantillaItem } from '@/lib/data/contracts'
import { parseNum } from './numeros'
import { FUENTE_REFERENCIAL_POR_DEFECTO, type FuenteReferencialPlantilla, type ProductoVivo } from './plantilla-items'

/** Campos del ítem que el editor de estancia puede pedir cambiar. Los demás (fotos, ficha técnica,
 *  comentario, anulado, jornadas) no existen en una plantilla y se ignoran. */
export type PatchItemEstancia = Partial<Pick<
  ItemVariante,
  'catalogoId' | 'cantidad' | 'precioUnitario' | 'nombrePersonalizado' | 'esReferencial' | 'fuenteReferencial' | 'grupoReferencial' | 'grupoItemId'
>>

export interface EntradaCrearItemEstancia {
  catalogoId: string | null
  nombrePersonalizado: string | null
  cantidad: string
  precioUnitario: string
  esReferencial: boolean
  grupoItemId?: string | null
}

export interface DatosItemPlantillaCrear {
  catalogoId?: string | null
  nombrePersonalizado: string
  cantidad: string
  precioUnitario: string
  esReferencial: boolean
  fuenteReferencial: FuenteReferencialPlantilla | null
}

export interface DatosItemPlantillaActualizar {
  catalogoId?: string | null
  nombrePersonalizado?: string
  cantidad?: string
  precioUnitario?: string
  esReferencial?: boolean
  fuenteReferencial?: FuenteReferencialPlantilla | null
  plantillaGrupoId?: string | null
  grupoReferencial?: string | null
}

/** Fuente por defecto de un referencial sin fuente explícita (definida en plantilla-items). */
export { FUENTE_REFERENCIAL_POR_DEFECTO }

export const MENSAJE_ITEM_LIBRE_EN_PLANTILLA =
  'En una plantilla, el ítem a medida debe ser referencial (presupuesto adicional). Los ítems de contrato vienen del catálogo.'

export const MENSAJE_REFERENCIAL_SIN_CATALOGO =
  'El ítem referencial no tiene producto de catálogo. Vincula un producto antes de pasarlo a Ítems.'

/** H4: el precio de un ítem de catálogo no se edita en plantilla (viene del producto). El parche que
 *  sale hacia la acción no lleva precio para esos ítems. Devuelve una copia; no muta el parche. */
export function quitarPrecioDeCatalogo<T extends { precioUnitario?: string }>(parche: T, esCatalogo: boolean): T {
  if (!esCatalogo) return parche
  const copia: T = { ...parche }
  delete copia.precioUnitario
  return copia
}

/** Validación del alta de ítem libre en destino plantilla, antes de llamar al store. Devuelve el mensaje
 *  para el usuario o null si el alta puede hacerse. Mismas reglas que prepararCrearItemPlantilla. */
export function validarAltaItemLibrePlantilla(entrada: { nombre: string; esReferencial: boolean }): string | null {
  if (!entrada.nombre.trim()) return 'El ítem necesita un nombre.'
  if (!entrada.esReferencial) return MENSAJE_ITEM_LIBRE_EN_PLANTILLA
  return null
}

/** Datos para crearPlantillaItemAction. Un ítem de catálogo guarda el nombre del producto solo como
 *  etiqueta (la lectura posterior lo reemplaza por el vivo) y precio 0. Un referencial toma nombre y
 *  precio propios; si llega con producto de catálogo, se toman del producto como snapshot y se desvincula. */
export function prepararCrearItemPlantilla(entrada: EntradaCrearItemEstancia, producto: ProductoVivo | undefined): DatosItemPlantillaCrear {
  if (entrada.catalogoId) {
    const nombre = producto?.descripcion ?? entrada.nombrePersonalizado?.trim() ?? ''
    if (!nombre) throw new Error('No se encontró el producto de catálogo.')
    if (!entrada.esReferencial) {
      return { catalogoId: entrada.catalogoId, nombrePersonalizado: nombre, cantidad: entrada.cantidad, precioUnitario: '0', esReferencial: false, fuenteReferencial: null }
    }
    return {
      catalogoId: null,
      nombrePersonalizado: nombre,
      cantidad: entrada.cantidad,
      precioUnitario: producto?.precioPublico ?? entrada.precioUnitario,
      esReferencial: true,
      fuenteReferencial: FUENTE_REFERENCIAL_POR_DEFECTO,
    }
  }
  if (!entrada.esReferencial) throw new Error(MENSAJE_ITEM_LIBRE_EN_PLANTILLA)
  const nombre = entrada.nombrePersonalizado?.trim()
  if (!nombre) throw new Error('El ítem necesita un nombre.')
  return {
    catalogoId: null,
    nombrePersonalizado: nombre,
    cantidad: entrada.cantidad,
    precioUnitario: entrada.precioUnitario,
    esReferencial: true,
    fuenteReferencial: FUENTE_REFERENCIAL_POR_DEFECTO,
  }
}

/** Datos para actualizarPlantillaItemAction a partir de un parche del editor. Se decide la clase del
 *  ítem resultante: si queda referencial, se desvincula el producto; si queda de catálogo, exige producto.
 *  Esto es solo traducción: la regla completa (clase, fuente, producto, coherencia) la valida
 *  validarItemPlantilla dentro de actualizarPlantillaItemAction antes de escribir, no solo el CHECK de la base. */
export function prepararActualizarItemPlantilla(
  actual: ItemVariante,
  patch: PatchItemEstancia,
  producto: ProductoVivo | undefined,
): DatosItemPlantillaActualizar {
  // Solo se envía lo que el parche cambia, más lo que la transición de clase exige (H9). La acción
  // completa el resto con el estado actual.
  const catalogoPedido = patch.catalogoId === undefined ? undefined : (patch.catalogoId?.trim() || null)
  // Pedir un producto sin decir la clase deja el ítem de catálogo (H6: reemplazo de producto).
  const esReferencial = patch.esReferencial ?? (catalogoPedido ? false : actual.esReferencial)
  const cambiaClase = esReferencial !== actual.esReferencial
  const catalogoEfectivo = catalogoPedido !== undefined ? catalogoPedido : actual.catalogoId
  const datos: DatosItemPlantillaActualizar = {}

  if (esReferencial) {
    if (catalogoEfectivo) {
      // Referencial no vincula producto: nombre y precio pasan a ser propios (snapshot del producto).
      datos.catalogoId = null
      datos.nombrePersonalizado = producto?.descripcion ?? actual.nombrePersonalizado ?? undefined
      datos.precioUnitario = patch.precioUnitario ?? producto?.precioPublico ?? actual.precioUnitario
    } else if (patch.precioUnitario !== undefined) {
      datos.precioUnitario = patch.precioUnitario
    }
    if (patch.nombrePersonalizado?.trim() && !catalogoEfectivo) datos.nombrePersonalizado = patch.nombrePersonalizado.trim()
    if (patch.esReferencial !== undefined) datos.esReferencial = true
    if (cambiaClase || patch.fuenteReferencial !== undefined) {
      datos.fuenteReferencial = patch.fuenteReferencial ?? actual.fuenteReferencial ?? FUENTE_REFERENCIAL_POR_DEFECTO
    }
    if (cambiaClase || patch.grupoReferencial !== undefined) {
      datos.grupoReferencial = patch.grupoReferencial ?? actual.grupoReferencial ?? null
    }
  } else {
    if (!catalogoEfectivo) throw new Error(MENSAJE_REFERENCIAL_SIN_CATALOGO)
    // Un ítem de catálogo no lleva precio propio: el precio que llegue en el parche se descarta.
    if (catalogoPedido !== undefined || cambiaClase) datos.catalogoId = catalogoEfectivo
    if (cambiaClase || patch.esReferencial !== undefined) datos.esReferencial = false
    if (cambiaClase) {
      datos.fuenteReferencial = null
      datos.grupoReferencial = null
    }
  }

  if (patch.cantidad !== undefined) datos.cantidad = patch.cantidad
  if (patch.grupoItemId !== undefined) datos.plantillaGrupoId = patch.grupoItemId
  return datos
}

/** Forma de ItemVariante para el editor. Nombre y precio ya vienen resueltos (lectura viva). */
export function itemPlantillaComoItemVariante(it: PlantillaItem): ItemVariante {
  return {
    id: it.id,
    varianteId: it.plantillaEspacioId,
    catalogoId: it.catalogoId,
    nombrePersonalizado: it.nombrePersonalizado,
    cantidad: it.cantidad,
    precioUnitario: it.precioUnitario,
    totalLinea: String(parseNum(it.cantidad) * parseNum(it.precioUnitario)),
    anulado: false,
    esReferencial: it.esReferencial,
    fuenteReferencial: it.fuenteReferencial,
    grupoReferencial: it.grupoReferencial,
    comentario: null,
    grupoItemId: it.plantillaGrupoId,
    fotoUrl: null,
    marca: null,
    referencia: null,
    color: null,
    dimensiones: null,
    acabado: null,
    espesor: null,
    camposPersonalizados: [],
    jornadasDesarrolloTecnico: '0',
    jornadasEnsamblajeTaller: '0',
    jornadasInstalacionObra: '0',
    createdAt: it.createdAt,
    updatedAt: it.updatedAt,
  }
}

/** Forma de GrupoItem para el editor. En plantilla el grupo no tiene estado de publicación ni producto. */
export function grupoPlantillaComoGrupoItem(g: PlantillaGrupo): GrupoItem {
  return {
    id: g.id,
    espacioVarianteId: g.plantillaEspacioId,
    nombre: g.nombre,
    padreId: g.padreId,
    orden: g.orden,
    jornadasDesarrolloTecnico: g.jornadasDesarrolloTecnico,
    jornadasEnsamblajeTaller: g.jornadasEnsamblajeTaller,
    jornadasInstalacionObra: g.jornadasInstalacionObra,
    estado: 'temporal',
    productoCatalogoId: null,
  }
}
