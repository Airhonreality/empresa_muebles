// lib/ops/entidades/equipo-catalogos-plantillas.ts
// Operaciones MCP de plantillas de espacio (catálogo de estancias): listar, consultar el contenido y editar
// plantillas, variantes, grupos e ítems. Las reglas están en lib/modules/catalogo/plantillas.ts; aquí solo se
// valida la entrada, se comprueba que cada id pertenezca a la plantilla indicada y se resume la propuesta.
//
// Procedencia: la plantilla (plantillaId) debe venir de catalogo.plantillas_listar. Un ítem de catálogo
// (productoId) debe venir de catalogo.productos_buscar: es el mismo tipo "productos" que usa la cotización.
import { z } from 'zod'
import { eq } from 'drizzle-orm'
import * as s from '@/lib/db/schema'
import { definir } from '../definir'
import { buscarEnLista } from '../busqueda'
import { limiteDe } from '../limites'
import { ConflictoEstado, EntradaInvalida, NoEncontrado } from '../errores'
import type { Ejecutor } from '../repositorio'
import { TIPOS_ESPACIO } from '@/lib/catalogos/tipos-espacio'
import { mensajeNombrePlantillaDuplicado } from '@/lib/cotizador/plantilla-nombre'
import { validarItemPlantilla } from '@/lib/cotizador/plantilla-items'
import {
  actualizarCabeceraPlantilla,
  actualizarGrupo,
  actualizarItem,
  actualizarPlantillaFila,
  claseResultanteItem,
  crearGrupo,
  crearItem,
  crearPlantilla,
  crearVariante,
  eliminarGrupo,
  eliminarItem,
  eliminarVariante,
  listarContenido,
  listarPlantillas,
  motivoPadreInvalido,
  nombrePlantillaOcupado,
} from '@/lib/modules/catalogo/plantillas'
import { auditar, LIMITE, TEXTO_BUSCAR, UUID } from './equipo-catalogos-comun'

const CODIGOS_TIPO_ESPACIO = TIPOS_ESPACIO.map((t) => t.codigo) as [string, ...string[]]
const DECIMAL_TEXTO = /^\d{1,6}(\.\d{1,2})?$/
const decimal = z.string().trim().regex(DECIMAL_TEXTO, 'número con hasta 2 decimales')
const precio = z.string().trim().regex(/^\d{1,12}(\.\d{1,2})?$/, 'precio en pesos, sin separadores')

const camposJornadas = {
  jornadasDesarrolloTecnico: decimal.optional(),
  jornadasEnsamblajeTaller: decimal.optional(),
  jornadasInstalacionObra: decimal.optional(),
}

/** Datos editables de una variante (el nombre de la plantilla se cambia con la cabecera, no aquí). */
const camposVariante = {
  nombreVariante: z.string().trim().min(1).max(60).optional(),
  descripcion: z.string().trim().min(1).max(500).nullable().optional(),
  icono: z.string().trim().min(1).max(40).nullable().optional(),
  orden: z.number().int().nonnegative().optional(),
  activa: z.boolean().optional(),
  ...camposJornadas,
}

const CAMPOS_ITEM = {
  nombrePersonalizado: z.string().trim().min(1).max(160).optional(),
  cantidad: decimal.optional(),
  precioUnitario: precio.optional(),
  esReferencial: z.boolean().optional(),
  fuenteReferencial: z.enum(['electrodomestico', 'obra_civil', 'servicio_tercero', 'otro']).nullable().optional(),
  grupoReferencial: z.string().trim().min(1).max(80).nullable().optional(),
  orden: z.number().int().nonnegative().optional(),
  /** Producto de catálogo (procedencia "productos"). Vacío para quitarlo: el ítem pasa a referencial. */
  productoId: UUID.nullable().optional(),
  /** Grupo de la misma plantilla. null para quitar el grupo. */
  grupoId: UUID.nullable().optional(),
}

/** Campos con valor en un parche: sin los ids de la ruta y sin los que el MCP no trajo. */
function cambiosDe(entrada: Record<string, unknown>, ids: readonly string[]): Record<string, unknown> {
  return Object.fromEntries(Object.entries(entrada).filter(([clave, valor]) => !ids.includes(clave) && valor !== undefined))
}

