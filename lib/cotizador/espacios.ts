// Reglas de escritura de espacios y variantes.
// Extraídas de lib/data/actions/core.ts sin cambiar su lógica: las Server Actions del ERP y las operaciones del
// MCP llaman a estas mismas funciones (una sola regla). `tx` es la base o una transacción.
import { and, eq, inArray } from 'drizzle-orm'
import * as s from '@/lib/db/schema'
import { leerImagenes, urlsDe } from '@/lib/imagen/persistencia'
import { validarEntrada } from '@/lib/validacion/validar'
import { espacioCrearSchema, espacioActualizarSchema, jornadasSchema } from '@/lib/validacion/cotizador'
import { VarianteNoEliminableError } from '@/lib/data/errors'
import type { EspacioVariante } from '@/lib/data/contracts'
import type { Conexion } from './conexion'
import { fotosAGuardar } from './fotos'

export async function crearEspacioEn(
  tx: Conexion,
  data: Partial<EspacioVariante> & { proyectoId: string; nombreEspacio: string }
): Promise<EspacioVariante> {
  const validado = validarEntrada(espacioCrearSchema, data)
    let orden = validado.orden
    if (orden === undefined) {
      const existentes = await tx.select().from(s.espacioVariantes).where(eq(s.espacioVariantes.proyectoId, validado.proyectoId))
      orden = existentes.length
    }

    // DEC-7 (2026-09-05, plan_cotizador_tanstack_query.md): mismo contrato idempotente que
    // crearItemAction — id opcional cliente-generado + onConflictDoNothing ante reintentos.
    const [nuevo] = await tx.insert(s.espacioVariantes).values({
      id: validado.id,
      proyectoId: validado.proyectoId,
      nombreEspacio: validado.nombreEspacio,
      nombreVariante: validado.nombreVariante ?? 'Inicial',
      tipoEspacio: validado.tipoEspacio ?? null,
      activa: validado.activa ?? true,
      visibleEnPropuestaPublica: validado.visibleEnPropuestaPublica ?? true,
      orden,
      jornadasDesarrolloTecnico: validado.jornadasDesarrolloTecnico ?? '0',
      jornadasEnsamblajeTaller: validado.jornadasEnsamblajeTaller ?? '0',
      jornadasInstalacionObra: validado.jornadasInstalacionObra ?? '0',
    }).onConflictDoNothing({ target: s.espacioVariantes.id }).returning()

    if (nuevo) return nuevo as unknown as EspacioVariante
    if (!validado.id) throw new Error('crearEspacioAction: conflicto de id sin id de entrada')
    const [existente] = await tx.select().from(s.espacioVariantes).where(eq(s.espacioVariantes.id, validado.id))
    if (existente) return existente as unknown as EspacioVariante
    throw new Error('crearEspacioAction: conflicto de id sin fila existente')
}

export async function actualizarJornadasEn(
  tx: Conexion,
  id: string,
  jornadas: { jornadasDesarrolloTecnico: string; jornadasEnsamblajeTaller: string; jornadasInstalacionObra: string }
): Promise<EspacioVariante | null> {
  const validado = validarEntrada(jornadasSchema, jornadas)
  const [actualizado] = await tx.update(s.espacioVariantes).set(validado).where(eq(s.espacioVariantes.id, id)).returning()
  return (actualizado as unknown as EspacioVariante) ?? null
}

