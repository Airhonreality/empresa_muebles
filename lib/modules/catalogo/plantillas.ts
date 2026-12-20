// Reglas de las plantillas de espacio (catálogo de estancias que el cotizador materializa). Única fuente del CRUD
// de plantillas, variantes, grupos e ítems. La usan las operaciones MCP (lib/ops/entidades/equipo-catalogos-plantillas.ts).
//
// Reglas:
//  - una plantilla se identifica por su nombre: sus variantes son filas con el mismo nombre. Dos plantillas
//    distintas no pueden llamarse igual (nombreDePlantillaDuplicado, sin importar mayúsculas ni tildes).
//  - la cabecera (nombre y tipo de espacio) se escribe en todas las variantes a la vez.
//  - un grupo y sus subgrupos forman un árbol: un grupo no puede quedar dentro de sí mismo ni de sus descendientes.
//  - un grupo referenciado (padre o grupo de un ítem) debe pertenecer a la misma plantilla.
//  - un ítem de catálogo no lleva precio propio (el precio se lee del producto); uno referencial sí lleva precio y fuente.
//
// Las funciones NO abren transacciones: quien llama decide la transacción. Las que bloquean varias filas
// (grupos) esperan una transacción abierta por el llamador.
import { and, eq, inArray, isNull } from 'drizzle-orm'
import * as s from '@/lib/db/schema'
import type { Ejecutor } from '@/lib/ops/repositorio'
import { validarEntrada } from '@/lib/validacion/validar'
import {
  plantillaActualizarSchema,
  plantillaCrearSchema,
  plantillaGrupoActualizarSchema,
  plantillaItemActualizarSchema,
  plantillaItemCrearSchema,
  type PlantillaGrupoActualizarInput,
  type PlantillaItemActualizarInput,
} from '@/lib/validacion/cotizador'
import { mensajeNombrePlantillaDuplicado, nombreDePlantillaDuplicado } from '@/lib/cotizador/plantilla-nombre'
import { resolverNombrePrecioItem, validarItemPlantilla, type EntradaItemPlantilla, type FuenteReferencialPlantilla } from '@/lib/cotizador/plantilla-items'

export type FilaPlantilla = typeof s.plantillasEspacio.$inferSelect
export type FilaGrupo = typeof s.plantillaGrupos.$inferSelect
export type FilaItem = typeof s.plantillaItems.$inferSelect

/** Campos de alta de una plantilla o variante (la validación del ERP los acota). */
export interface DatosPlantilla {
  id?: string
  nombre: string
  nombreVariante?: string
  tipoEspacio: string
  descripcion?: string | null
  icono?: string | null
  orden?: number
  activa?: boolean
  jornadasDesarrolloTecnico?: string
  jornadasEnsamblajeTaller?: string
  jornadasInstalacionObra?: string
}

/** Un grupo o un ítem de plantilla: el grupo referenciado debe ser de la misma plantilla (lo comprueba el módulo). */
export interface DatosItemPlantilla {
  nombrePersonalizado: string
  catalogoId?: string | null
  cantidad?: string
  precioUnitario?: string
  esReferencial?: boolean
  fuenteReferencial?: EntradaItemPlantilla['fuenteReferencial']
  grupoReferencial?: string | null
  orden?: number
}

/** Un grupo referenciado debe pertenecer a la plantilla dada (H7). */
export async function exigirGrupoDePlantilla(ex: Ejecutor, grupoId: string, plantillaId: string, mensaje: string): Promise<void> {
  const [grupo] = await ex.select({ plantillaEspacioId: s.plantillaGrupos.plantillaEspacioId }).from(s.plantillaGrupos).where(eq(s.plantillaGrupos.id, grupoId))
  if (!grupo || grupo.plantillaEspacioId !== plantillaId) throw new Error(mensaje)
}

/** Reglas de clase de ítem (catálogo o referencial con fuente) antes de tocar la base. */
export function exigirItemPlantillaValido(entrada: EntradaItemPlantilla): void {
  const resultado = validarItemPlantilla(entrada)
  if (!resultado.ok) throw new Error(resultado.error)
}

/** true si otra plantilla ya usa ese nombre. Las variantes de la propia plantilla (ignorarNombre) no cuentan. */
export async function nombrePlantillaOcupado(ex: Ejecutor, nombre: string, ignorarNombre?: string): Promise<boolean> {
  const existentes = await ex.select({ nombre: s.plantillasEspacio.nombre }).from(s.plantillasEspacio)
  return nombreDePlantillaDuplicado(nombre, existentes.map((e) => e.nombre), ignorarNombre)
}

