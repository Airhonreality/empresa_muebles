// Descripción y fotos del contenedor descriptivo de un grupo de ítems (el texto que ve la propuesta). Reglas extraídas de
// lib/data/actions/core.ts sin cambiar su lógica: las Server Actions del ERP (obtenerContenedorDescriptivoGrupoAction,
// actualizarContenedorDescriptivoGrupoAction) y las operaciones del MCP (ficha.grupo_descripcion_*) llaman a estas
// mismas funciones. El MCP escribe solo texto: las fotos son binarias y no entran por MCP.
import { eq } from 'drizzle-orm'
import * as s from '@/lib/db/schema'
import type { ContenedorDescriptivo } from '@/lib/data/contracts'
import { fotosAGuardar } from './fotos'
import type { Conexion } from './conexion'

export type CambiosDescripcionGrupo = Partial<Pick<ContenedorDescriptivo, 'descripcion' | 'fotosEspacio' | 'fotosDisenio' | 'fotosReferencia'>>

/** Contenedor descriptivo del grupo, o null si el grupo todavía no tiene (el editor lo trata como texto vacío). */
export async function leerDescripcionGrupoEn(ex: Conexion, grupoItemId: string): Promise<ContenedorDescriptivo | null> {
  const [contenedor] = await ex
    .select()
    .from(s.contenedoresDescriptivos)
    .where(eq(s.contenedoresDescriptivos.grupoItemId, grupoItemId))
    .limit(1)
  return (contenedor as unknown as ContenedorDescriptivo) ?? null
}

/** Crea el contenedor si el grupo no tiene; si ya lo tiene, cambia solo los campos enviados (los undefined no se tocan). */
export async function actualizarDescripcionGrupoEn(
  tx: Conexion,
  grupoItemId: string,
  cambios: CambiosDescripcionGrupo,
): Promise<ContenedorDescriptivo> {
  // Sanitizar URLs de fotos
  const sanitized = {
    descripcion: cambios.descripcion,
    fotosEspacio: cambios.fotosEspacio ? fotosAGuardar(undefined, cambios.fotosEspacio) : undefined,
    fotosDisenio: cambios.fotosDisenio ? fotosAGuardar(undefined, cambios.fotosDisenio) : undefined,
    fotosReferencia: cambios.fotosReferencia ? fotosAGuardar(undefined, cambios.fotosReferencia) : undefined,
  }

  // Buscar contenedor existente
  const [contenedor] = await tx
    .select()
    .from(s.contenedoresDescriptivos)
    .where(eq(s.contenedoresDescriptivos.grupoItemId, grupoItemId))

  if (!contenedor) {
    // Crear contenedor nuevo si no existe
    const [nuevo] = await tx
      .insert(s.contenedoresDescriptivos)
      .values({
        grupoItemId,
        espacioVarianteId: null,
        ...Object.fromEntries(
          Object.entries(sanitized).filter(([, v]) => v !== undefined)
        ),
      })
      .returning()
    return nuevo as unknown as ContenedorDescriptivo
  }

  // Actualizar existente
  const [actualizado] = await tx
    .update(s.contenedoresDescriptivos)
    .set({
      ...Object.fromEntries(
        Object.entries(sanitized).filter(([, v]) => v !== undefined)
      ),
      updatedAt: new Date().toISOString(),
    })
    .where(eq(s.contenedoresDescriptivos.id, contenedor.id))
    .returning()

  return actualizado as unknown as ContenedorDescriptivo
}
