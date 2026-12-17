'use server'
// Server Actions del cluster F3 que siguen en uso: retoma de medidas, cambios de contrato y equipo (personas y roles).
// Las de cronograma, gates de desarrollo/calidad y veredicto de schema salieron del producto (decisión del director).
// Porta 1:1 la lógica de lib/data/mock-store.ts. Ver plan_f10_migracion.md §3.1d.
import { eq, and } from 'drizzle-orm'
import { db } from '@/lib/db/client'
import * as s from '@/lib/db/schema'
import { registrarAuditLog } from '@/lib/auth/audit'
import { sanitizarUrlsFotos } from '@/lib/r2/sanitize'
import { fotosInternas } from '@/lib/imagen/interno'
import type { CambioContrato, Persona, PersonaRol, RolCanonico, Retoma } from '../contracts'
import { protegerAccion } from '@/lib/auth/accion'
import { DocumentoDuplicado, esViolacionDocumentoDuplicado } from '../errors'

/** Descripción del cambio de contrato que abre una anomalía de retoma. Es la misma constante para escribirlo y para
 * deduplicar: no se busca por subcadena (antes `includes('Retoma')` no coincidía con el texto en minúscula y cada
 * guardado con anomalía duplicaba el cambio). */
const DESCRIPCION_ANOMALIA_RETOMA = 'Anomalía detectada en retoma de medidas'

export const guardarRetomaAction = protegerAccion({ permiso: "produccion:escribir" }, async function guardarRetomaAction(proyectoId: string, data: { medidas?: Record<string, unknown>; fotos?: string[]; anomaliaDetectada?: boolean }): Promise<Retoma> {
  return db.transaction(async (tx) => {
    const [existente] = await tx.select().from(s.retomas).where(eq(s.retomas.proyectoId, proyectoId))
    const anomalia = data.anomaliaDetectada ?? existente?.anomaliaDetectada ?? false
    let retoma: typeof s.retomas.$inferSelect
    if (existente) {
      const fotos = sanitizarUrlsFotos(data.fotos) ?? existente.fotos
      const [actualizada] = await tx.update(s.retomas).set({
        medidas: data.medidas ?? existente.medidas, fotos, anomaliaDetectada: anomalia, updatedAt: new Date().toISOString(),
      }).where(eq(s.retomas.id, existente.id)).returning()
      retoma = actualizada
    } else {
      const [nueva] = await tx.insert(s.retomas).values({
        proyectoId, medidas: data.medidas ?? null, fotos: sanitizarUrlsFotos(data.fotos) ?? [], anomaliaDetectada: anomalia,
      }).returning()
      retoma = nueva
    }
    if (anomalia) {
      const cambiosExistentes = await tx.select().from(s.cambiosContrato).where(eq(s.cambiosContrato.proyectoId, proyectoId))
      const yaExiste = cambiosExistentes.some(c => c.descripcion === DESCRIPCION_ANOMALIA_RETOMA)
      if (!yaExiste) {
        await tx.insert(s.cambiosContrato).values({
          proyectoId, tipoCambio: 'cambio', descripcion: DESCRIPCION_ANOMALIA_RETOMA, disparaDesfase: true,
        })
      }
    }
    return retoma as unknown as Retoma
  })
});

export const crearCambioContratoAction = protegerAccion({ permiso: "contratos:escribir" }, async function crearCambioContratoAction(data: { proyectoId: string; tipoCambio: CambioContrato['tipoCambio']; descripcion: string; disparaDesfase: boolean }): Promise<CambioContrato> {
  const [nuevo] = await db.insert(s.cambiosContrato).values(data).returning()
  return nuevo as unknown as CambioContrato
});

export const crearPersonaAction = protegerAccion({ permiso: "equipo:escribir" }, async function crearPersonaAction(data: Partial<Pick<Persona, 'documento' | 'telefono' | 'fotos' | 'email' | 'direccion' | 'referencia1Nombre' | 'referencia1Relacion' | 'referencia1Telefono' | 'referencia2Nombre' | 'referencia2Relacion' | 'referencia2Telefono'>> & { nombre: string }): Promise<Persona> {
  let nuevo
  try {
    ;[nuevo] = await db.insert(s.personas).values({
      nombre: data.nombre, documento: data.documento ?? null, telefono: data.telefono ?? null,
      fotos: fotosInternas(data.fotos), email: data.email ?? null,
      direccion: data.direccion ?? null,
      referencia1Nombre: data.referencia1Nombre ?? null,
      referencia1Relacion: data.referencia1Relacion ?? null,
      referencia1Telefono: data.referencia1Telefono ?? null,
      referencia2Nombre: data.referencia2Nombre ?? null,
      referencia2Relacion: data.referencia2Relacion ?? null,
      referencia2Telefono: data.referencia2Telefono ?? null,
    }).returning()
  } catch (err) {
    if (esViolacionDocumentoDuplicado(err)) throw new DocumentoDuplicado()
    throw err
  }
  await registrarAuditLog({ accion: 'persona.crear', entidadTipo: 'persona', entidadId: nuevo.id, cambios: { nombre: nuevo.nombre } })
  return nuevo as unknown as Persona
});