/** Alta de plantilla nueva: el nombre no puede repetir el de otra plantilla. */
export async function crearPlantilla(ex: Ejecutor, datos: DatosPlantilla): Promise<FilaPlantilla> {
  const validado = validarEntrada(plantillaCrearSchema, datos)
  if (await nombrePlantillaOcupado(ex, validado.nombre)) throw new Error(mensajeNombrePlantillaDuplicado(validado.nombre))
  return crearVariante(ex, datos)
}

/** Alta de una variante: lleva el mismo nombre que la plantilla, así que no verifica nombre repetido. */
export async function crearVariante(ex: Ejecutor, datos: DatosPlantilla): Promise<FilaPlantilla> {
  const validado = validarEntrada(plantillaCrearSchema, datos)
  const [nueva] = await ex
    .insert(s.plantillasEspacio)
    .values({
      id: validado.id,
      nombre: validado.nombre,
      nombreVariante: validado.nombreVariante ?? 'Inicial',
      tipoEspacio: validado.tipoEspacio,
      descripcion: validado.descripcion ?? null,
      icono: validado.icono ?? null,
      orden: validado.orden ?? 0,
      activa: validado.activa ?? true,
      jornadasDesarrolloTecnico: validado.jornadasDesarrolloTecnico ?? '0',
      jornadasEnsamblajeTaller: validado.jornadasEnsamblajeTaller ?? '0',
      jornadasInstalacionObra: validado.jornadasInstalacionObra ?? '0',
    })
    .returning()
  return nueva
}

/** Cabecera de plantilla: nombre y tipo de espacio en TODAS las variantes del mismo nombre. Devuelve [] si no existe. */
export async function actualizarCabeceraPlantilla(
  ex: Ejecutor,
  plantillaId: string,
  cabecera: { nombre: string; tipoEspacio: string },
): Promise<FilaPlantilla[]> {
  const validado = validarEntrada(plantillaActualizarSchema, cabecera)
  const [origen] = await ex.select().from(s.plantillasEspacio).where(eq(s.plantillasEspacio.id, plantillaId))
  if (!origen) return []
  // Otra plantilla no puede quedar con este nombre. Las filas propias (origen.nombre) no cuentan.
  const nombreNuevo = validado.nombre ?? cabecera.nombre
  if (await nombrePlantillaOcupado(ex, nombreNuevo, origen.nombre)) throw new Error(mensajeNombrePlantillaDuplicado(nombreNuevo))
  const actualizadas = await ex
    .update(s.plantillasEspacio)
    .set({ nombre: validado.nombre, tipoEspacio: validado.tipoEspacio, updatedAt: new Date().toISOString() })
    .where(eq(s.plantillasEspacio.nombre, origen.nombre))
    .returning()
  return actualizadas
}

/** Edita una fila (variante) de plantilla. Devuelve null si no existe. */
export async function actualizarPlantillaFila(ex: Ejecutor, id: string, patch: Partial<DatosPlantilla>): Promise<FilaPlantilla | null> {
  const validado = validarEntrada(plantillaActualizarSchema, patch)
  const [actualizada] = await ex
    .update(s.plantillasEspacio)
    .set({ ...validado, updatedAt: new Date().toISOString() })
    .where(eq(s.plantillasEspacio.id, id))
    .returning()
  return actualizada ?? null
}

/** Plantillas (filas). Por defecto solo las activas, como en el ERP; con soloActivas=false, todas. */
export async function listarPlantillas(ex: Ejecutor, opciones: { soloActivas: boolean }): Promise<FilaPlantilla[]> {
  if (!opciones.soloActivas) return ex.select().from(s.plantillasEspacio)
  return ex.select().from(s.plantillasEspacio).where(eq(s.plantillasEspacio.activa, true))
}

/** Variantes de una plantilla (mismo nombre). La fila de referencia va primero; luego, por nombre de variante. */
export async function listarVariantes(ex: Ejecutor, plantillaId: string): Promise<FilaPlantilla[]> {
  const [origen] = await ex.select().from(s.plantillasEspacio).where(eq(s.plantillasEspacio.id, plantillaId))
  if (!origen) return []
  const filas = await ex.select().from(s.plantillasEspacio).where(eq(s.plantillasEspacio.nombre, origen.nombre))
  return filas.sort((a, b) => {
    if (a.id === origen.id) return -1
    if (b.id === origen.id) return 1
    return (a.nombreVariante ?? '').localeCompare(b.nombreVariante ?? '')
  })
}