/** Lista en la forma que devuelve el módulo: nombre y precio vivos del catálogo cuando el ítem es de catálogo. */
function proyectarItem(i: {
  id: string
  plantillaGrupoId: string | null
  catalogoId: string | null
  nombre?: string
  precio?: string | number | null
  nombrePersonalizado: string
  cantidad: string
  precioUnitario: string
  esReferencial: boolean
  fuenteReferencial: string | null
  orden: number
}) {
  return {
    id: i.id,
    grupoId: i.plantillaGrupoId,
    productoId: i.catalogoId,
    nombre: i.nombre ?? i.nombrePersonalizado,
    cantidad: i.cantidad,
    precioUnitario: i.precio ?? i.precioUnitario,
    esReferencial: i.esReferencial,
    fuenteReferencial: i.fuenteReferencial,
    orden: i.orden,
  }
}

async function plantillaOrThrow(ex: Ejecutor, id: string): Promise<typeof s.plantillasEspacio.$inferSelect> {
  const [p] = await ex.select().from(s.plantillasEspacio).where(eq(s.plantillasEspacio.id, id))
  if (!p) throw new NoEncontrado('No existe una plantilla con ese id.')
  return p
}

/** Ítem que debe pertenecer a la plantilla indicada (si no, no se edita: el id venía de otra plantilla). */
async function itemDePlantillaOrThrow(ex: Ejecutor, itemId: string, plantillaId: string): Promise<typeof s.plantillaItems.$inferSelect> {
  const [it] = await ex.select().from(s.plantillaItems).where(eq(s.plantillaItems.id, itemId))
  if (!it || it.plantillaEspacioId !== plantillaId) throw new NoEncontrado('El ítem no existe en esa plantilla.')
  return it
}

async function productoVigenteOrThrow(ex: Ejecutor, productoId: string): Promise<void> {
  const [p] = await ex.select({ id: s.productosCatalogo.id, anulado: s.productosCatalogo.anulado }).from(s.productosCatalogo).where(eq(s.productosCatalogo.id, productoId))
  if (!p || p.anulado) throw new NoEncontrado('No existe un producto de catálogo vigente con ese id.')
}

export const plantillasListar = definir({
  nombre: 'catalogo.plantillas_listar',
  descripcion: `Lista las plantillas de espacio (cada fila es una variante: nombre, variante, tipo de espacio, si está activa). Busca por texto. Usa el id en catalogo.plantilla_contenido y en las operaciones de edición.`,
  dominio: 'catalogo',
  tipo: 'lectura',
  permiso: 'catalogo:leer',
  superficies: ['chat', 'mcp'],
  produce: ['plantillas'],
  entrada: z.strictObject({ texto: TEXTO_BUSCAR.optional(), limite: LIMITE, soloActivas: z.boolean().optional() }),
  salida: z.object({ total: z.number(), resultados: z.array(z.object({ id: z.string(), etiqueta: z.string() }).passthrough()) }),
  ejecutar: async ({ texto, limite, soloActivas }, ctx) => {
    const filas = await listarPlantillas(ctx.ex, { soloActivas: soloActivas ?? false })
    const { total, resultados } = buscarEnLista(filas, texto, (f) => [f.nombre, f.nombreVariante, f.tipoEspacio], limiteDe(limite))
    for (const f of resultados) await ctx.producir('plantillas', f.id)
    return {
      total,
      resultados: resultados.map((f) => ({
        id: f.id,
        etiqueta: `${f.nombre} · ${f.nombreVariante} (${f.tipoEspacio})`,
        nombre: f.nombre,
        nombreVariante: f.nombreVariante,
        tipoEspacio: f.tipoEspacio,
        activa: f.activa,
        orden: f.orden,
      })),
    }
  },
})