export const actualizarPersonaAction = protegerAccion({ permiso: "equipo:escribir" }, async function actualizarPersonaAction(id: string, data: Partial<Pick<Persona, 'nombre' | 'documento' | 'telefono' | 'fotos' | 'email' | 'direccion' | 'referencia1Nombre' | 'referencia1Relacion' | 'referencia1Telefono' | 'referencia2Nombre' | 'referencia2Relacion' | 'referencia2Telefono'>>): Promise<Persona | null> {
  let actualizado
  try {
    const cambios = data.fotos !== undefined ? { ...data, fotos: fotosInternas(data.fotos) } : data
    ;[actualizado] = await db.update(s.personas).set(cambios).where(eq(s.personas.id, id)).returning()
  } catch (err) {
    if (esViolacionDocumentoDuplicado(err)) throw new DocumentoDuplicado()
    throw err
  }
  return (actualizado as unknown as Persona) ?? null
});

/** F10 (2026-08-17): soft-delete — desactiva la persona y en cascada (a nivel app, no FK) todos sus roles activos,
 * para que deje de aparecer en selectores de rol (verificador, comercial, etc.) sin perder su historial. */
export const desactivarPersonaAction = protegerAccion({ permiso: "equipo:escribir" }, async function desactivarPersonaAction(id: string): Promise<Persona | null> {
  const actualizado = await db.transaction(async (tx) => {
    const [p] = await tx.update(s.personas).set({ activo: false }).where(eq(s.personas.id, id)).returning()
    if (!p) return null
    await tx.update(s.personasRoles).set({ activo: false }).where(eq(s.personasRoles.personaId, id))
    return p
  })
  if (actualizado) await registrarAuditLog({ accion: 'persona.desactivar', entidadTipo: 'persona', entidadId: id })
  return (actualizado as unknown as Persona) ?? null
});

export const reactivarPersonaAction = protegerAccion({ permiso: "equipo:escribir" }, async function reactivarPersonaAction(id: string): Promise<Persona | null> {
  const [actualizado] = await db.update(s.personas).set({ activo: true }).where(eq(s.personas.id, id)).returning()
  if (actualizado) await registrarAuditLog({ accion: 'persona.reactivar', entidadTipo: 'persona', entidadId: id })
  return (actualizado as unknown as Persona) ?? null
});

export const asignarRolAction = protegerAccion({ permiso: "equipo:escribir" }, async function asignarRolAction(personaId: string, rolId: RolCanonico): Promise<PersonaRol> {
  const resultado = await db.transaction(async (tx) => {
    const [yaExiste] = await tx.select().from(s.personasRoles).where(and(eq(s.personasRoles.personaId, personaId), eq(s.personasRoles.rolId, rolId)))
    if (yaExiste) {
      if (!yaExiste.activo) {
        const [actualizado] = await tx.update(s.personasRoles).set({ activo: true }).where(eq(s.personasRoles.id, yaExiste.id)).returning()
        return actualizado as unknown as PersonaRol
      }
      return yaExiste as unknown as PersonaRol
    }
    const [nuevo] = await tx.insert(s.personasRoles).values({ personaId, rolId, activo: true }).returning()
    return nuevo as unknown as PersonaRol
  })
  await registrarAuditLog({ accion: 'rol.asignar', entidadTipo: 'persona', entidadId: personaId, cambios: { rolId } })
  return resultado
});

/** F10 (2026-08-17): revoca un rol específico (activo=false) sin tocar los demás roles de la persona. */
export const desasignarRolAction = protegerAccion({ permiso: "equipo:escribir" }, async function desasignarRolAction(personaId: string, rolId: RolCanonico): Promise<PersonaRol | null> {
  const [actualizado] = await db.update(s.personasRoles).set({ activo: false })
    .where(and(eq(s.personasRoles.personaId, personaId), eq(s.personasRoles.rolId, rolId)))
    .returning()
  if (actualizado) await registrarAuditLog({ accion: 'rol.desasignar', entidadTipo: 'persona', entidadId: personaId, cambios: { rolId } })
  return (actualizado as unknown as PersonaRol) ?? null
});
