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
//
// Las reglas viven en lib/modules/comercial/leads-operaciones.ts (compartidas con el MCP). Aquí solo se valida la
// entrada, se aplica la protección de acción y se abre la transacción cuando hace falta.
import { z } from 'zod'
import { db } from '@/lib/db/client'
import type { Cliente, Lead } from '../contracts'
import { protegerAccion } from '@/lib/auth/accion'
import { validarEntrada } from '@/lib/validacion/validar'
import {
  asociarLeadACliente,
  cambiarEtapaLead,
  convertirLeadEnCliente,
  leadDeProyecto,
} from '@/lib/modules/comercial/leads-operaciones'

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
  const entrada = validarEntrada(asociarSchema, input)
  return asociarLeadACliente(db, entrada)
});

/**
 * Crea el cliente a partir de los datos del lead y los deja asociados en la misma transacción.
 * Si el lead ya tenía cliente, devuelve el existente sin duplicarlo.
 */
export const convertirLeadEnClienteAction = protegerAccion({ permiso: "comercial:escribir" }, async function convertirLeadEnClienteAction(input: { leadId: string }): Promise<Cliente | null> {
  const { leadId } = validarEntrada(convertirSchema, input)
  return db.transaction((tx) => convertirLeadEnCliente(tx, leadId))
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
  return db.transaction((tx) => cambiarEtapaLead(tx, leadId, etapa))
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
  return leadDeProyecto(db, proyectoId)
});