export const plantillaContenido = definir({
  nombre: 'catalogo.plantilla_contenido',
  descripcion: `Devuelve los grupos (árbol por padreId) y los ítems de una variante de plantilla, con nombre y precio vivos del catálogo para los ítems de catálogo.`,
  dominio: 'catalogo',
  tipo: 'lectura',
  permiso: 'catalogo:leer',
  superficies: ['chat', 'mcp'],
  entrada: z.strictObject({ plantillaId: UUID }),
  salida: z.object({ plantillaId: z.string(), grupos: z.array(z.object({}).passthrough()), items: z.array(z.object({}).passthrough()) }),
  ejecutar: async ({ plantillaId }, ctx) => {
    await plantillaOrThrow(ctx.ex, plantillaId)
    const { grupos, items } = await listarContenido(ctx.ex, plantillaId)
    return {
      plantillaId,
      grupos: grupos.map((g) => ({ id: g.id, nombre: g.nombre, padreId: g.padreId, orden: g.orden })),
      items: items.map(proyectarItem),
    }
  },
})

export const plantillaCrear = definir({
  nombre: 'catalogo.plantilla_crear',
  descripcion: `Crea una plantilla de espacio nueva (nombre, tipo de espacio y, si aplica, descripción, jornadas por rol). El nombre no puede repetir el de otra plantilla. Requiere confirmación.`,
  dominio: 'catalogo',
  tipo: 'escritura',
  permiso: 'catalogo:escribir',
  superficies: ['chat', 'mcp'],
  entrada: z.strictObject({
    nombre: z.string().trim().min(1).max(80),
    tipoEspacio: z.enum(CODIGOS_TIPO_ESPACIO),
    descripcion: z.string().trim().min(1).max(500).optional(),
    icono: z.string().trim().min(1).max(40).optional(),
    orden: z.number().int().nonnegative().optional(),
    activa: z.boolean().optional(),
    ...camposJornadas,
  }),
  salida: z.object({ plantillaId: z.string(), nombre: z.string() }),
  proponer: async (e, ctx) => {
    if (await nombrePlantillaOcupado(ctx.ex, e.nombre)) throw new ConflictoEstado(mensajeNombrePlantillaDuplicado(e.nombre))
    return { resumen: `Crear la plantilla de espacio "${e.nombre}" (${e.tipoEspacio}).`, payload: e }
  },
  aplicar: async (payload, tx, ctx) => {
    const e = payload as Parameters<typeof crearPlantilla>[1]
    const fila = await crearPlantilla(tx, e)
    await auditar(tx, ctx.usuario, 'plantilla.crear', 'plantilla_espacio', fila.id, { nombre: fila.nombre })
    return { plantillaId: fila.id, nombre: fila.nombre }
  },
})

export const plantillaVarianteCrear = definir({
  nombre: 'catalogo.plantilla_variante_crear',
  descripcion: `Crea una variante de una plantilla existente: mismo nombre y tipo de espacio, con su propio nombre de variante y sus jornadas. Requiere confirmación.`,
  dominio: 'catalogo',
  tipo: 'escritura',
  permiso: 'catalogo:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['plantillas'],
  entrada: z.strictObject({ plantillaId: UUID, ...camposVariante }),
  salida: z.object({ plantillaId: z.string(), nombreVariante: z.string() }),
  proponer: async (e, ctx) => {
    const origen = await plantillaOrThrow(ctx.ex, e.plantillaId)
    const nombreVariante = e.nombreVariante ?? 'Nueva variante'
    return { resumen: `Crear la variante "${nombreVariante}" de la plantilla "${origen.nombre}".`, payload: { ...e, nombreVariante } }
  },
  aplicar: async (payload, tx, ctx) => {
    const e = payload as { plantillaId: string; nombreVariante: string } & Record<string, unknown>
    const [origen] = await tx.select().from(s.plantillasEspacio).where(eq(s.plantillasEspacio.id, e.plantillaId))
    if (!origen) throw new NoEncontrado('La plantilla ya no existe.')
    const nueva = await crearVariante(tx, {
      nombre: origen.nombre,
      tipoEspacio: origen.tipoEspacio,
      nombreVariante: e.nombreVariante,
      descripcion: origen.descripcion,
      icono: origen.icono,
      orden: (e.orden as number | undefined) ?? origen.orden ?? 0,
      activa: (e.activa as boolean | undefined) ?? true,
      jornadasDesarrolloTecnico: e.jornadasDesarrolloTecnico as string | undefined,
      jornadasEnsamblajeTaller: e.jornadasEnsamblajeTaller as string | undefined,
      jornadasInstalacionObra: e.jornadasInstalacionObra as string | undefined,
    })
    await auditar(tx, ctx.usuario, 'plantilla.variante_crear', 'plantilla_espacio', nueva.id, { nombre: origen.nombre, variante: nueva.nombreVariante })
    return { plantillaId: nueva.id, nombreVariante: nueva.nombreVariante }
  },
})