/** Borra una variante completa (sus ítems, sus grupos y la fila). Las variantes de otras plantillas no se tocan. */
export async function eliminarVariante(ex: Ejecutor, id: string): Promise<boolean> {
  const [variante] = await ex.select({ id: s.plantillasEspacio.id }).from(s.plantillasEspacio).where(eq(s.plantillasEspacio.id, id))
  if (!variante) return false
  await ex.delete(s.plantillaItems).where(eq(s.plantillaItems.plantillaEspacioId, id))
  await ex.delete(s.plantillaGrupos).where(eq(s.plantillaGrupos.plantillaEspacioId, id))
  const eliminadas = await ex.delete(s.plantillasEspacio).where(eq(s.plantillasEspacio.id, id)).returning({ id: s.plantillasEspacio.id })
  return eliminadas.length > 0
}

/**
 * Motivo por el que `padreId` no puede ser padre del grupo `grupoId` (null = grupo nuevo), o null si sí puede.
 * Reglas: el padre es un grupo de la misma plantilla y no es el propio grupo ni uno de sus descendientes (se sube
 * por la cadena de padres). Sin bloqueos: quien necesite exclusión (actualizarGrupo) bloquea la plantilla antes.
 */
export async function motivoPadreInvalido(ex: Ejecutor, plantillaId: string, padreId: string, grupoId: string | null): Promise<string | null> {
  const grupos = await ex
    .select({ id: s.plantillaGrupos.id, padreId: s.plantillaGrupos.padreId })
    .from(s.plantillaGrupos)
    .where(eq(s.plantillaGrupos.plantillaEspacioId, plantillaId))
  const padrePorId = new Map(grupos.map((g) => [g.id, g.padreId]))
  if (!padrePorId.has(padreId)) return 'El grupo padre no pertenece a esta plantilla'
  const visitados = new Set<string>()
  for (let cursor: string | null = padreId; cursor !== null && !visitados.has(cursor); cursor = padrePorId.get(cursor) ?? null) {
    if (cursor === grupoId) return 'Un grupo no puede quedar dentro de sus propios subgrupos'
    visitados.add(cursor)
  }
  return null
}

/** Alta de grupo. Con padre, el padre debe ser de la misma plantilla y no crea ciclos. El orden es el número de hermanos. */
export async function crearGrupo(ex: Ejecutor, plantillaId: string, nombre: string, padreId: string | null = null): Promise<FilaGrupo> {
  if (padreId) {
    const motivo = await motivoPadreInvalido(ex, plantillaId, padreId, null)
    if (motivo) throw new Error(motivo)
  }
  const hermanos = await ex
    .select()
    .from(s.plantillaGrupos)
    .where(
      padreId
        ? and(eq(s.plantillaGrupos.plantillaEspacioId, plantillaId), eq(s.plantillaGrupos.padreId, padreId))
        : and(eq(s.plantillaGrupos.plantillaEspacioId, plantillaId), isNull(s.plantillaGrupos.padreId)),
    )
  const [nuevo] = await ex
    .insert(s.plantillaGrupos)
    .values({ plantillaEspacioId: plantillaId, nombre, padreId, orden: hermanos.length })
    .returning()
  return nuevo
}

/** Edita nombre, padre u orden de un grupo. Rechaza ciclos y padres de otra plantilla. Devuelve null si no existe. */
export async function actualizarGrupo(ex: Ejecutor, id: string, patch: PlantillaGrupoActualizarInput): Promise<FilaGrupo | null> {
  const validado = validarEntrada(plantillaGrupoActualizarSchema, patch)
  // El árbol se valida leyendo todos los grupos de la plantilla: se bloquea la plantilla dueña para que dos ediciones
  // concurrentes no validen contra un árbol viejo y creen un ciclo (H8).
  const [dueno] = await ex.select({ plantillaEspacioId: s.plantillaGrupos.plantillaEspacioId }).from(s.plantillaGrupos).where(eq(s.plantillaGrupos.id, id))
  if (!dueno) return null
  await ex.select({ id: s.plantillasEspacio.id }).from(s.plantillasEspacio).where(eq(s.plantillasEspacio.id, dueno.plantillaEspacioId)).for('update')
  const [actual] = await ex.select().from(s.plantillaGrupos).where(eq(s.plantillaGrupos.id, id))
  if (!actual) return null
  const padreId = validado.padreId === undefined ? actual.padreId : (validado.padreId?.trim() || null)
  if (padreId !== null && padreId !== actual.padreId) {
    const motivo = await motivoPadreInvalido(ex, actual.plantillaEspacioId, padreId, id)
    if (motivo) throw new Error(motivo)
  }
  const [actualizado] = await ex
    .update(s.plantillaGrupos)
    .set({ nombre: validado.nombre ?? actual.nombre, padreId, orden: validado.orden ?? actual.orden, updatedAt: new Date().toISOString() })
    .where(eq(s.plantillaGrupos.id, id))
    .returning()
  return actualizado ?? null
}

