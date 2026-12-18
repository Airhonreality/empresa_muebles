'use server'
// t-188: asociación de conversiones (leads del sitio) con clientes del ERP.
//
// El enlace lead -> persona ya existe por teléfono (el formulario lo exige). Esta acción
// agrega el vínculo formal con `clientes` para que la conversión aparezca en la ficha del
// cliente y para poder subir la conversión offline cuando exista la integración con Ads.
//
// t-189: también acepta `proyectoId` para el mapping inverso — un cliente/proyecto que ya
// existía en el ERP (creado a mano en el cotizador) se puede vincular a un clic concreto del
// sitio. Si ese proyecto ya tiene contrato, la conversión se encola de una vez.
import { desc, eq } from 'drizzle-orm'
import { z } from 'zod'
import { db } from '@/lib/db/client'
import * as s from '@/lib/db/schema'
import { validarEntrada } from '@/lib/validacion/validar'
import type { Cliente, Lead } from '../contracts'
import { registrarConversionOfflineDeContrato } from '../conversion-offline'
import { protegerAccion } from '@/lib/auth/accion'
import { esLeadEtapa, etapaTrasAsociar, motivoBloqueoCambioEtapa } from '@/lib/modules/comercial/leads'
import { resolverClienteDeLead } from '../leads-cliente'

const asociarSchema = z.object({
  leadId: z.uuid(),
  clienteId: z.uuid(),
  proyectoId: z.uuid().nullish(),
})

const convertirSchema = z.object({
  leadId: z.uuid(),
})

const cambiarEtapaSchema = z.object({
  leadId: z.uuid(),
  etapa: z.string(),
})

const leadDeProyectoSchema = z.object({
  proyectoId: z.uuid(),
})

export const asociarLeadAClienteAction = protegerAccion({ permiso: "comercial:escribir" }, async function asociarLeadAClienteAction(input: {
  leadId: string
  clienteId: string
  proyectoId?: string | null
}): Promise<Lead | null> {
  const { leadId, clienteId, proyectoId } = validarEntrada(asociarSchema, input)

  const [cliente] = await db
    .select({ id: s.clientes.id })
    .from(s.clientes)
    .where(eq(s.clientes.id, clienteId))
    .limit(1)
  if (!cliente) throw new Error('El cliente no existe')

  const [leadActual] = await db.select().from(s.leads).where(eq(s.leads.id, leadId)).limit(1)
  if (!leadActual) return null

  let valorContrato: string | null = null
  let contratoId: string | null = null

  if (proyectoId) {
    const [proyecto] = await db
      .select({ id: s.proyectos.id, clienteId: s.proyectos.clienteId })
      .from(s.proyectos)
      .where(eq(s.proyectos.id, proyectoId))
      .limit(1)
    if (!proyecto) throw new Error('El proyecto no existe')
    if (proyecto.clienteId && proyecto.clienteId !== clienteId) {
      throw new Error('El proyecto no pertenece a ese cliente')
    }

    const [contrato] = await db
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
  const [actualizado] = await db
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
    await registrarConversionOfflineDeContrato(
      { id: contratoId, proyectoId, valorTotal: valorContrato },
      leadId,
    )
  }

  return (actualizado as unknown as Lead) ?? null
});

/**
 * Crea el cliente a partir de los datos del lead y los deja asociados en la misma transacción.
 * Si el lead ya tenía cliente, devuelve el existente sin duplicarlo.
 */
export const convertirLeadEnClienteAction = protegerAccion({ permiso: "comercial:escribir" }, async function convertirLeadEnClienteAction(input: { leadId: string }): Promise<Cliente | null> {
  const { leadId } = validarEntrada(convertirSchema, input)

  return db.transaction(async (tx) => {
    const [lead] = await tx.select().from(s.leads).where(eq(s.leads.id, leadId)).limit(1)
    if (!lead) return null

    // Misma regla de cliente que el formulario web (D8a): reutiliza el de mismo teléfono.
    const cliente = await resolverClienteDeLead(tx, lead)

    // Solo se toca el lead si cambia el enlace: reescribir updated_at en un lead sin cambios
    // reiniciaría el reloj de silencio de la regla de riesgo `cotizado`.
    if (cliente.id !== lead.clienteId) {
      await tx
        .update(s.leads)
        .set({ clienteId: cliente.id, updatedAt: new Date().toISOString() })
        .where(eq(s.leads.id, leadId))
    }

    return cliente as unknown as Cliente
  })
});

/**
 * Mueve el lead a otra etapa del embudo (control manual, sin matriz). Reglas en
 * `lib/modules/comercial/leads.ts`: la etapa es una etiqueta libre, excepto `contrato_firmado`, que
 * no se baja a mano. Una sola transacción con fila bloqueada, así dos movimientos simultáneos no se
 * pisan la validación R-contrato.
 * Si la etapa ya es la pedida, no escribe nada (no reinicia el reloj de silencio de `updated_at`).
 */
export const cambiarEtapaLeadAction = protegerAccion({ permiso: "comercial:escribir" }, async function cambiarEtapaLeadAction(input: {
  leadId: string
  etapa: string
}): Promise<Lead> {
  const { leadId, etapa } = validarEntrada(cambiarEtapaSchema, input)
  if (!esLeadEtapa(etapa)) throw new Error(`Etapa de lead no válida: ${etapa}`)

  return db.transaction(async (tx) => {
    const [lead] = await tx.select().from(s.leads).where(eq(s.leads.id, leadId)).limit(1).for('update')
    if (!lead) throw new Error('El lead no existe')
    if (!esLeadEtapa(lead.etapa)) throw new Error(`El lead tiene una etapa no reconocida: ${lead.etapa}`)

    const bloqueo = motivoBloqueoCambioEtapa(lead.etapa, etapa)
    if (bloqueo) throw new Error(bloqueo)

    if (lead.etapa === etapa) return lead as unknown as Lead

    const [actualizado] = await tx
      .update(s.leads)
      .set({ etapa, updatedAt: new Date().toISOString() })
      .where(eq(s.leads.id, leadId))
      .returning()
    return actualizado as unknown as Lead
  })
});

/**
 * Lectura: el lead ligado a un proyecto (`leads.proyecto_id`), o `null` si no hay ninguno. Si hubiera
 * más de uno, devuelve el más reciente por `created_at`. Alimenta el desplegable "Etapa del lead" de la
 * cotización (solo aparece cuando hay lead ligado).
 */
export const obtenerLeadDeProyectoAction = protegerAccion({ permiso: "cotizador:leer" }, async function obtenerLeadDeProyectoAction(input: {
  proyectoId: string
}): Promise<Lead | null> {
  const { proyectoId } = validarEntrada(leadDeProyectoSchema, input)

  const [lead] = await db
    .select()
    .from(s.leads)
    .where(eq(s.leads.proyectoId, proyectoId))
    .orderBy(desc(s.leads.createdAt))
    .limit(1)
  return (lead as unknown as Lead) ?? null
});