export const plantillaCabeceraActualizar = definir({
  nombre: 'catalogo.plantilla_cabecera_actualizar',
  descripcion: `Cambia el nombre o el tipo de espacio de una plantilla. Se aplica a TODAS sus variantes (comparten nombre). El nombre no puede repetir el de otra plantilla. Requiere confirmación.`,
  dominio: 'catalogo',
  tipo: 'escritura',
  permiso: 'catalogo:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['plantillas'],
  entrada: z
    .strictObject({
      plantillaId: UUID,
      nombre: z.string().trim().min(1).max(80).optional(),
      tipoEspacio: z.enum(CODIGOS_TIPO_ESPACIO).optional(),
    })
    .refine((e) => e.nombre !== undefined || e.tipoEspacio !== undefined, 'Indica el nombre o el tipo de espacio a cambiar'),
  salida: z.object({ plantillaId: z.string(), variantesActualizadas: z.number() }),
  proponer: async (e, ctx) => {
    const origen = await plantillaOrThrow(ctx.ex, e.plantillaId)
    if (e.nombre !== undefined && (await nombrePlantillaOcupado(ctx.ex, e.nombre, origen.nombre))) {
      throw new ConflictoEstado(mensajeNombrePlantillaDuplicado(e.nombre))
    }
    return {
      resumen: `Cambiar la plantilla "${origen.nombre}" a ${e.nombre ? `"${e.nombre}"` : 'el mismo nombre'}${e.tipoEspacio ? `, tipo ${e.tipoEspacio}` : ''} (en todas sus variantes).`,
      payload: { plantillaId: e.plantillaId, nombreOrigen: origen.nombre, nombre: e.nombre ?? origen.nombre, tipoEspacio: e.tipoEspacio ?? origen.tipoEspacio },
    }
  },
  aplicar: async (payload, tx, ctx) => {
    const p = payload as { plantillaId: string; nombreOrigen: string; nombre: string; tipoEspacio: string }
    const filas = await actualizarCabeceraPlantilla(tx, p.plantillaId, { nombre: p.nombre, tipoEspacio: p.tipoEspacio })
    if (filas.length === 0) throw new NoEncontrado('La plantilla ya no existe.')
    await auditar(tx, ctx.usuario, 'plantilla.cabecera_actualizar', 'plantilla_espacio', p.plantillaId, { nombre: p.nombre, tipoEspacio: p.tipoEspacio, variantes: filas.length })
    return { plantillaId: p.plantillaId, variantesActualizadas: filas.length }
  },
})

export const plantillaActualizar = definir({
  nombre: 'catalogo.plantilla_actualizar',
  descripcion: `Edita una variante de plantilla: nombre de variante, descripción, icono, orden, si está activa o sus jornadas por rol. No cambia el nombre de la plantilla (usa catalogo.plantilla_cabecera_actualizar). Requiere confirmación.`,
  dominio: 'catalogo',
  tipo: 'escritura',
  permiso: 'catalogo:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['plantillas'],
  entrada: z.strictObject({ plantillaId: UUID, ...camposVariante }),
  salida: z.object({ plantillaId: z.string() }),
  proponer: async (e, ctx) => {
    const origen = await plantillaOrThrow(ctx.ex, e.plantillaId)
    const cambios = cambiosDe(e, ['plantillaId'])
    if (Object.keys(cambios).length === 0) throw new EntradaInvalida('Indica al menos un dato a cambiar.')
    return { resumen: `Actualizar la variante "${origen.nombreVariante}" de "${origen.nombre}": ${Object.keys(cambios).join(', ')}.`, payload: { plantillaId: e.plantillaId, cambios } }
  },
  aplicar: async (payload, tx, ctx) => {
    const p = payload as { plantillaId: string; cambios: Record<string, unknown> }
    const fila = await actualizarPlantillaFila(tx, p.plantillaId, p.cambios)
    if (!fila) throw new NoEncontrado('La plantilla ya no existe.')
    await auditar(tx, ctx.usuario, 'plantilla.actualizar', 'plantilla_espacio', p.plantillaId, { campos: Object.keys(p.cambios) })
    return { plantillaId: p.plantillaId }
  },
})