/** Baja de grupo: rechaza si tiene subgrupos; sus ítems quedan sin grupo. Devuelve false si no existe o tiene hijos. */
export async function eliminarGrupo(ex: Ejecutor, id: string): Promise<boolean> {
  const [grupo] = await ex.select().from(s.plantillaGrupos).where(eq(s.plantillaGrupos.id, id))
  if (!grupo) return false
  const [subgrupo] = await ex.select({ id: s.plantillaGrupos.id }).from(s.plantillaGrupos).where(eq(s.plantillaGrupos.padreId, id)).limit(1)
  if (subgrupo) return false
  await ex.update(s.plantillaItems).set({ plantillaGrupoId: null }).where(eq(s.plantillaItems.plantillaGrupoId, id))
  const [eliminado] = await ex.delete(s.plantillaGrupos).where(eq(s.plantillaGrupos.id, id)).returning({ id: s.plantillaGrupos.id })
  return Boolean(eliminado)
}

/** Alta de ítem. Catálogo: sin precio propio. Referencial: con precio y fuente válida. */
export async function crearItem(ex: Ejecutor, plantillaId: string, grupoId: string | null, datos: DatosItemPlantilla): Promise<FilaItem> {
  const validado = validarEntrada(plantillaItemCrearSchema, {
    plantillaEspacioId: plantillaId,
    plantillaGrupoId: grupoId,
    catalogoId: datos.catalogoId ?? null,
    nombrePersonalizado: datos.nombrePersonalizado,
    cantidad: datos.cantidad ?? '1',
    precioUnitario: datos.precioUnitario ?? '0',
    esReferencial: datos.esReferencial ?? false,
    fuenteReferencial: datos.fuenteReferencial ?? null,
    grupoReferencial: datos.grupoReferencial ?? null,
    orden: datos.orden,
  })
  const catalogoId = validado.catalogoId?.trim() || null
  const esReferencial = validado.esReferencial ?? false
  const fuenteReferencial = validado.fuenteReferencial ?? null
  exigirItemPlantillaValido({ catalogoId, esReferencial, fuenteReferencial })
  if (validado.plantillaGrupoId) {
    await exigirGrupoDePlantilla(ex, validado.plantillaGrupoId, validado.plantillaEspacioId, 'El grupo del ítem no pertenece a esta plantilla')
  }
  const [nuevo] = await ex
    .insert(s.plantillaItems)
    .values({
      plantillaEspacioId: validado.plantillaEspacioId,
      plantillaGrupoId: validado.plantillaGrupoId ?? null,
      catalogoId,
      nombrePersonalizado: validado.nombrePersonalizado,
      cantidad: validado.cantidad,
      // Precio propio solo para referencial; en ítem de catálogo el precio se lee vivo del producto.
      precioUnitario: esReferencial ? validado.precioUnitario : '0',
      esReferencial,
      fuenteReferencial,
      grupoReferencial: validado.grupoReferencial,
      orden: validado.orden ?? 0,
    })
    .returning()
  return nuevo
}

/** Clase de un ítem tras aplicar un cambio: de catálogo (catalogoId) o referencial (fuente y precio propio). */
export interface ClaseItem {
  catalogoId: string | null
  esReferencial: boolean
  fuenteReferencial: FuenteReferencialPlantilla | null
}

/** Cambios que pueden alterar la clase de un ítem. Campo ausente = no cambia. */
export interface CambiosClaseItem {
  catalogoId?: string | null
  esReferencial?: boolean
  fuenteReferencial?: FuenteReferencialPlantilla | null
  precioUnitario?: string
}

/**
 * Clase resultante de un ítem tras un cambio. La regla se evalúa sobre el estado RESULTANTE, no sobre el parche:
 * un referencial lleva fuente y precio propio; uno de catálogo no lleva precio propio ni fuente. Pura (sin base).
 */
