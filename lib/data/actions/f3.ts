'use server'
// Server Actions del cluster F3 que siguen en uso: retoma de medidas, cambios de contrato y equipo (personas y roles).
// Las de cronograma, gates de desarrollo/calidad y veredicto de schema salieron del producto (decisión del director).
// Porta 1:1 la lógica de lib/data/mock-store.ts. Ver plan_f10_migracion.md §3.1d.
// Equipo: las reglas (documento único, baja con revocación de roles, asignación idempotente) viven en
// lib/modules/equipo/personas.ts, que también usan las operaciones MCP. Aquí solo se protege la acción, se normalizan
// las fotos y se audita con la sesión del ERP.
import { db } from '@/lib/db/client'
import { registrarAuditLog } from '@/lib/auth/audit'
import { fotosInternas } from '@/lib/imagen/interno'
import type { CambioContrato, Persona, PersonaRol, RolCanonico, Retoma } from '../contracts'
import { protegerAccion } from '@/lib/auth/accion'
import { guardarRetomaEnTx, crearCambioContratoEnTx } from '../contratos-escritura'
import { actualizarPersona, asignarRol, crearPersona, desactivarPersona, desasignarRol, reactivarPersona } from '@/lib/modules/equipo/personas'

export const guardarRetomaAction = protegerAccion({ permiso: "produccion:escribir" }, async function guardarRetomaAction(proyectoId: string, data: { medidas?: Record<string, unknown>; fotos?: string[]; anomaliaDetectada?: boolean }): Promise<Retoma> {
  // La regla (una retoma por proyecto; una anomalía abre un cambio de contrato, una sola vez) vive en contratos-escritura.
  const retoma = await db.transaction((tx) => guardarRetomaEnTx(tx, proyectoId, data))
  return retoma as unknown as Retoma
});

export const crearCambioContratoAction = protegerAccion({ permiso: "contratos:escribir" }, async function crearCambioContratoAction(data: { proyectoId: string; tipoCambio: CambioContrato['tipoCambio']; descripcion: string; disparaDesfase: boolean }): Promise<CambioContrato> {
  const nuevo = await crearCambioContratoEnTx(db, data)
  return nuevo as unknown as CambioContrato
});

export const crearPersonaAction = protegerAccion({ permiso: "equipo:escribir" }, async function crearPersonaAction(data: Partial<Pick<Persona, 'documento' | 'telefono' | 'fotos' | 'email' | 'direccion' | 'referencia1Nombre' | 'referencia1Relacion' | 'referencia1Telefono' | 'referencia2Nombre' | 'referencia2Relacion' | 'referencia2Telefono'>> & { nombre: string }): Promise<Persona> {
  const nuevo = await crearPersona(db, { ...data, fotos: fotosInternas(data.fotos) })
  await registrarAuditLog({ accion: 'persona.crear', entidadTipo: 'persona', entidadId: nuevo.id, cambios: { nombre: nuevo.nombre } })
  return nuevo as unknown as Persona
});

export const actualizarPersonaAction = protegerAccion({ permiso: "equipo:escribir" }, async function actualizarPersonaAction(id: string, data: Partial<Pick<Persona, 'nombre' | 'documento' | 'telefono' | 'fotos' | 'email' | 'direccion' | 'referencia1Nombre' | 'referencia1Relacion' | 'referencia1Telefono' | 'referencia2Nombre' | 'referencia2Relacion' | 'referencia2Telefono'>>): Promise<Persona | null> {
  const cambios = data.fotos !== undefined ? { ...data, fotos: fotosInternas(data.fotos) } : data
  const actualizado = await actualizarPersona(db, id, cambios)
  return (actualizado as unknown as Persona) ?? null
});

/** F10 (2026-08-17): soft-delete — desactiva la persona y en cascada (a nivel app, no FK) todos sus roles activos,
 * para que deje de aparecer en selectores de rol (verificador, comercial, etc.) sin perder su historial. */
export const desactivarPersonaAction = protegerAccion({ permiso: "equipo:escribir" }, async function desactivarPersonaAction(id: string): Promise<Persona | null> {
  const actualizado = await db.transaction((tx) => desactivarPersona(tx, id))
  if (actualizado) await registrarAuditLog({ accion: 'persona.desactivar', entidadTipo: 'persona', entidadId: id })
  return (actualizado as unknown as Persona) ?? null
});

export const reactivarPersonaAction = protegerAccion({ permiso: "equipo:escribir" }, async function reactivarPersonaAction(id: string): Promise<Persona | null> {
  const actualizado = await reactivarPersona(db, id)
  if (actualizado) await registrarAuditLog({ accion: 'persona.reactivar', entidadTipo: 'persona', entidadId: id })
  return (actualizado as unknown as Persona) ?? null
});

export const asignarRolAction = protegerAccion({ permiso: "equipo:escribir" }, async function asignarRolAction(personaId: string, rolId: RolCanonico): Promise<PersonaRol> {
  const resultado = await db.transaction((tx) => asignarRol(tx, personaId, rolId))
  await registrarAuditLog({ accion: 'rol.asignar', entidadTipo: 'persona', entidadId: personaId, cambios: { rolId } })
  return resultado as unknown as PersonaRol
});

/** F10 (2026-08-17): revoca un rol específico (activo=false) sin tocar los demás roles de la persona. */
export const desasignarRolAction = protegerAccion({ permiso: "equipo:escribir" }, async function desasignarRolAction(personaId: string, rolId: RolCanonico): Promise<PersonaRol | null> {
  const revocado = await desasignarRol(db, personaId, rolId)
  if (revocado) await registrarAuditLog({ accion: 'rol.desasignar', entidadTipo: 'persona', entidadId: personaId, cambios: { rolId } })
  return (revocado as unknown as PersonaRol) ?? null
});
