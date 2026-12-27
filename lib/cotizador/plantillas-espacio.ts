// Plantillas de espacio: guardar un espacio de una cotización como plantilla y materializar una plantilla en una
// cotización. Reglas extraídas de lib/data/actions/core.ts sin cambiar su lógica: las Server Actions del ERP
// (guardarEspacioComoPlantillaAction, materializarPlantillaAction) y las operaciones del MCP
// (ficha.espacio_guardar_plantilla, ficha.espacio_desde_plantilla) llaman a estas mismas funciones. `tx` es la base o
// una transacción.
import { and, eq, inArray, isNull } from 'drizzle-orm'
import * as s from '@/lib/db/schema'
import type { PlantillaEspacio } from '@/lib/data/contracts'
import { calcularTotalLinea } from '@/lib/dinero/calculo'
import { mensajeNombrePlantillaDuplicado, nombreDePlantillaDuplicado } from './plantilla-nombre'
import { normalizarItemParaPlantilla, validarItemPlantilla } from './plantilla-items'
import type { Conexion } from './conexion'

/** Regla de plantilla violada. `tipo` dice si es un dato inválido de la petición ('entrada') o un choque con lo que ya
 *  existe ('conflicto'). El texto del mensaje es el mismo que muestra el ERP. */
export class ReglaPlantillaError extends Error {
  readonly tipo: 'entrada' | 'conflicto'

  constructor(mensaje: string, tipo: 'entrada' | 'conflicto' = 'entrada') {
    super(mensaje)
    this.name = 'ReglaPlantillaError'
    this.tipo = tipo
  }
}

/** Orden de variantes: la fila de referencia primero, el resto por nombreVariante. */
function ordenarVariantesOrigenPrimero<T extends { id: string; nombreVariante: string | null }>(origenId: string) {
  return (a: T, b: T): number => {
    if (a.id === origenId) return -1
    if (b.id === origenId) return 1
    return (a.nombreVariante ?? '').localeCompare(b.nombreVariante ?? '')
  }
}

/** Guarda TODAS las variantes del espacio (mismo proyecto y nombre_espacio que la variante origen) como variantes de una
 *  plantilla con el mismo nombre. Conserva catalogo_id de cada ítem; el precio de catálogo no se copia a la plantilla.
 *  Devuelve la plantilla de la variante origen y cuántas variantes se guardaron. */