export async function actualizarEspacioEn(
  tx: Conexion,
  id: string,
  partial: Partial<Pick<EspacioVariante, 'nombreEspacio' | 'nombreVariante' | 'tipoEspacio' | 'descripcion' | 'activa' | 'visibleEnPropuestaPublica' | 'fotosEspacio' | 'fotosDisenio' | 'fotosReferencia' | 'imagenesEspacio' | 'imagenesDisenio' | 'imagenesReferencia'>>
): Promise<EspacioVariante | null> {
    const sanitized = { ...validarEntrada(espacioActualizarSchema, partial) };

    // Separar campos de metadata de campos descriptivos
    const { descripcion, fotosEspacio, fotosDisenio, fotosReferencia, imagenesEspacio, imagenesDisenio, imagenesReferencia, ...metadataFields } = sanitized;

    // 2026-10-29 (bug real "Guardar detalles no guarda nada"): "Detalles del espacio"
    // manda SOLO campos descriptivos, así que `metadataFields` viene vacío y Drizzle lanza
    // "No values to set" con `.set({})` — eso revertía la transacción COMPLETA y ni siquiera
    // se escribía el contenedor. Solo se actualiza la fila cuando hay algo que actualizar;
    // si no, se lee tal cual para poder devolver el espacio (hidratado) al cliente.
    let base: typeof s.espacioVariantes.$inferSelect;
    if (Object.keys(metadataFields).length > 0) {
      const [actualizado] = await tx.update(s.espacioVariantes).set(metadataFields).where(eq(s.espacioVariantes.id, id)).returning();
      if (!actualizado) return null;
      base = actualizado;
    } else {
      const [existente] = await tx.select().from(s.espacioVariantes).where(eq(s.espacioVariantes.id, id));
      if (!existente) return null;
      base = existente;
    }

    // Actualizar/crear contenedor descriptivo
    let contenedor: typeof s.contenedoresDescriptivos.$inferSelect | null = null;
    const hayFotos = [fotosEspacio, imagenesEspacio, fotosDisenio, imagenesDisenio, fotosReferencia, imagenesReferencia].some((v) => v !== undefined);
    if (descripcion !== undefined || hayFotos) {
      const patch: Partial<typeof s.contenedoresDescriptivos.$inferInsert> = { updatedAt: new Date().toISOString() };
      if (descripcion !== undefined) patch.descripcion = descripcion;
      if (fotosEspacio !== undefined || imagenesEspacio !== undefined) patch.fotosEspacio = fotosAGuardar(imagenesEspacio, fotosEspacio);
      if (fotosDisenio !== undefined || imagenesDisenio !== undefined) patch.fotosDisenio = fotosAGuardar(imagenesDisenio, fotosDisenio);
      if (fotosReferencia !== undefined || imagenesReferencia !== undefined) patch.fotosReferencia = fotosAGuardar(imagenesReferencia, fotosReferencia);

      const [existente] = await tx.select().from(s.contenedoresDescriptivos).where(eq(s.contenedoresDescriptivos.espacioVarianteId, id));

      if (existente) {
        const [actualizado] = await tx.update(s.contenedoresDescriptivos).set(patch).where(eq(s.contenedoresDescriptivos.id, existente.id)).returning();
        contenedor = actualizado ?? existente;
      } else {
        const [insertado] = await tx.insert(s.contenedoresDescriptivos).values({
          espacioVarianteId: id,
          grupoItemId: null,
          descripcion: descripcion ?? null,
          fotosEspacio: fotosAGuardar(imagenesEspacio, fotosEspacio),
          fotosDisenio: fotosAGuardar(imagenesDisenio, fotosDisenio),
          fotosReferencia: fotosAGuardar(imagenesReferencia, fotosReferencia),
        }).returning();
        contenedor = insertado ?? null;
      }
    }

    // Devuelve el espacio con los campos descriptivos proyectados: la UI los lee de acá
    // (EspacioVariante.descripcion/fotos* son "cargados opcionalmente") y `upsertEspacio`
    // reemplaza la fila completa en el cache al reconciliar la mutación optimista.
    return {
      ...(base as unknown as EspacioVariante),
      ...(contenedor
        ? {
            descripcion: contenedor.descripcion,
            fotosEspacio: urlsDe(contenedor.fotosEspacio),
            fotosDisenio: urlsDe(contenedor.fotosDisenio),
            fotosReferencia: urlsDe(contenedor.fotosReferencia),
            imagenesEspacio: leerImagenes(contenedor.fotosEspacio),
            imagenesDisenio: leerImagenes(contenedor.fotosDisenio),
            imagenesReferencia: leerImagenes(contenedor.fotosReferencia),
          }
        : {}),
    };
}