export function claseResultanteItem(actual: ClaseItem, cambios: CambiosClaseItem): ({ ok: true } & ClaseItem) | { ok: false; error: string } {
  const esReferencial = cambios.esReferencial ?? actual.esReferencial
  const catalogoId = cambios.catalogoId === undefined ? actual.catalogoId : (cambios.catalogoId?.trim() || null)
  const fuenteReferencial = esReferencial ? (cambios.fuenteReferencial === undefined ? actual.fuenteReferencial : cambios.fuenteReferencial) : null
  const valido = validarItemPlantilla({ catalogoId, esReferencial, fuenteReferencial })
  if (!valido.ok) return { ok: false, error: valido.error }
  if (cambios.precioUnitario !== undefined && !esReferencial) {
    return { ok: false, error: 'El precio propio solo aplica a ítems referenciales; el precio de un ítem de catálogo viene del producto.' }
  }
  return { ok: true, catalogoId, esReferencial, fuenteReferencial }
}

/** Edita un ítem. La regla de clase se evalúa sobre el estado RESULTANTE, no sobre el parche. Null si no existe. */
export async function actualizarItem(ex: Ejecutor, id: string, patch: PlantillaItemActualizarInput): Promise<FilaItem | null> {
  const validado = validarEntrada(plantillaItemActualizarSchema, patch)
  const [actual] = await ex.select().from(s.plantillaItems).where(eq(s.plantillaItems.id, id))
  if (!actual) return null
  if (validado.plantillaGrupoId?.trim()) {
    await exigirGrupoDePlantilla(ex, validado.plantillaGrupoId.trim(), actual.plantillaEspacioId, 'El grupo del ítem no pertenece a esta plantilla')
  }
  const clase = claseResultanteItem(actual, {
    catalogoId: validado.catalogoId,
    esReferencial: validado.esReferencial,
    fuenteReferencial: validado.fuenteReferencial,
    precioUnitario: validado.precioUnitario,
  })
  if (!clase.ok) throw new Error(clase.error)
  const { catalogoId, esReferencial, fuenteReferencial } = clase
  const [actualizado] = await ex
    .update(s.plantillaItems)
    .set({
      catalogoId,
      esReferencial,
      fuenteReferencial,
      grupoReferencial: esReferencial ? (validado.grupoReferencial === undefined ? actual.grupoReferencial : validado.grupoReferencial) : null,
      nombrePersonalizado: validado.nombrePersonalizado ?? actual.nombrePersonalizado,
      cantidad: validado.cantidad ?? actual.cantidad,
      precioUnitario: esReferencial ? (validado.precioUnitario ?? actual.precioUnitario) : '0',
      plantillaGrupoId: validado.plantillaGrupoId === undefined ? actual.plantillaGrupoId : (validado.plantillaGrupoId?.trim() || null),
      orden: validado.orden ?? actual.orden,
      updatedAt: new Date().toISOString(),
    })
    .where(eq(s.plantillaItems.id, id))
    .returning()
  return actualizado ?? null
}

export async function eliminarItem(ex: Ejecutor, id: string): Promise<boolean> {
  const eliminados = await ex.delete(s.plantillaItems).where(eq(s.plantillaItems.id, id)).returning({ id: s.plantillaItems.id })
  return eliminados.length > 0
}

/** Grupos e ítems de una variante, con nombre y precio vivos del catálogo (la lista plana del editor de estancia). */
export async function listarContenido(ex: Ejecutor, plantillaId: string): Promise<{ grupos: FilaGrupo[]; items: Array<FilaItem & ReturnType<typeof resolverNombrePrecioItem>> }> {
  const grupos = await ex.select().from(s.plantillaGrupos).where(eq(s.plantillaGrupos.plantillaEspacioId, plantillaId))
  const itemsGuardados = await ex.select().from(s.plantillaItems).where(eq(s.plantillaItems.plantillaEspacioId, plantillaId))
  const idsCatalogo = [...new Set(itemsGuardados.flatMap((it) => (it.catalogoId ? [it.catalogoId] : [])))]
  const productosVivos =
    idsCatalogo.length === 0
      ? []
      : await ex
          .select({ id: s.productosCatalogo.id, descripcion: s.productosCatalogo.descripcion, precioPublico: s.productosCatalogo.precioPublico })
          .from(s.productosCatalogo)
          .where(inArray(s.productosCatalogo.id, idsCatalogo))
  const mapaProductos = new Map(productosVivos.map((p) => [p.id, p]))
  const items = itemsGuardados.map((it) => ({ ...it, ...resolverNombrePrecioItem(it, it.catalogoId ? mapaProductos.get(it.catalogoId) : undefined) }))
  return { grupos, items }
}