export async function guardarEspacioComoPlantillaEn(
  tx: Conexion,
  espacioId: string,
  nombre: string,
): Promise<{ plantilla: PlantillaEspacio; variantes: number }> {
  const [origen] = await tx.select().from(s.espacioVariantes).where(eq(s.espacioVariantes.id, espacioId))
  if (!origen) throw new Error(`Espacio no encontrado: ${espacioId}`)

  // Otra plantilla no puede llamarse igual (H3): se rechaza antes de copiar nada.
  const existentes = await tx.select({ nombre: s.plantillasEspacio.nombre }).from(s.plantillasEspacio)
  if (nombreDePlantillaDuplicado(nombre, existentes.map((e) => e.nombre))) {
    throw new ReglaPlantillaError(mensajeNombrePlantillaDuplicado(nombre), 'conflicto')
  }
  const variantesEspacio = (await tx.select().from(s.espacioVariantes).where(and(
    eq(s.espacioVariantes.proyectoId, origen.proyectoId),
    eq(s.espacioVariantes.nombreEspacio, origen.nombreEspacio),
  ))).sort(ordenarVariantesOrigenPrimero(origen.id))

  let plantillaOrigen: PlantillaEspacio | null = null

  for (const variante of variantesEspacio) {
    const [plantilla] = await tx.insert(s.plantillasEspacio).values({
      nombre: nombre,
      nombreVariante: variante.nombreVariante || 'Inicial',
      tipoEspacio: variante.tipoEspacio ?? '',
      orden: 0,
      activa: true,
      jornadasDesarrolloTecnico: variante.jornadasDesarrolloTecnico ?? '0',
      jornadasEnsamblajeTaller: variante.jornadasEnsamblajeTaller ?? '0',
      jornadasInstalacionObra: variante.jornadasInstalacionObra ?? '0',
    }).returning()
    if (!plantilla) throw new Error('No se pudo crear la plantilla')
    if (variante.id === origen.id) plantillaOrigen = plantilla as unknown as PlantillaEspacio

    const grupos = await tx.select().from(s.gruposItem).where(eq(s.gruposItem.espacioVarianteId, variante.id))
    const items = await tx.select().from(s.itemsVariante).where(and(
      eq(s.itemsVariante.varianteId, variante.id),
      eq(s.itemsVariante.anulado, false),
    ))

    // Reglas de ítem de plantilla al copiar (normalizarItemParaPlantilla): catálogo sin referencial ni fuente;
    // referencial sin producto con fuente por defecto. Lo no copiable se rechaza antes de insertar.
    const itemsPlantilla = items.map((it) => {
      const normalizado = normalizarItemParaPlantilla({ catalogoId: it.catalogoId, esReferencial: it.esReferencial, fuenteReferencial: it.fuenteReferencial })
      if (!normalizado) {
        throw new ReglaPlantillaError(`El ítem "${it.nombrePersonalizado ?? ''}" no tiene producto de catálogo ni es referencial con fuente válida; no se puede guardar como plantilla.`)
      }
      const copia = { ...it, ...normalizado }
      const resultado = validarItemPlantilla({ catalogoId: copia.catalogoId, esReferencial: copia.esReferencial, fuenteReferencial: copia.fuenteReferencial })
      if (!resultado.ok) throw new ReglaPlantillaError(resultado.error)
      return copia
    })

    const mapaGruposOld2New = new Map<string, string>()
    const gruposOrdenados = [...grupos].sort((a, b) => {
      const depth = (g: typeof grupos[0], visited = new Set<string>()): number => {
        if (!g.padreId || visited.has(g.id)) return 0
        visited.add(g.id)
        const padre = grupos.find((x) => x.id === g.padreId)
        return padre ? 1 + depth(padre, visited) : 0
      }
      return depth(a) - depth(b)
    })
    for (const grupo of gruposOrdenados) {
      const nuevoPadreId = grupo.padreId ? mapaGruposOld2New.get(grupo.padreId) ?? null : null
      const [grupoNuevo] = await tx.insert(s.plantillaGrupos).values({
        plantillaEspacioId: plantilla.id,
        nombre: grupo.nombre,
        padreId: nuevoPadreId,
        orden: grupo.orden,
        jornadasDesarrolloTecnico: grupo.jornadasDesarrolloTecnico,
        jornadasEnsamblajeTaller: grupo.jornadasEnsamblajeTaller,
        jornadasInstalacionObra: grupo.jornadasInstalacionObra,
      }).returning()
      if (grupoNuevo) mapaGruposOld2New.set(grupo.id, grupoNuevo.id)
    }

    if (itemsPlantilla.length > 0) {
      await tx.insert(s.plantillaItems).values(itemsPlantilla.map((it) => ({
        id: undefined,
        plantillaEspacioId: plantilla.id,
        plantillaGrupoId: it.grupoItemId ? mapaGruposOld2New.get(it.grupoItemId) ?? null : null,
        catalogoId: it.catalogoId ?? null,
        nombrePersonalizado: it.nombrePersonalizado ?? '',
        cantidad: it.cantidad,
        precioUnitario: it.catalogoId ? '0' : it.precioUnitario,
        esReferencial: it.esReferencial,
        fuenteReferencial: it.fuenteReferencial,
        grupoReferencial: it.grupoReferencial,
      })))
    }
  }

  if (!plantillaOrigen) throw new Error('No se pudo crear la plantilla de la variante origen')
  return { plantilla: plantillaOrigen, variantes: variantesEspacio.length }
}

