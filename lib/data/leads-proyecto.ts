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
import { eq, like } from 'drizzle-orm'
import { db } from '@/lib/db/client'
import * as s from '@/lib/db/schema'
import { generarCodigoCotizacion, prefijoCodigoFecha } from './codigos-cotizacion'

const MAX_INTENTOS_CODIGO = 5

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
 */
export async function crearClienteYPropuestaDesdeLead(leadId: string): Promise<ResultadoLeadProyecto | null> {
  for (let intento = 0; intento < MAX_INTENTOS_CODIGO; intento++) {
    try {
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