export async function marcarActivaEspacioEn(
  tx: Conexion,
  id: string
): Promise<EspacioVariante | null> {
    const [objetivo] = await tx.select().from(s.espacioVariantes).where(eq(s.espacioVariantes.id, id))
    if (!objetivo) return null
    const hermanos = await tx.select().from(s.espacioVariantes).where(and(
      eq(s.espacioVariantes.proyectoId, objetivo.proyectoId),
      eq(s.espacioVariantes.nombreEspacio, objetivo.nombreEspacio),
    ))
    for (const h of hermanos) {
      const deberiaEstarActiva = h.id === id
      if (h.activa !== deberiaEstarActiva) {
        await tx.update(s.espacioVariantes).set({ activa: deberiaEstarActiva }).where(eq(s.espacioVariantes.id, h.id))
      }
    }
    const [actualizado] = await tx.select().from(s.espacioVariantes).where(eq(s.espacioVariantes.id, id))
    return (actualizado as unknown as EspacioVariante) ?? null
}

export async function duplicarEspacioEn(
  tx: Conexion,
  id: string,
  opciones: { vacio: boolean; nuevoNombreEspacio?: string }
): Promise<EspacioVariante | null> {
    const [origen] = await tx.select().from(s.espacioVariantes).where(eq(s.espacioVariantes.id, id))
    if (!origen) return null

    const esGrupoNuevo = Boolean(opciones.nuevoNombreEspacio)
    const nombreEspacio = opciones.nuevoNombreEspacio ?? origen.nombreEspacio
    const nombreVariante = esGrupoNuevo ? origen.nombreVariante : `${origen.nombreVariante} (copia)`
    const hermanos = await tx.select().from(s.espacioVariantes).where(eq(s.espacioVariantes.proyectoId, origen.proyectoId))
    const nuevoOrden = hermanos.length

    const [nuevo] = await tx.insert(s.espacioVariantes).values({
      proyectoId: origen.proyectoId, nombreEspacio, nombreVariante, tipoEspacio: origen.tipoEspacio,
      activa: esGrupoNuevo, visibleEnPropuestaPublica: true, orden: nuevoOrden,
      jornadasDesarrolloTecnico: opciones.vacio ? '0' : origen.jornadasDesarrolloTecnico,
      jornadasEnsamblajeTaller: opciones.vacio ? '0' : origen.jornadasEnsamblajeTaller,
      jornadasInstalacionObra: opciones.vacio ? '0' : origen.jornadasInstalacionObra,
    }).returning()

    if (!opciones.vacio) {
      // Copiar contenedor descriptivo
      const [contenedorOrigen] = await tx.select().from(s.contenedoresDescriptivos).where(eq(s.contenedoresDescriptivos.espacioVarianteId, id))
      if (contenedorOrigen) {
        await tx.insert(s.contenedoresDescriptivos).values({
          espacioVarianteId: nuevo.id,
          grupoItemId: null,
          descripcion: contenedorOrigen.descripcion,
          fotosEspacio: contenedorOrigen.fotosEspacio,
          fotosDisenio: contenedorOrigen.fotosDisenio,
          fotosReferencia: contenedorOrigen.fotosReferencia,
        })
      }

      // Copiar items
      const itemsOrigen = await tx.select().from(s.itemsVariante).where(eq(s.itemsVariante.varianteId, id))
      if (itemsOrigen.length > 0) {
        await tx.insert(s.itemsVariante).values(itemsOrigen.map(i => ({ ...i, id: undefined, varianteId: nuevo.id })))
      }

      // Copiar grupos (sin artefactos legacy, que pasan a contenedoresArtefactos)
      const gruposOrigen = await tx.select().from(s.gruposItem).where(eq(s.gruposItem.espacioVarianteId, id))
      const mapaGruposOld2New = new Map<string, string>()
      for (const grupo of gruposOrigen) {
        const [grupoNuevo] = await tx.insert(s.gruposItem).values({
          espacioVarianteId: nuevo.id,
          nombre: grupo.nombre,
          padreId: null, // Se actualiza después
          orden: grupo.orden,
        }).returning()
        mapaGruposOld2New.set(grupo.id, grupoNuevo.id)
      }
      // Actualizar padreId de subgrupos
      for (const grupo of gruposOrigen) {
        if (grupo.padreId && mapaGruposOld2New.has(grupo.padreId)) {
          const nuevoGrupoId = mapaGruposOld2New.get(grupo.id)
          if (nuevoGrupoId) {
            await tx.update(s.gruposItem).set({ padreId: mapaGruposOld2New.get(grupo.padreId) }).where(eq(s.gruposItem.id, nuevoGrupoId))
          }
        }
      }
    }

    return nuevo as unknown as EspacioVariante
}