/** Materializa TODAS las variantes de la plantilla como variantes del mismo espacio en el proyecto (mismo nombre_espacio).
 *  Snapshot: los ítems de catálogo toman nombre y precio vigentes del producto en este momento; la copia no queda enlazada
 *  a la plantilla. Devuelve el id del espacio de la variante de referencia (la que queda activa). */
export async function materializarPlantillaEn(
  tx: Conexion,
  plantillaEspacioId: string,
  proyectoId: string,
): Promise<{ espacioOrigenId: string; espaciosCreados: number }> {
  const [origen] = await tx.select().from(s.plantillasEspacio).where(eq(s.plantillasEspacio.id, plantillaEspacioId))
  if (!origen) throw new Error(`Plantilla no encontrada: ${plantillaEspacioId}`)

  const variantes = (await tx.select().from(s.plantillasEspacio).where(eq(s.plantillasEspacio.nombre, origen.nombre)))
    .sort(ordenarVariantesOrigenPrimero(origen.id))

  // Carga previa de grupos e ítems de todas las variantes para resolver catálogo en una sola consulta.
  const datos = []
  for (const v of variantes) {
    const grupos = await tx.select().from(s.plantillaGrupos).where(eq(s.plantillaGrupos.plantillaEspacioId, v.id))
    const items = await tx.select().from(s.plantillaItems).where(eq(s.plantillaItems.plantillaEspacioId, v.id))
    datos.push({ v, grupos, items })
  }
  const idsCatalogo = [...new Set(datos.flatMap((d) => d.items.flatMap((it) => (it.catalogoId ? [it.catalogoId] : []))))]
  const productos = idsCatalogo.length === 0 ? [] : await tx.select({
    id: s.productosCatalogo.id,
    descripcion: s.productosCatalogo.descripcion,
    precioPublico: s.productosCatalogo.precioPublico,
  }).from(s.productosCatalogo).where(inArray(s.productosCatalogo.id, idsCatalogo))
  const mapaProductos = new Map(productos.map((p) => [p.id, p]))

  const hermanos = await tx.select().from(s.espacioVariantes).where(eq(s.espacioVariantes.proyectoId, proyectoId))
  const ordenNuevo = hermanos.length

  let espacioOrigenId: string | null = null
  for (const { v, grupos, items } of datos) {
    const [nuevoEspacio] = await tx.insert(s.espacioVariantes).values({
      proyectoId,
      nombreEspacio: origen.nombre,
      nombreVariante: v.nombreVariante,
      tipoEspacio: v.tipoEspacio,
      // Una sola variante activa por espacio: la de referencia.
      activa: v.id === origen.id,
      visibleEnPropuestaPublica: true,
      orden: ordenNuevo,
      jornadasDesarrolloTecnico: v.jornadasDesarrolloTecnico,
      jornadasEnsamblajeTaller: v.jornadasEnsamblajeTaller,
      jornadasInstalacionObra: v.jornadasInstalacionObra,
      plantillaEspacioId: v.id,
    }).returning()
    if (!nuevoEspacio) throw new Error('No se pudo crear el espacio de destino')
    if (v.id === origen.id) espacioOrigenId = nuevoEspacio.id

    const espacioId = nuevoEspacio.id

    const mapaGruposOld2New = new Map<string, string>()
    const gruposOrdenados = [...grupos].sort((a, b) => {
      const depth = (g: typeof grupos[0], visited = new Set<string>()): number => {
        if (!g.padreId || visited.has(g.id)) return 0
        visited.add(g.id)
        const padre = grupos.find((x) => x.id === g.padreId)
        return padre ? 1 + depth(padre, visited) : 0
      }
      return depth(a) - depth(b)
    })
    for (const grupo of gruposOrdenados) {
      const nuevoPadreId = grupo.padreId ? mapaGruposOld2New.get(grupo.padreId) ?? null : null
      const [grupoNuevo] = await tx.insert(s.gruposItem).values({
        espacioVarianteId: espacioId,
        nombre: grupo.nombre,
        padreId: nuevoPadreId,
        orden: grupo.orden,
        jornadasDesarrolloTecnico: grupo.jornadasDesarrolloTecnico,
        jornadasEnsamblajeTaller: grupo.jornadasEnsamblajeTaller,
        jornadasInstalacionObra: grupo.jornadasInstalacionObra,
        estado: 'temporal',
        productoCatalogoId: null,
      }).returning()
      if (grupoNuevo) mapaGruposOld2New.set(grupo.id, grupoNuevo.id)
    }

    if (items.length > 0) {
      await tx.insert(s.itemsVariante).values(items.map((it) => {
        const producto = it.catalogoId ? mapaProductos.get(it.catalogoId) : undefined
        if (it.catalogoId && !producto) {
          throw new Error(`Producto de catálogo no encontrado para el ítem "${it.nombrePersonalizado}": ${it.catalogoId}`)
        }
        // Snapshot del precio vigente del catálogo (mismo campo que usa el cotizador: precioPublico).
        const precioUnitario = producto ? (producto.precioPublico ?? '0') : it.precioUnitario
        return {
          id: undefined,
          varianteId: espacioId,
          catalogoId: it.catalogoId ?? null,
          nombrePersonalizado: producto ? producto.descripcion : it.nombrePersonalizado,
          cantidad: it.cantidad,
          precioUnitario,
          // Misma regla que crearItemAction/actualizarItemAction: cantidad x precio, redondeado a pesos.
          // Con NULL el material desaparecía del resumen ERP y de la propuesta pública.
          totalLinea: String(calcularTotalLinea(it.cantidad, precioUnitario)),
          anulado: false,
          esReferencial: it.esReferencial,
          fuenteReferencial: it.fuenteReferencial,
          grupoReferencial: it.grupoReferencial,
          comentario: null,
          grupoItemId: it.plantillaGrupoId ? mapaGruposOld2New.get(it.plantillaGrupoId) ?? null : null,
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
        }
      }))
    }
  }

  if (!espacioOrigenId) throw new Error('No se pudo materializar la variante de referencia')
  return { espacioOrigenId, espaciosCreados: datos.length }
}