export const plantillaVarianteEliminar = definir({
  nombre: 'catalogo.plantilla_variante_eliminar',
  descripcion: `Elimina una variante de plantilla con todos sus grupos e ítems. Los proyectos que ya la materializaron no cambian. Requiere confirmación.`,
  dominio: 'catalogo',
  tipo: 'escritura',
  permiso: 'catalogo:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['plantillas'],
  entrada: z.strictObject({ plantillaId: UUID }),
  salida: z.object({ plantillaId: z.string(), eliminada: z.boolean() }),
  proponer: async (e, ctx) => {
    const origen = await plantillaOrThrow(ctx.ex, e.plantillaId)
    return { resumen: `Eliminar la variante "${origen.nombreVariante}" de "${origen.nombre}" con todos sus grupos e ítems.`, payload: e }
  },
  aplicar: async (payload, tx, ctx) => {
    const p = payload as { plantillaId: string }
    const eliminada = await eliminarVariante(tx, p.plantillaId)
    if (!eliminada) throw new NoEncontrado('La plantilla ya no existe.')
    await auditar(tx, ctx.usuario, 'plantilla.variante_eliminar', 'plantilla_espacio', p.plantillaId)
    return { plantillaId: p.plantillaId, eliminada }
  },
})

export const plantillaGrupoCrear = definir({
  nombre: 'catalogo.plantilla_grupo_crear',
  descripcion: `Crea un grupo en una variante de plantilla. Puede colgar de un grupo padre de la misma plantilla. Requiere confirmación.`,
  dominio: 'catalogo',
  tipo: 'escritura',
  permiso: 'catalogo:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['plantillas'],
  entrada: z.strictObject({ plantillaId: UUID, nombre: z.string().trim().min(1).max(80), padreId: UUID.optional() }),
  salida: z.object({ grupoId: z.string(), plantillaId: z.string() }),
  proponer: async (e, ctx) => {
    const origen = await plantillaOrThrow(ctx.ex, e.plantillaId)
    if (e.padreId) {
      const motivo = await motivoPadreInvalido(ctx.ex, e.plantillaId, e.padreId, null)
      if (motivo) throw new EntradaInvalida(motivo)
    }
    return { resumen: `Crear el grupo "${e.nombre}" en la plantilla "${origen.nombre}" (${origen.nombreVariante}).`, payload: e }
  },
  aplicar: async (payload, tx, ctx) => {
    const e = payload as { plantillaId: string; nombre: string; padreId?: string }
    const grupo = await crearGrupo(tx, e.plantillaId, e.nombre, e.padreId ?? null)
    await auditar(tx, ctx.usuario, 'plantilla.grupo_crear', 'plantilla_grupo', grupo.id, { plantilla: e.plantillaId, nombre: e.nombre })
    return { grupoId: grupo.id, plantillaId: e.plantillaId }
  },
})

