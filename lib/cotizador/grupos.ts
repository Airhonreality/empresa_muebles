// Reglas de escritura de grupos de ítems (árbol espacio → grupo → subgrupo).
// Extraídas de lib/data/actions/core.ts sin cambiar su lógica: las Server Actions del ERP y las operaciones del
// MCP llaman a estas mismas funciones (una sola regla). `tx` es la base o una transacción.
import { and, eq, inArray, isNull } from 'drizzle-orm'
import * as s from '@/lib/db/schema'
import type { GrupoItem } from '@/lib/data/contracts'
import type { Conexion } from './conexion'

export async function crearGrupoItemEn(
  tx: Conexion,
  espacioVarianteId: string,
  nombre: string,
  padreId: string | null = null
): Promise<GrupoItem> {
    const hermanos = await tx.select().from(s.gruposItem).where(
      padreId
        ? and(eq(s.gruposItem.espacioVarianteId, espacioVarianteId), eq(s.gruposItem.padreId, padreId))
        : and(eq(s.gruposItem.espacioVarianteId, espacioVarianteId), isNull(s.gruposItem.padreId))
    )
    const [nuevo] = await tx.insert(s.gruposItem).values({
      espacioVarianteId,
      nombre,
      padreId,
      orden: hermanos.length,
    }).returning()
    return nuevo as unknown as GrupoItem
}

export async function actualizarGrupoItemEn(
  tx: Conexion,
  id: string,
  cambios: Partial<Pick<GrupoItem, 'nombre' | 'padreId' | 'orden' | 'jornadasDesarrolloTecnico' | 'jornadasEnsamblajeTaller' | 'jornadasInstalacionObra' | 'estado'>>
): Promise<GrupoItem | null> {
    const [actualizado] = await tx.update(s.gruposItem).set({
      ...cambios,
      updatedAt: new Date().toISOString(),
    }).where(eq(s.gruposItem.id, id)).returning()
    return (actualizado as unknown as GrupoItem) ?? null
}

export async function eliminarGrupoItemEn(
  tx: Conexion,
  id: string
): Promise<boolean> {
    const [grupo] = await tx.select().from(s.gruposItem).where(eq(s.gruposItem.id, id))
    if (!grupo) return false

    const [subgrupo] = await tx.select({ id: s.gruposItem.id }).from(s.gruposItem).where(eq(s.gruposItem.padreId, id)).limit(1)
    if (subgrupo) return false

    await tx.update(s.itemsVariante).set({ grupoItemId: null, updatedAt: new Date().toISOString() }).where(eq(s.itemsVariante.grupoItemId, id))

    // 2026-10-29: el contenedor descriptivo del grupo tiene FK sin cascade — hay que
    // borrar sus artefactos y el contenedor antes del grupo, o el DELETE falla.
    const contenedores = await tx.select({ id: s.contenedoresDescriptivos.id }).from(s.contenedoresDescriptivos).where(eq(s.contenedoresDescriptivos.grupoItemId, id))
    if (contenedores.length > 0) {
      const ids = contenedores.map((c) => c.id)
      await tx.delete(s.contenedoresArtefactos).where(inArray(s.contenedoresArtefactos.contenedorDescriptivoId, ids))
      await tx.delete(s.contenedoresDescriptivos).where(inArray(s.contenedoresDescriptivos.id, ids))
    }

    const [eliminado] = await tx.delete(s.gruposItem).where(eq(s.gruposItem.id, id)).returning({ id: s.gruposItem.id })
    return Boolean(eliminado)
}

/**
 * Copia un grupo con sus ítems y su contenedor descriptivo (texto y fotos): la copia se llama "<nombre> (copia)",
 * va al final de sus hermanos y queda en estado temporal. Devuelve null si el grupo no existe.
 * Misma regla que duplicarGrupoAction del ERP (lib/data/actions/core.ts): la Server Action y el MCP llaman a esta función.
 */
export async function duplicarGrupoEn(tx: Conexion, grupoId: string): Promise<GrupoItem | null> {
  const [grupoOrigen] = await tx.select().from(s.gruposItem).where(eq(s.gruposItem.id, grupoId))
  if (!grupoOrigen) return null

  // Obtener hermanos para calcular nuevo orden
  const hermanos = await tx.select().from(s.gruposItem).where(
    grupoOrigen.padreId
      ? and(eq(s.gruposItem.espacioVarianteId, grupoOrigen.espacioVarianteId), eq(s.gruposItem.padreId, grupoOrigen.padreId))
      : and(eq(s.gruposItem.espacioVarianteId, grupoOrigen.espacioVarianteId), isNull(s.gruposItem.padreId))
  )

  // Crear el grupo duplicado
  const [grupoNuevo] = await tx.insert(s.gruposItem).values({
    espacioVarianteId: grupoOrigen.espacioVarianteId,
    nombre: `${grupoOrigen.nombre} (copia)`,
    padreId: grupoOrigen.padreId,
    orden: hermanos.length,
    jornadasDesarrolloTecnico: grupoOrigen.jornadasDesarrolloTecnico,
    jornadasEnsamblajeTaller: grupoOrigen.jornadasEnsamblajeTaller,
    jornadasInstalacionObra: grupoOrigen.jornadasInstalacionObra,
    estado: 'temporal',
    productoCatalogoId: null,
  }).returning()

  if (!grupoNuevo) return null

  // Copiar contenedor descriptivo si existe
  const [contenedorOrigen] = await tx.select().from(s.contenedoresDescriptivos).where(eq(s.contenedoresDescriptivos.grupoItemId, grupoId))
  if (contenedorOrigen) {
    await tx.insert(s.contenedoresDescriptivos).values({
      espacioVarianteId: null,
      grupoItemId: grupoNuevo.id,
      descripcion: contenedorOrigen.descripcion,
      fotosEspacio: contenedorOrigen.fotosEspacio,
      fotosDisenio: contenedorOrigen.fotosDisenio,
      fotosReferencia: contenedorOrigen.fotosReferencia,
    })
  }

  // Copiar items del grupo (id nuevo: el de la fila origen no se reutiliza)
  const itemsOrigen = await tx.select().from(s.itemsVariante).where(eq(s.itemsVariante.grupoItemId, grupoId))
  if (itemsOrigen.length > 0) {
    const copias: (typeof s.itemsVariante.$inferInsert)[] = itemsOrigen.map((item) => ({
      ...item,
      id: undefined,
      grupoItemId: grupoNuevo.id,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }))
    await tx.insert(s.itemsVariante).values(copias)
  }

  return grupoNuevo as unknown as GrupoItem
}

