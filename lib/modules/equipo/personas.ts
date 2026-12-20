// Reglas de personas y roles del equipo. Única fuente: la usan las server actions del ERP (lib/data/actions/f3.ts)
// y las operaciones MCP (lib/ops/entidades/equipo-catalogos.ts), así la regla no se copia.
//
// Reglas:
//  - documento único entre personas (índice personas_documento_unique). Sin documento, no hay límite.
//  - baja lógica: desactivar una persona desactiva en cascada todos sus roles (sin perder historial).
//  - asignar un rol es idempotente: si ya existe, se reactiva en vez de duplicarse.
//
// Las funciones NO abren transacciones: quien llama decide la transacción (el ERP usa db.transaction; el MCP
// escribe dentro de la transacción de confirmación). Auditoría: la escribe quien llama, con su propio actor.
import { and, eq } from 'drizzle-orm'
import * as s from '@/lib/db/schema'
import type { Ejecutor } from '@/lib/ops/repositorio'
import { DocumentoDuplicado, esViolacionDocumentoDuplicado } from '@/lib/data/errors'
import type { RolCanonico } from '@/lib/data/contracts'

export type FilaPersona = typeof s.personas.$inferSelect
export type FilaPersonaRol = typeof s.personasRoles.$inferSelect
export type FotosPersona = NonNullable<typeof s.personas.$inferInsert['fotos']>

/** Campos de una persona que se pueden cambiar (nombre obligatorio solo en el alta). */
export interface CambiosPersona {
  nombre?: string
  documento?: string | null
  telefono?: string | null
  email?: string | null
  direccion?: string | null
  referencia1Nombre?: string | null
  referencia1Relacion?: string | null
  referencia1Telefono?: string | null
  referencia2Nombre?: string | null
  referencia2Relacion?: string | null
  referencia2Telefono?: string | null
  /** Ya normalizadas por el llamador (p. ej. fotosInternas en el ERP). */
  fotos?: FotosPersona
}

export interface AltaPersona extends CambiosPersona {
  nombre: string
}

/** Id de la persona que ya usa ese documento (activa o inactiva), o null si está libre. */
export async function personaConDocumento(ex: Ejecutor, documento: string, excluirId?: string): Promise<string | null> {
  const filas = await ex.select({ id: s.personas.id }).from(s.personas).where(eq(s.personas.documento, documento))
  const otra = filas.find((f) => f.id !== excluirId)
  return otra?.id ?? null
}

/** Alta. Lanza DocumentoDuplicado si el documento ya existe (también si la base lo rechaza en la carrera). */
export async function crearPersona(ex: Ejecutor, datos: AltaPersona): Promise<FilaPersona> {
  try {
    const [nueva] = await ex
      .insert(s.personas)
      .values({
        nombre: datos.nombre,
        documento: datos.documento ?? null,
        telefono: datos.telefono ?? null,
        fotos: datos.fotos ?? [],
        email: datos.email ?? null,
        direccion: datos.direccion ?? null,
        referencia1Nombre: datos.referencia1Nombre ?? null,
        referencia1Relacion: datos.referencia1Relacion ?? null,
        referencia1Telefono: datos.referencia1Telefono ?? null,
        referencia2Nombre: datos.referencia2Nombre ?? null,
        referencia2Relacion: datos.referencia2Relacion ?? null,
        referencia2Telefono: datos.referencia2Telefono ?? null,
      })
      .returning()
    return nueva
  } catch (err) {
    if (esViolacionDocumentoDuplicado(err)) throw new DocumentoDuplicado()
    throw err
  }
}

/** Cambia los campos indicados. Devuelve null si la persona no existe. Lanza DocumentoDuplicado si el documento choca. */
export async function actualizarPersona(ex: Ejecutor, id: string, cambios: CambiosPersona): Promise<FilaPersona | null> {
  try {
    const [actualizada] = await ex.update(s.personas).set(cambios).where(eq(s.personas.id, id)).returning()
    return actualizada ?? null
  } catch (err) {
    if (esViolacionDocumentoDuplicado(err)) throw new DocumentoDuplicado()
    throw err
  }
}

/** Baja lógica: desactiva la persona y, en cascada a nivel de aplicación, todos sus roles activos. */
export async function desactivarPersona(ex: Ejecutor, id: string): Promise<FilaPersona | null> {
  const [persona] = await ex.update(s.personas).set({ activo: false }).where(eq(s.personas.id, id)).returning()
  if (!persona) return null
  await ex.update(s.personasRoles).set({ activo: false }).where(eq(s.personasRoles.personaId, id))
  return persona
}

export async function reactivarPersona(ex: Ejecutor, id: string): Promise<FilaPersona | null> {
  const [persona] = await ex.update(s.personas).set({ activo: true }).where(eq(s.personas.id, id)).returning()
  return persona ?? null
}

/** Asigna un rol. Si ya existía (activo o no), lo deja activo en vez de duplicarlo. */
export async function asignarRol(ex: Ejecutor, personaId: string, rolId: RolCanonico): Promise<FilaPersonaRol> {
  const [existente] = await ex
    .select()
    .from(s.personasRoles)
    .where(and(eq(s.personasRoles.personaId, personaId), eq(s.personasRoles.rolId, rolId)))
  if (existente) {
    if (existente.activo) return existente
    const [reactivado] = await ex.update(s.personasRoles).set({ activo: true }).where(eq(s.personasRoles.id, existente.id)).returning()
    return reactivado
  }
  const [nuevo] = await ex.insert(s.personasRoles).values({ personaId, rolId, activo: true }).returning()
  return nuevo
}

/** Revoca un rol (activo=false). Devuelve null si la persona no tenía ese rol. */
export async function desasignarRol(ex: Ejecutor, personaId: string, rolId: RolCanonico): Promise<FilaPersonaRol | null> {
  const [revocado] = await ex
    .update(s.personasRoles)
    .set({ activo: false })
    .where(and(eq(s.personasRoles.personaId, personaId), eq(s.personasRoles.rolId, rolId)))
    .returning()
  return revocado ?? null
}

/** Roles activos de una persona (lectura, para mostrar en búsquedas y consultas). */
export async function rolesActivosDe(ex: Ejecutor, personaId: string): Promise<RolCanonico[]> {
  const filas = await ex
    .select({ rolId: s.personasRoles.rolId })
    .from(s.personasRoles)
    .where(and(eq(s.personasRoles.personaId, personaId), eq(s.personasRoles.activo, true)))
  return filas.map((f) => f.rolId as RolCanonico)
}