export const plantillaGrupoActualizar = definir({
  nombre: 'catalogo.plantilla_grupo_actualizar',
  descripcion: `Edita un grupo de una plantilla: nombre, grupo padre (o quitarlo con null) u orden. Rechaza ciclos y padres de otra plantilla. Requiere confirmación.`,
  dominio: 'catalogo',
  tipo: 'escritura',
  permiso: 'catalogo:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['plantillas'],
  entrada: z.strictObject({
    plantillaId: UUID,
    grupoId: UUID,
    nombre: z.string().trim().min(1).max(80).optional(),
    padreId: UUID.nullable().optional(),
    orden: z.number().int().nonnegative().optional(),
  }),
  salida: z.object({ grupoId: z.string(), plantillaId: z.string() }),
  proponer: async (e, ctx) => {
    const origen = await plantillaOrThrow(ctx.ex, e.plantillaId)
    const [grupo] = await ctx.ex.select({ id: s.plantillaGrupos.id, nombre: s.plantillaGrupos.nombre, plantillaEspacioId: s.plantillaGrupos.plantillaEspacioId }).from(s.plantillaGrupos).where(eq(s.plantillaGrupos.id, e.grupoId))
    if (!grupo || grupo.plantillaEspacioId !== e.plantillaId) throw new NoEncontrado('El grupo no existe en esa plantilla.')
    const campos = Object.keys(cambiosDe(e, ['plantillaId', 'grupoId']))
    if (campos.length === 0) throw new EntradaInvalida('Indica al menos un dato a cambiar.')
    if (typeof e.padreId === 'string') {
      const motivo = await motivoPadreInvalido(ctx.ex, e.plantillaId, e.padreId, e.grupoId)
      if (motivo) throw new EntradaInvalida(motivo)
    }
    return { resumen: `Actualizar el grupo "${grupo.nombre}" de "${origen.nombre}" (${origen.nombreVariante}): ${campos.join(', ')}.`, payload: e }
  },
  aplicar: async (payload, tx, ctx) => {
    const e = payload as { plantillaId: string; grupoId: string; nombre?: string; padreId?: string | null; orden?: number }
    const actualizado = await actualizarGrupo(tx, e.grupoId, {
      nombre: e.nombre,
      padreId: e.padreId === undefined ? undefined : (e.padreId ?? ''),
      orden: e.orden,
    })
    if (!actualizado) throw new NoEncontrado('El grupo ya no existe.')
    await auditar(tx, ctx.usuario, 'plantilla.grupo_actualizar', 'plantilla_grupo', e.grupoId, { plantilla: e.plantillaId })
    return { grupoId: e.grupoId, plantillaId: e.plantillaId }
  },
})

export const plantillaGrupoEliminar = definir({
  nombre: 'catalogo.plantilla_grupo_eliminar',
  descripcion: `Elimina un grupo de una plantilla. Sus ítems quedan sin grupo. No se puede si tiene subgrupos. Requiere confirmación.`,
  dominio: 'catalogo',
  tipo: 'escritura',
  permiso: 'catalogo:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['plantillas'],
  entrada: z.strictObject({ plantillaId: UUID, grupoId: UUID }),
  salida: z.object({ grupoId: z.string(), eliminado: z.boolean() }),
  proponer: async (e, ctx) => {
    await plantillaOrThrow(ctx.ex, e.plantillaId)
    const [grupo] = await ctx.ex.select({ id: s.plantillaGrupos.id, nombre: s.plantillaGrupos.nombre, plantillaEspacioId: s.plantillaGrupos.plantillaEspacioId }).from(s.plantillaGrupos).where(eq(s.plantillaGrupos.id, e.grupoId))
    if (!grupo || grupo.plantillaEspacioId !== e.plantillaId) throw new NoEncontrado('El grupo no existe en esa plantilla.')
    const [hijo] = await ctx.ex.select({ id: s.plantillaGrupos.id }).from(s.plantillaGrupos).where(eq(s.plantillaGrupos.padreId, e.grupoId)).limit(1)
    if (hijo) throw new ConflictoEstado(`El grupo "${grupo.nombre}" tiene subgrupos: elimínalos primero.`)
    return { resumen: `Eliminar el grupo "${grupo.nombre}"; sus ítems quedan sin grupo.`, payload: e }
  },
  aplicar: async (payload, tx, ctx) => {
    const e = payload as { plantillaId: string; grupoId: string }
    const eliminado = await eliminarGrupo(tx, e.grupoId)
    if (!eliminado) throw new ConflictoEstado('El grupo ya no se puede eliminar (no existe o tiene subgrupos).')
    await auditar(tx, ctx.usuario, 'plantilla.grupo_eliminar', 'plantilla_grupo', e.grupoId, { plantilla: e.plantillaId })
    return { grupoId: e.grupoId, eliminado }
  },
})