/** Inserta el contenido (grupos e ítems) de UNA variante de plantilla DENTRO de una variante de espacio ya existente.
 *  No crea espacios: agrega los grupos al final de los hermanos del mismo padre y los ítems al final de la variante
 *  destino, con el mismo criterio de snapshot de precio de catálogo que materializarPlantillaEn. Devuelve los conteos
 *  creados. */
export async function insertarPlantillaEnVarianteEn(
  tx: Conexion,
  plantillaEspacioId: string,
  espacioVarianteId: string,
): Promise<{ gruposCreados: number; itemsCreados: number }> {
  const [origen] = await tx.select().from(s.plantillasEspacio).where(eq(s.plantillasEspacio.id, plantillaEspacioId))
  if (!origen) throw new Error(`Plantilla no encontrada: ${plantillaEspacioId}`)
  const [varianteDestino] = await tx.select({ id: s.espacioVariantes.id }).from(s.espacioVariantes).where(eq(s.espacioVariantes.id, espacioVarianteId))
  if (!varianteDestino) throw new Error(`Espacio no encontrado: ${espacioVarianteId}`)

  const grupos = await tx.select().from(s.plantillaGrupos).where(eq(s.plantillaGrupos.plantillaEspacioId, plantillaEspacioId))
  const items = await tx.select().from(s.plantillaItems).where(eq(s.plantillaItems.plantillaEspacioId, plantillaEspacioId))

  const idsCatalogo = [...new Set(items.flatMap((it) => (it.catalogoId ? [it.catalogoId] : [])))]
  const productos = idsCatalogo.length === 0 ? [] : await tx.select({
    id: s.productosCatalogo.id,
    descripcion: s.productosCatalogo.descripcion,
    precioPublico: s.productosCatalogo.precioPublico,
  }).from(s.productosCatalogo).where(inArray(s.productosCatalogo.id, idsCatalogo))
  const mapaProductos = new Map(productos.map((p) => [p.id, p]))

  // Grupos existentes de la variante destino: sus raíces definen la ordenación base y cada padre nuevo
  // arranca su propia secuencia (los hijos se insertan en el orden relativo que trae la plantilla).
  const gruposDestino = await tx.select({ id: s.gruposItem.id, padreId: s.gruposItem.padreId, orden: s.gruposItem.orden })
    .from(s.gruposItem).where(eq(s.gruposItem.espacioVarianteId, espacioVarianteId))
  const hermanosPorPadre = new Map<string | null, { id: string; orden: number }[]>()
  for (const g of gruposDestino) {
    const lista = hermanosPorPadre.get(g.padreId) ?? []
    lista.push({ id: g.id, orden: g.orden })
    hermanosPorPadre.set(g.padreId, lista)
  }

  const mapaGruposOld2New = new Map<string, string>()
  const gruposOrdenados = [...grupos].sort((a, b) => {
    const depth = (g: typeof grupos[0], visited = new Set<string>()): number => {
      if (!g.padreId || visited.has(g.id)) return 0
      visited.add(g.id)
      const padre = grupos.find((x) => x.id === g.padreId)
      return padre ? 1 + depth(padre, visited) : 0
    }
    return depth(a) - depth(b)
  })
  for (const grupo of gruposOrdenados) {
    const nuevoPadreId = grupo.padreId ? mapaGruposOld2New.get(grupo.padreId) ?? null : null
    // orden: los grupos nuevos se agregan al final de los hermanos que ya tuviera ese padre en la variante destino.
    const hermanosExistentes = (hermanosPorPadre.get(nuevoPadreId) ?? []).length
    const [grupoNuevo] = await tx.insert(s.gruposItem).values({
      espacioVarianteId,
      nombre: grupo.nombre,
      padreId: nuevoPadreId,
      orden: hermanosExistentes + grupo.orden,
      jornadasDesarrolloTecnico: grupo.jornadasDesarrolloTecnico,
      jornadasEnsamblajeTaller: grupo.jornadasEnsamblajeTaller,
      jornadasInstalacionObra: grupo.jornadasInstalacionObra,
      estado: 'temporal',
      productoCatalogoId: null,
    }).returning()
    if (grupoNuevo) mapaGruposOld2New.set(grupo.id, grupoNuevo.id)
  }

  let itemsCreados = 0
  if (items.length > 0) {
    const valores = items.map((it) => {
      const producto = it.catalogoId ? mapaProductos.get(it.catalogoId) : undefined
      if (it.catalogoId && !producto) {
        throw new Error(`Producto de catálogo no encontrado para el ítem "${it.nombrePersonalizado}": ${it.catalogoId}`)
      }
      const precioUnitario = producto ? (producto.precioPublico ?? '0') : it.precioUnitario
      return {
        id: undefined,
        varianteId: espacioVarianteId,
        catalogoId: it.catalogoId ?? null,
        nombrePersonalizado: producto ? producto.descripcion : it.nombrePersonalizado,
        cantidad: it.cantidad,
        precioUnitario,
        totalLinea: String(calcularTotalLinea(it.cantidad, precioUnitario)),
        anulado: false,
        esReferencial: it.esReferencial,
        fuenteReferencial: it.fuenteReferencial,
        grupoReferencial: it.grupoReferencial,
        comentario: null,
        grupoItemId: it.plantillaGrupoId ? mapaGruposOld2New.get(it.plantillaGrupoId) ?? null : null,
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
      }
    })
    await tx.insert(s.itemsVariante).values(valores)
    itemsCreados = valores.length
  }

  return { gruposCreados: mapaGruposOld2New.size, itemsCreados }
}
