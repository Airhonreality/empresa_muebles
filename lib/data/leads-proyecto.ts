// Lead del formulario web -> cliente + propuesta (proyecto) en el cotizador.
//
// Se llama desde `submitLeadAction` (público, sin sesión), por eso NO usa `protegerAccion`:
// el permiso de ERP no aplica a un visitante. La escritura sigue la misma regla de negocio
// que `crearProyectoAction` / `crearClienteAction` (código COT-AAAA-MM-DD-NN generado en el
// server, cliente con datos de contacto), pero sin pasar por la capa de permisos.
//
// La atribución de Google (gclid/wbraid/gbraid) ya vive en la fila `leads`. Al quedar el lead
// ligado a `proyectoId`, `registrarConversionOfflineDeContrato` encuentra el clic de Google cuando
// el contrato se firma, sin duplicar lógica acá.
//
// Idempotente: si el lead ya tiene `proyectoId`, no hace nada. Un reintento del mismo leadId
// no crea una segunda propuesta.
import { and, eq, gte, isNotNull, like, ne } from 'drizzle-orm'
import { db } from '@/lib/db/client'
import * as s from '@/lib/db/schema'
import { generarCodigoCotizacion, prefijoCodigoFecha } from './codigos-cotizacion'

const MAX_INTENTOS_CODIGO = 5
/** Ventana de deduplicación por teléfono (DT-SEC-1): un segundo envío en 24 h no crea otra propuesta. */
export const VENTANA_DEDUPE_MS = 24 * 60 * 60 * 1000

export interface LeadCandidatoDedupe {
  id: string
  proyectoId: string | null
  clienteId: string | null
  /** ISO 8601 (columna created_at en modo string). */
  createdAt: string
}

export type DecisionProyectoLead =
  | { accion: 'reusar'; proyectoId: string; clienteId: string | null; leadOrigenId: string }
  | { accion: 'crear' }

/**
 * Regla de deduplicación por teléfono (DT-SEC-1). Pura: decide sin tocar la base.
 *
 * Si el lead aún no tiene proyecto y existe OTRO lead con el mismo `telefono_whatsapp`, creado
 * dentro de las últimas 24 horas (VENTANA_DEDUPE_MS antes de `ahora`) y que ya tenga `proyecto_id`,
 * el lead actual se enlaza a ese mismo cliente y proyecto: NO se crea un proyecto nuevo. Si hay
 * varios candidatos válidos, gana el más reciente. Sin teléfono, o sin candidato válido, se crea.
 *
 * Los candidatos se filtran de nuevo aquí (mismo teléfono, id distinto, con proyecto, dentro de
 * la ventana), así la regla se mantiene aunque la consulta SQL cambie.
 */
export function decidirProyectoParaLead(args: {
  leadId: string
  telefono: string | null
  ahora: Date
  candidatos: LeadCandidatoDedupe[]
}): DecisionProyectoLead {
  if (!args.telefono) return { accion: 'crear' }
  const limiteInferior = args.ahora.getTime() - VENTANA_DEDUPE_MS
  let mejor: { candidato: LeadCandidatoDedupe; t: number } | null = null
  for (const c of args.candidatos) {
    if (c.id === args.leadId || !c.proyectoId) continue
    const t = Date.parse(c.createdAt)
    if (Number.isNaN(t) || t < limiteInferior || t > args.ahora.getTime()) continue
    if (!mejor || t > mejor.t) mejor = { candidato: c, t }
  }
  if (!mejor) return { accion: 'crear' }
  return {
    accion: 'reusar',
    proyectoId: mejor.candidato.proyectoId as string,
    clienteId: mejor.candidato.clienteId,
    leadOrigenId: mejor.candidato.id,
  }
}

export interface ResultadoLeadProyecto {
  clienteId: string
  proyectoId: string
  codigo: string
  creado: boolean
}

/**
 * Crea (si no existe) el cliente y la propuesta del cotizador para un lead y los deja ligados.
 * Devuelve null si el lead no existe. Lanza error si falla: el llamador decide si lo traga
 * (el lead ya quedó guardado y no debe perderse por un fallo acá).
 *
 * Orden de decisión:
 * 1. Si el lead ya tiene proyecto, se devuelve ese (idempotencia).
 * 2. Deduplicación por teléfono (DT-SEC-1, `decidirProyectoParaLead`): si otro lead con el mismo
 *    `telefono_whatsapp`, creado en las últimas 24 h, ya tiene proyecto, este lead se enlaza a ese
 *    mismo cliente y proyecto y NO se crea un proyecto nuevo (creado: false).
 * 3. Si no hay candidato, se crea cliente (reutilizando el de mismo teléfono) y propuesta.
 */
