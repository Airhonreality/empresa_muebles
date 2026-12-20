// t-188/t-189: cola de conversiones offline de Google Ads.
//
// Se escribe una fila `pendiente` cuando un contrato firmado se puede atribuir a un clic de
// Google (gclid/wbraid/gbraid). La subida real necesita la API de Ads (t-110, credenciales
// [SOLO_HUMANO]); hasta entonces esto es el registro que el uploader futuro va a procesar.
//
// Vive fuera de un archivo `'use server'` para poder reutilizarse desde las Server Actions de
// contratos y de leads sin duplicar la regla de idempotencia.
import { and, desc, eq } from 'drizzle-orm'
import { db } from '@/lib/db/client'
import * as s from '@/lib/db/schema'

/** Ejecutor: la base o una transacción del llamador (en cuyo caso la escritura va en un savepoint). */
export type EjecutorConversion = Pick<typeof db, 'select' | 'insert' | 'update' | 'transaction'>

/**
 * Marca `contrato_firmado` en el lead que originó el proyecto del contrato, desde cualquier etapa
 * (incluida `descartado`: un lead descartado que firma es cliente real).
 *
 * Además encola el evento de conversión para Ads, pero solo si el lead tiene identificador de clic
 * de Google (un lead orgánico no se puede subir a Ads). El evento es idempotente por (lead, contrato).
 *
 * Devuelve `true` solo si encoló un evento nuevo. Cualquier fallo acá NUNCA debe tumbar la firma del
 * contrato ni la asociación: por eso el error se registra y se devuelve `false`.
 */
export async function registrarConversionOfflineDeContrato(
  contrato: {
    id: string
    proyectoId: string
    valorTotal: string | null
  },
  leadIdForzado?: string,
  ex: EjecutorConversion = db,
): Promise<boolean> {
  try {
    // Con `ex` = transacción del llamador, esto es un savepoint: un fallo aquí revierte solo esta parte y la
    // transacción de la firma o de la asociación sigue viva. El error se registra y se devuelve false.
    return await ex.transaction(async (t) => {
    const [lead] = leadIdForzado
      ? await t.select().from(s.leads).where(eq(s.leads.id, leadIdForzado)).limit(1)
      : await t
          .select()
          .from(s.leads)
          .where(eq(s.leads.proyectoId, contrato.proyectoId))
          .orderBy(desc(s.leads.createdAt))
          .limit(1)

    if (!lead) return false

    // Evento de Ads: solo con identificador de clic, y una sola vez por (lead, contrato).
    let encolado = false
    if (lead.gclid || lead.wbraid || lead.gbraid) {
      const [existente] = await t
        .select({ id: s.eventosConversionOffline.id })
        .from(s.eventosConversionOffline)
        .where(
          and(
            eq(s.eventosConversionOffline.leadId, lead.id),
            eq(s.eventosConversionOffline.contratoId, contrato.id)
          )
        )
        .limit(1)
      if (!existente) {
        await t.insert(s.eventosConversionOffline).values({
          leadId: lead.id,
          contratoId: contrato.id,
          nombreEventoGoogle: 'contrato_firmado',
          valorConversion: contrato.valorTotal ?? '0',
          gclidUsado: lead.gclid ?? lead.wbraid ?? lead.gbraid,
          hashedPhoneUsado: lead.hashedPhone,
          estadoEnvio: 'pendiente',
        })
        encolado = true
      }
    }

    // Etapa: contrato firmado manda desde cualquier etapa, incluida descartado (un lead descartado
    // que firma es cliente real). Con ya en contrato_firmado no se reescribe updated_at.
    if (lead.etapa !== 'contrato_firmado') {
      await t
        .update(s.leads)
        .set({ etapa: 'contrato_firmado', updatedAt: new Date().toISOString() })
        .where(eq(s.leads.id, lead.id))
    }

    return encolado
    })
  } catch (error) {
    console.error('No se pudo encolar la conversión offline del contrato:', error)
    return false
  }
}
