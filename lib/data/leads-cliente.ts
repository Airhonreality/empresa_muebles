// Cliente de un lead: regla única de deduplicación por teléfono (D8a).
//
// Lo usan los dos caminos que convierten un lead en cliente:
//  - `convertirLeadEnClienteAction` (acción de ERP, sesión de empleado).
//  - `crearClienteYPropuestaDesdeLead` (formulario web público, sin sesión).
// Antes cada camino tenía su propia regla: uno creaba siempre un cliente nuevo y el otro reutilizaba
// el de mismo teléfono. Ahora ambos resuelven el cliente igual.
//
// Orden de decisión (puro en `decidirClienteParaLead`, ejecutado en `resolverClienteDeLead`):
//  1. El lead ya tiene `clienteId` y esa fila existe: se usa.
//  2. Existe un cliente con el mismo `telefono` (el más antiguo, para ser determinista): se reutiliza.
//  3. Si no, se crea.
//
// El teléfono se compara tal como está guardado (igualdad exacta), igual que el resto del módulo.
import { asc, eq } from 'drizzle-orm'
import { db } from '@/lib/db/client'
import * as s from '@/lib/db/schema'

/** Ejecutor compatible con la base principal y con una transacción (`db.transaction(tx => ...)`). */
export type EjecutorLeadCliente = Pick<typeof db, 'select' | 'insert'>

export type FilaCliente = typeof s.clientes.$inferSelect

export interface LeadParaCliente {
  nombre: string | null
  telefonoWhatsapp: string | null
  email: string | null
  clienteId: string | null
}

export type DecisionClienteLead =
  | { accion: 'reusar_por_id' }
  | { accion: 'reusar_por_telefono' }
  | { accion: 'crear' }

/**
 * Decide, sin tocar la base, qué hacer con el cliente de un lead. Pura: los hechos entran por parámetro.
 * `existePorId` indica si la fila a la que apunta `lead.clienteId` existe; `existePorTelefono` si hay
 * un cliente con el mismo teléfono.
 */
export function decidirClienteParaLead(args: {
  lead: LeadParaCliente
  existePorId: boolean
  existePorTelefono: boolean
}): DecisionClienteLead {
  if (args.lead.clienteId && args.existePorId) return { accion: 'reusar_por_id' }
  if (args.lead.telefonoWhatsapp && args.existePorTelefono) return { accion: 'reusar_por_telefono' }
  return { accion: 'crear' }
}

/** Nombre del cliente nuevo: el del lead, o un rótulo derivado del teléfono o del origen web. */
export function nombreClienteDesdeLead(lead: Pick<LeadParaCliente, 'nombre' | 'telefonoWhatsapp'>): string {
  return lead.nombre?.trim() || (lead.telefonoWhatsapp ? `Cliente ${lead.telefonoWhatsapp}` : 'Cliente web')
}

/**
 * Devuelve el cliente del lead, reutilizando el existente cuando corresponde (ver orden arriba) y
 * creando uno solo si no hay ninguno. No actualiza el lead: el llamador enlaza `leads.cliente_id`
 * dentro de su propia transacción.
 *
 * `origen` solo aplica al cliente nuevo (p. ej. 'web' para el formulario público).
 */
export async function resolverClienteDeLead(
  ejecutor: EjecutorLeadCliente,
  lead: LeadParaCliente,
  origen: string | null = null,
): Promise<FilaCliente> {
  let existentePorId: FilaCliente | undefined
  if (lead.clienteId) {
    const [fila] = await ejecutor.select().from(s.clientes).where(eq(s.clientes.id, lead.clienteId)).limit(1)
    existentePorId = fila
  }

  let existentePorTelefono: FilaCliente | undefined
  if (!existentePorId && lead.telefonoWhatsapp) {
    const [fila] = await ejecutor
      .select()
      .from(s.clientes)
      .where(eq(s.clientes.telefono, lead.telefonoWhatsapp))
      .orderBy(asc(s.clientes.createdAt), asc(s.clientes.id))
      .limit(1)
    existentePorTelefono = fila
  }

  const decision = decidirClienteParaLead({
    lead,
    existePorId: Boolean(existentePorId),
    existePorTelefono: Boolean(existentePorTelefono),
  })
  if (decision.accion === 'reusar_por_id' && existentePorId) return existentePorId
  if (decision.accion === 'reusar_por_telefono' && existentePorTelefono) return existentePorTelefono

  const [nuevo] = await ejecutor
    .insert(s.clientes)
    .values({
      nombre: nombreClienteDesdeLead(lead),
      telefono: lead.telefonoWhatsapp,
      email: lead.email,
      ...(origen ? { origen } : {}),
    })
    .returning()
  return nuevo
}
