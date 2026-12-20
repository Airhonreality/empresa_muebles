// Escrituras y lecturas de leads (comercial) en el servidor. Fuente ÚNICA: la usan las acciones del ERP
// (lib/data/actions/leads.ts) y las operaciones MCP (lib/ops/entidades/propuestas-ia.ts), así la IA y el
// empleado aplican las mismas reglas (etapas, conversión a cliente, asociación con proyecto).
// NO es un módulo 'use server'. Cada función recibe el ejecutor (base o transacción) y no abre transacciones
// propias: el llamador decide el alcance. Las reglas puras (etapas) viven en ./leads.
import { desc, eq } from 'drizzle-orm'
import * as s from '@/lib/db/schema'
import type { Cliente, Lead } from '@/lib/data/contracts'
import { registrarConversionOfflineDeContrato, type EjecutorConversion } from '@/lib/data/conversion-offline'
import { resolverClienteDeLead } from '@/lib/data/leads-cliente'
import { esLeadEtapa, etapaTrasAsociar, motivoBloqueoCambioEtapa } from './leads'

/** Ejecutor: la base o una transacción. */
export type EjecutorLeads = EjecutorConversion

/** Lead ligado a un proyecto (`leads.proyecto_id`): el más reciente si hubiera varios; null si no hay ninguno. */
export async function leadDeProyecto(ex: EjecutorLeads, proyectoId: string): Promise<Lead | null> {
  const [lead] = await ex
    .select()
    .from(s.leads)
    .where(eq(s.leads.proyectoId, proyectoId))
    .orderBy(desc(s.leads.createdAt))
    .limit(1)
  return (lead as unknown as Lead) ?? null
}

/**
 * Mueve el lead a otra etapa del embudo. Reglas en lib/modules/comercial/leads.ts: la etapa es una etiqueta libre,
 * excepto `contrato_firmado`, que no se baja a mano. Con la fila bloqueada (FOR UPDATE) dentro de `ex`: el
 * llamador debe pasar una transacción para que la validación y el cambio sean atómicos.
 * Si la etapa ya es la pedida, no escribe nada (no reinicia el reloj de silencio de updated_at).
 */
export async function cambiarEtapaLead(ex: EjecutorLeads, leadId: string, etapa: string): Promise<Lead> {
  if (!esLeadEtapa(etapa)) throw new Error(`Etapa de lead no válida: ${etapa}`)
  const [lead] = await ex.select().from(s.leads).where(eq(s.leads.id, leadId)).limit(1).for('update')
  if (!lead) throw new Error('El lead no existe')
  if (!esLeadEtapa(lead.etapa)) throw new Error(`El lead tiene una etapa no reconocida: ${lead.etapa}`)

  const bloqueo = motivoBloqueoCambioEtapa(lead.etapa, etapa)
  if (bloqueo) throw new Error(bloqueo)

  if (lead.etapa === etapa) return lead as unknown as Lead

  const [actualizado] = await ex
    .update(s.leads)
    .set({ etapa, updatedAt: new Date().toISOString() })
    .where(eq(s.leads.id, leadId))
    .returning()
  return actualizado as unknown as Lead
}

/**
 * Crea (o reutiliza, por teléfono) el cliente a partir de los datos del lead y deja el lead enlazado.
 * Si el lead ya tenía ese cliente, no reescribe el lead. Devuelve null si el lead no existe.
 */
export async function convertirLeadEnCliente(ex: EjecutorLeads, leadId: string): Promise<Cliente | null> {
  const [lead] = await ex.select().from(s.leads).where(eq(s.leads.id, leadId)).limit(1)
  if (!lead) return null

  // Misma regla de cliente que el formulario web (D8a): reutiliza el de mismo teléfono.
  const cliente = await resolverClienteDeLead(ex, lead)

  // Solo se toca el lead si cambia el enlace: reescribir updated_at en un lead sin cambios
  // reiniciaría el reloj de silencio de la regla de riesgo `cotizado`.
  if (cliente.id !== lead.clienteId) {
    await ex
      .update(s.leads)
      .set({ clienteId: cliente.id, updatedAt: new Date().toISOString() })
      .where(eq(s.leads.id, leadId))
  }

  return cliente as unknown as Cliente
}

export interface EntradaAsociarLead {
  leadId: string
  clienteId: string
  proyectoId?: string | null
}

/**
 * Enlaza el lead con un cliente y, opcionalmente, con un proyecto de ese cliente. Si el proyecto tiene contrato, el
 * lead pasa a contrato_firmado y la conversión se encola (lib/data/conversion-offline.ts, dentro de `ex`).
 * Devuelve null si el lead no existe. Lanza si el cliente o el proyecto no existen o no coinciden.
 */
export async function asociarLeadACliente(ex: EjecutorLeads, entrada: EntradaAsociarLead): Promise<Lead | null> {
  const { leadId, clienteId, proyectoId } = entrada

  const [cliente] = await ex
    .select({ id: s.clientes.id })
    .from(s.clientes)
    .where(eq(s.clientes.id, clienteId))
    .limit(1)
  if (!cliente) throw new Error('El cliente no existe')

  const [leadActual] = await ex.select().from(s.leads).where(eq(s.leads.id, leadId)).limit(1)
  if (!leadActual) return null

  let valorContrato: string | null = null
  let contratoId: string | null = null

  if (proyectoId) {
    const [proyecto] = await ex
      .select({ id: s.proyectos.id, clienteId: s.proyectos.clienteId })
      .from(s.proyectos)
      .where(eq(s.proyectos.id, proyectoId))
      .limit(1)
    if (!proyecto) throw new Error('El proyecto no existe')
    if (proyecto.clienteId && proyecto.clienteId !== clienteId) {
      throw new Error('El proyecto no pertenece a ese cliente')
    }

    const [contrato] = await ex
      .select({ id: s.contratos.id, valorTotal: s.contratos.valorTotal })
      .from(s.contratos)
      .where(eq(s.contratos.proyectoId, proyectoId))
      .limit(1)
    if (contrato) {
      contratoId = contrato.id
      valorContrato = contrato.valorTotal
    }
  }

  // Etapa: reglas de lib/modules/comercial/leads.ts (`etapaTrasAsociar`). Sin matriz: el contrato
  // firmado manda desde cualquier etapa (incluida descartado), y el proyecto solo lleva a cotizado
  // a un lead que todavía no tiene cotización.
  const proyectoFinal = proyectoId ?? leadActual.proyectoId
  const etapa = etapaTrasAsociar(leadActual.etapa, { conContrato: contratoId !== null, conProyecto: proyectoId != null })
  const cambio =
    clienteId !== leadActual.clienteId || proyectoFinal !== leadActual.proyectoId || etapa !== leadActual.etapa

  // updated_at solo se mueve si algo cambió: reescribirlo reinicia el reloj de silencio del detector.
  const [actualizado] = await ex
    .update(s.leads)
    .set({
      clienteId,
      proyectoId: proyectoFinal,
      etapa,
      ...(cambio ? { updatedAt: new Date().toISOString() } : {}),
    })
    .where(eq(s.leads.id, leadId))
    .returning()

  if (contratoId && proyectoId) {
    await registrarConversionOfflineDeContrato({ id: contratoId, proyectoId, valorTotal: valorContrato }, leadId, ex)
  }

  return (actualizado as unknown as Lead) ?? null
}