export const plantillaItemCrear = definir({
  nombre: 'catalogo.plantilla_item_crear',
  descripcion: `Agrega un ítem a una variante de plantilla. Ítem de catálogo: indica productoId (obtenido con catalogo.productos_buscar); sin precio propio. Ítem referencial (sin producto): indica precioUnitario y fuenteReferencial. Puede ir dentro de un grupo de la misma plantilla. Requiere confirmación.`,
  dominio: 'catalogo',
  tipo: 'escritura',
  permiso: 'catalogo:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['plantillas', 'productos'],
  entrada: z.strictObject({
    plantillaId: UUID,
    nombrePersonalizado: z.string().trim().min(1).max(160),
    cantidad: decimal.optional(),
    precioUnitario: precio.optional(),
    esReferencial: z.boolean().optional(),
    fuenteReferencial: z.enum(['electrodomestico', 'obra_civil', 'servicio_tercero', 'otro']).nullable().optional(),
    grupoReferencial: z.string().trim().min(1).max(80).optional(),
    orden: z.number().int().nonnegative().optional(),
    productoId: UUID.optional(),
    grupoId: UUID.optional(),
  }),
  salida: z.object({ itemId: z.string(), plantillaId: z.string() }),
  proponer: async (e, ctx) => {
    const origen = await plantillaOrThrow(ctx.ex, e.plantillaId)
    if (e.grupoId) {
      const [g] = await ctx.ex.select({ plantillaEspacioId: s.plantillaGrupos.plantillaEspacioId }).from(s.plantillaGrupos).where(eq(s.plantillaGrupos.id, e.grupoId))
      if (!g || g.plantillaEspacioId !== e.plantillaId) throw new NoEncontrado('El grupo no existe en esa plantilla.')
    }
    const esReferencial = e.esReferencial ?? false
    const valido = validarItemPlantilla({ catalogoId: e.productoId ?? null, esReferencial, fuenteReferencial: e.fuenteReferencial ?? null })
    if (!valido.ok) throw new EntradaInvalida(valido.error)
    if (e.precioUnitario !== undefined && !esReferencial) {
      throw new EntradaInvalida('El precio propio solo aplica a ítems referenciales; el precio de un ítem de catálogo viene del producto.')
    }
    if (e.productoId) await productoVigenteOrThrow(ctx.ex, e.productoId)
    const origenTxt = esReferencial ? `referencial (${e.precioUnitario ?? '0'})` : 'de catálogo'
    return {
      resumen: `Agregar el ítem "${e.nombrePersonalizado}" (${origenTxt}) a la plantilla "${origen.nombre}" (${origen.nombreVariante}).`,
      payload: e,
    }
  },
  aplicar: async (payload, tx, ctx) => {
    const e = payload as { plantillaId: string; grupoId?: string; productoId?: string } & Record<string, unknown>
    const { plantillaId, grupoId, productoId, ...resto } = e
    const item = await crearItem(tx, plantillaId, grupoId ?? null, {
      ...(resto as Omit<Parameters<typeof crearItem>[3], 'catalogoId'>),
      catalogoId: productoId ?? null,
    })
    await auditar(tx, ctx.usuario, 'plantilla.item_crear', 'plantilla_item', item.id, { plantilla: plantillaId, nombre: item.nombrePersonalizado })
    return { itemId: item.id, plantillaId }
  },
})