/**
 * Comprueba que el espacio se puede eliminar sin escribir nada: lanza VarianteNoEliminableError si tiene lista de
 * materiales (BOM) o módulos de producción. La usan eliminarEspacioEn (antes de borrar) y el MCP (al proponer).
 */
export async function verificarEspacioEliminable(tx: Conexion, id: string): Promise<void> {
    const items = await tx.select({ id: s.itemsVariante.id }).from(s.itemsVariante).where(eq(s.itemsVariante.varianteId, id))

    if (items.length > 0) {
      const idsItems = items.map((it) => it.id)
      const bomVinculado = await tx.select({ id: s.bomMaterial.id }).from(s.bomMaterial).where(inArray(s.bomMaterial.itemVarianteId, idsItems))
      if (bomVinculado.length > 0) {
        throw new VarianteNoEliminableError(
          'Esta variante ya tiene lista de materiales (BOM) y no puede eliminarse: cuenta en producción.',
        )
      }
    }

    const modulosVinculados = await tx.select({ id: s.modulos.id }).from(s.modulos).where(eq(s.modulos.espacioVarianteId, id))
    if (modulosVinculados.length > 0) {
      throw new VarianteNoEliminableError(
        'Esta variante tiene módulos asociados y no puede eliminarse: cuenta en producción.',
      )
    }
}

export async function eliminarEspacioEn(
  tx: Conexion,
  id: string
): Promise<boolean> {
    await verificarEspacioEliminable(tx, id)

    // t-172: los acabados de un espacio se guardan en `espacio_variante_acabados`
    // (puente INSTANCIA) — tabla separada creada para la cotización. Debe borrarse
    // en cascada al eliminar la variante, igual que artefactos e ítems; de lo
    // contrario la FK puede impedir el DELETE o, en este caso concreto, puede
    // haber datos antiguos que bloquean la eliminación por integridad si no
    // limpiamos primero.
    await tx.delete(s.espacioVarianteAcabados).where(eq(s.espacioVarianteAcabados.espacioVarianteId, id))
    await tx.delete(s.espaciosArtefactos).where(eq(s.espaciosArtefactos.espacioVarianteId, id))
    await tx.delete(s.itemsVariante).where(eq(s.itemsVariante.varianteId, id))

    // 2026-10-29 (Fase 2/3): grupos_item y contenedores_descriptivos tienen FK SIN cascade
    // hacia espacio_variantes/grupos_item, así que sin esta limpieza el DELETE del espacio
    // revienta con violación de FK (y deja el espacio imposible de borrar). Se borran primero
    // los hijos de los contenedores (contenedores_artefactos) y luego los contenedores.
    const grupos = await tx.select({ id: s.gruposItem.id }).from(s.gruposItem).where(eq(s.gruposItem.espacioVarianteId, id))
    const idsGrupos = grupos.map((g) => g.id)
    const contenedoresEspacio = await tx.select({ id: s.contenedoresDescriptivos.id }).from(s.contenedoresDescriptivos).where(eq(s.contenedoresDescriptivos.espacioVarianteId, id))
    const contenedoresGrupo = idsGrupos.length > 0
      ? await tx.select({ id: s.contenedoresDescriptivos.id }).from(s.contenedoresDescriptivos).where(inArray(s.contenedoresDescriptivos.grupoItemId, idsGrupos))
      : []
    const idsContenedores = [...contenedoresEspacio, ...contenedoresGrupo].map((c) => c.id)
    if (idsContenedores.length > 0) {
      await tx.delete(s.contenedoresArtefactos).where(inArray(s.contenedoresArtefactos.contenedorDescriptivoId, idsContenedores))
      await tx.delete(s.contenedoresDescriptivos).where(inArray(s.contenedoresDescriptivos.id, idsContenedores))
    }
    if (idsGrupos.length > 0) {
      await tx.delete(s.gruposItem).where(inArray(s.gruposItem.id, idsGrupos))
    }

    const [eliminado] = await tx.delete(s.espacioVariantes).where(eq(s.espacioVariantes.id, id)).returning({ id: s.espacioVariantes.id })
    return Boolean(eliminado)
}