export async function crearClienteYPropuestaDesdeLead(leadId: string): Promise<ResultadoLeadProyecto | null> {
  for (let intento = 0; intento < MAX_INTENTOS_CODIGO; intento++) {
    try {
      const ahoraDedupe = new Date()
      return await db.transaction(async (tx) => {
        const [lead] = await tx.select().from(s.leads).where(eq(s.leads.id, leadId)).limit(1)
        if (!lead) return null

        // Ya tiene propuesta: idempotencia ante reintentos del formulario.
        if (lead.proyectoId) {
          const [existente] = await tx
            .select({ id: s.proyectos.id, codigo: s.proyectos.codigo, clienteId: s.proyectos.clienteId })
            .from(s.proyectos)
            .where(eq(s.proyectos.id, lead.proyectoId))
            .limit(1)
          if (existente) {
            return {
              clienteId: existente.clienteId ?? lead.clienteId ?? '',
              proyectoId: existente.id,
              codigo: existente.codigo,
              creado: false,
            }
          }
        }

        // Deduplicación por teléfono (DT-SEC-1): si otro lead del mismo teléfono en las últimas
        // 24 h ya tiene propuesta, este lead se enlaza a ese cliente y proyecto y no se crea otro.
        if (lead.telefonoWhatsapp) {
          const desde = new Date(ahoraDedupe.getTime() - VENTANA_DEDUPE_MS).toISOString()
          const candidatos = await tx
            .select({
              id: s.leads.id,
              proyectoId: s.leads.proyectoId,
              clienteId: s.leads.clienteId,
              createdAt: s.leads.createdAt,
            })
            .from(s.leads)
            .where(
              and(
                eq(s.leads.telefonoWhatsapp, lead.telefonoWhatsapp),
                ne(s.leads.id, leadId),
                isNotNull(s.leads.proyectoId),
                gte(s.leads.createdAt, desde),
              ),
            )
          const decision = decidirProyectoParaLead({
            leadId,
            telefono: lead.telefonoWhatsapp,
            ahora: ahoraDedupe,
            candidatos,
          })
          if (decision.accion === 'reusar') {
            let clienteEnlazado = decision.clienteId
            if (!clienteEnlazado) {
              const [proy] = await tx
                .select({ clienteId: s.proyectos.clienteId })
                .from(s.proyectos)
                .where(eq(s.proyectos.id, decision.proyectoId))
                .limit(1)
              clienteEnlazado = proy?.clienteId ?? null
            }
            await tx
              .update(s.leads)
              .set({
                clienteId: clienteEnlazado,
                proyectoId: decision.proyectoId,
                updatedAt: ahoraDedupe.toISOString(),
              })
              .where(eq(s.leads.id, leadId))
            const [proyecto] = await tx
              .select({ id: s.proyectos.id, codigo: s.proyectos.codigo })
              .from(s.proyectos)
              .where(eq(s.proyectos.id, decision.proyectoId))
              .limit(1)
            return {
              clienteId: clienteEnlazado ?? '',
              proyectoId: decision.proyectoId,
              codigo: proyecto?.codigo ?? '',
              creado: false,
            }
          }
        }

        // Cliente: reutiliza el existente con el mismo teléfono (el teléfono es la llave del
        // enlace lead -> persona), si no lo hay crea uno nuevo.
        let clienteId: string | null = lead.clienteId ?? null
        if (!clienteId && lead.telefonoWhatsapp) {
          const [porTelefono] = await tx
            .select({ id: s.clientes.id })
            .from(s.clientes)
            .where(eq(s.clientes.telefono, lead.telefonoWhatsapp))
            .limit(1)
          clienteId = porTelefono?.id ?? null
        }
        if (!clienteId) {
          const nombre =
            lead.nombre?.trim() ||
            (lead.telefonoWhatsapp ? `Cliente ${lead.telefonoWhatsapp}` : 'Cliente web')
          const [nuevoCliente] = await tx
            .insert(s.clientes)
            .values({
              nombre,
              telefono: lead.telefonoWhatsapp,
              email: lead.email,
              origen: 'web',
            })
            .returning({ id: s.clientes.id })
          clienteId = nuevoCliente.id
        }

        // Propuesta: código generado en el server, mismo formato que el cotizador manual.
        const ahora = new Date()
        const delDia = await tx
          .select({ codigo: s.proyectos.codigo })
          .from(s.proyectos)
          .where(like(s.proyectos.codigo, `${prefijoCodigoFecha(ahora)}%`))
        const codigo = generarCodigoCotizacion(ahora, delDia.length + 1)

        const tipo = lead.tipoProyecto?.trim() || 'Cocina'
        const nombreCliente = lead.nombre?.trim() || lead.telefonoWhatsapp || 'Cliente web'
        const [nuevoProyecto] = await tx
          .insert(s.proyectos)
          .values({
            codigo,
            clienteId,
            nombreProyecto: `${tipo} — ${nombreCliente}`,
            direccionObra: lead.ubicacion?.trim() || null,
            estado: 'activa',
            tipoProyecto: 'personalizado',
            descripcionSemantica: 'Propuesta creada desde el formulario web',
          })
          .returning({ id: s.proyectos.id, codigo: s.proyectos.codigo })

        await tx
          .update(s.leads)
          .set({
            clienteId,
            proyectoId: nuevoProyecto.id,
            updatedAt: ahora.toISOString(),
          })
          .where(eq(s.leads.id, leadId))

        return {
          clienteId,
          proyectoId: nuevoProyecto.id,
          codigo: nuevoProyecto.codigo,
          creado: true,
        }
      })
    } catch (err) {
      // Choque del código único con una creación simultánea: se reintenta la transacción.
      if (err instanceof Error && /23505/.test(err.message) && intento < MAX_INTENTOS_CODIGO - 1) continue
      throw err
    }
  }
  throw new Error('crearClienteYPropuestaDesdeLead: no se pudo asignar un codigo único')
}