export const plantillaItemActualizar = definir({
  nombre: 'catalogo.plantilla_item_actualizar',
  descripcion: `Edita un ítem de una plantilla: nombre, cantidad, grupo, orden, producto de catálogo (productoId, obtenido con catalogo.productos_buscar) o, si es referencial, precio y fuente. Requiere confirmación.`,
  dominio: 'catalogo',
  tipo: 'escritura',
  permiso: 'catalogo:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['plantillas', 'productos'],
  entrada: z.strictObject({ plantillaId: UUID, itemId: UUID, ...CAMPOS_ITEM }),
  salida: z.object({ itemId: z.string(), plantillaId: z.string() }),
  proponer: async (e, ctx) => {
    const origen = await plantillaOrThrow(ctx.ex, e.plantillaId)
    const actual = await itemDePlantillaOrThrow(ctx.ex, e.itemId, e.plantillaId)
    if (e.grupoId) {
      const [g] = await ctx.ex.select({ plantillaEspacioId: s.plantillaGrupos.plantillaEspacioId }).from(s.plantillaGrupos).where(eq(s.plantillaGrupos.id, e.grupoId))
      if (!g || g.plantillaEspacioId !== e.plantillaId) throw new NoEncontrado('El grupo no existe en esa plantilla.')
    }
    const campos = Object.keys(cambiosDe(e, ['plantillaId', 'itemId']))
    if (campos.length === 0) throw new EntradaInvalida('Indica al menos un dato a cambiar.')
    const clase = claseResultanteItem(actual, { catalogoId: e.productoId, esReferencial: e.esReferencial, fuenteReferencial: e.fuenteReferencial, precioUnitario: e.precioUnitario })
    if (!clase.ok) throw new EntradaInvalida(clase.error)
    if (e.productoId) await productoVigenteOrThrow(ctx.ex, e.productoId)
    return { resumen: `Actualizar un ítem de la plantilla "${origen.nombre}" (${origen.nombreVariante}): ${campos.join(', ')}.`, payload: e }
  },
  aplicar: async (payload, tx, ctx) => {
    const e = payload as { plantillaId: string; itemId: string } & Record<string, unknown>
    await itemDePlantillaOrThrow(tx, e.itemId, e.plantillaId)
    const { plantillaId, itemId, grupoId, productoId, ...resto } = e as { plantillaId: string; itemId: string; grupoId?: string | null; productoId?: string | null } & Record<string, unknown>
    const actualizado = await actualizarItem(tx, itemId, {
      ...(resto as Record<string, unknown>),
      plantillaGrupoId: grupoId === undefined ? undefined : (grupoId ?? ''),
      catalogoId: productoId === undefined ? undefined : (productoId ?? ''),
    } as Parameters<typeof actualizarItem>[2])
    if (!actualizado) throw new NoEncontrado('El ítem ya no existe.')
    await auditar(tx, ctx.usuario, 'plantilla.item_actualizar', 'plantilla_item', itemId, { plantilla: plantillaId, campos: Object.keys(resto) })
    return { itemId, plantillaId }
  },
})

export const plantillaItemEliminar = definir({
  nombre: 'catalogo.plantilla_item_eliminar',
  descripcion: `Elimina un ítem de una plantilla. No afecta a los proyectos que ya lo materializaron. Requiere confirmación.`,
  dominio: 'catalogo',
  tipo: 'escritura',
  permiso: 'catalogo:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['plantillas'],
  entrada: z.strictObject({ plantillaId: UUID, itemId: UUID }),
  salida: z.object({ itemId: z.string(), eliminado: z.boolean() }),
  proponer: async (e, ctx) => {
    const origen = await plantillaOrThrow(ctx.ex, e.plantillaId)
    const it = await itemDePlantillaOrThrow(ctx.ex, e.itemId, e.plantillaId)
    return { resumen: `Quitar el ítem "${it.nombrePersonalizado}" de la plantilla "${origen.nombre}" (${origen.nombreVariante}).`, payload: e }
  },
  aplicar: async (payload, tx, ctx) => {
    const e = payload as { plantillaId: string; itemId: string }
    await itemDePlantillaOrThrow(tx, e.itemId, e.plantillaId)
    const eliminado = await eliminarItem(tx, e.itemId)
    await auditar(tx, ctx.usuario, 'plantilla.item_eliminar', 'plantilla_item', e.itemId, { plantilla: e.plantillaId })
    return { itemId: e.itemId, eliminado }
  },
})

export const OPERACIONES_PLANTILLAS = [
  plantillasListar,
  plantillaContenido,
  plantillaCrear,
  plantillaVarianteCrear,
  plantillaCabeceraActualizar,
  plantillaActualizar,
  plantillaVarianteEliminar,
  plantillaGrupoCrear,
  plantillaGrupoActualizar,
  plantillaGrupoEliminar,
  plantillaItemCrear,
  plantillaItemActualizar,
  plantillaItemEliminar,
] as const
