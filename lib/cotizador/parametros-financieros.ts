// Parámetros financieros del proyecto (IVA, garantía, costos operativos, imprevistos, descuento comercial,
// ajuste). Extraído de actualizarParametrosFinancierosAction (lib/data/actions/core.ts) sin cambiar la regla:
// el ERP y el MCP llaman a esta misma función.
import { eq } from 'drizzle-orm'
import * as s from '@/lib/db/schema'
import type { Proyecto } from '@/lib/data/contracts'
import { validarEntrada } from '@/lib/validacion/validar'
import { parametrosFinancierosSchema } from '@/lib/validacion/cotizador'
import { exigirDescuentoContraSubtotal } from '@/lib/validacion/descuento'
import { subtotalConceptosProyectoEn } from './subtotal-conceptos'
import type { Conexion } from './conexion'

/** Campos monetarios de proyecto que se auditan al cambiar (t-195). */
const CAMPOS_MONTO_PROYECTO = ['costosOperativos', 'imprevistosInstalacion', 'descuentoComercial', 'ajusteArbitrario'] as const

/** Quién cambia el monto, para la auditoría (audit_logs). `null` si no hay sesión. */
export interface ActorAuditoria {
  usuarioId: string | null
  rol: string | null
}

export type ParametrosFinancierosProyecto = Partial<Pick<Proyecto, 'aplicaIva' | 'porcentajeIva' | 'garantiaAnios' | 'costosOperativos' | 'imprevistosInstalacion' | 'descuentoComercial' | 'ajusteArbitrario'>>

/**
 * Aplica los parámetros financieros dentro de la conexión dada (base o transacción).
 * - Forma: validarEntrada(parametrosFinancierosSchema); IVA clamp 0..100 (porcentaje numeric(5,2)).
 * - Descuento: no puede superar el subtotal de conceptos con los montos que quedarían guardados.
 * - Auditoría: cada cambio de monto queda en audit_logs en la MISMA transacción que el UPDATE.
 * Devuelve el proyecto actualizado, o null si no existe.
 */
export async function aplicarParametrosFinancieros(
  tx: Conexion,
  id: string,
  partial: ParametrosFinancierosProyecto,
  actor: ActorAuditoria,
): Promise<Proyecto | null> {
  // porcentaje_iva es numeric(5,2) — un valor fuera de [0,100] rompe la constraint de Postgres
  // con "numeric field overflow" (incidente real en producción, 2026-09-11, causado por un
  // input sin tope en el cliente). Server-side es la defensa que no se puede saltar.
  // t-172: validarEntrada rechaza ahora cualquier campo no-numérico/negativo ANTES del clamp de
  // abajo (que sigue intacto — el clamp resuelve el rango, Zod resuelve la forma/tipo).
  const datos = { ...validarEntrada(parametrosFinancierosSchema, partial) }
  if (datos.porcentajeIva !== undefined) {
    const n = Math.min(Math.max(Number(datos.porcentajeIva) || 0, 0), 100)
    datos.porcentajeIva = String(n)
  }
  // t-195: cada cambio de monto queda en audit_logs (antes/después, usuario, fecha) en la MISMA
  // transacción que el UPDATE: no puede quedar un monto cambiado sin rastro.
  const [previo] = await tx.select().from(s.proyectos).where(eq(s.proyectos.id, id)).limit(1)
  if (!previo) return null
  // Total no negativo (decisión 2026-12-19): si la llamada trae descuento, este no puede superar el
  // subtotal de conceptos con los montos que quedarían guardados. Sin conceptos, solo cuenta la forma.
  if (datos.descuentoComercial !== undefined) {
    const subtotal = await subtotalConceptosProyectoEn(tx, id, {
      costosOperativos: datos.costosOperativos ?? previo.costosOperativos,
      imprevistosInstalacion: datos.imprevistosInstalacion ?? previo.imprevistosInstalacion,
      ajusteArbitrario: datos.ajusteArbitrario ?? previo.ajusteArbitrario,
    })
    exigirDescuentoContraSubtotal(datos.descuentoComercial, subtotal)
  }
  const cambios: Record<string, { antes: string | null; despues: string }> = {}
  for (const campo of CAMPOS_MONTO_PROYECTO) {
    const nuevo = datos[campo]
    if (nuevo === undefined) continue
    const antes = previo[campo] === null || previo[campo] === undefined ? null : String(previo[campo])
    // Comparación numérica: el descuento es porcentaje con decimales (12.5), y la parte entera
    // ocultaría un cambio de 12.5 a 12. Para pesos enteros el resultado no cambia.
    if (antes === null || Number(antes) !== Number(nuevo)) {
      cambios[campo] = { antes, despues: String(nuevo) }
    }
  }
  const [actualizado] = await tx.update(s.proyectos).set({ ...datos, updatedAt: new Date().toISOString() }).where(eq(s.proyectos.id, id)).returning()
  if (Object.keys(cambios).length > 0) {
    await tx.insert(s.auditLogs).values({
      accion: 'actualizar_montos_proyecto',
      entidadTipo: 'proyecto',
      entidadId: id,
      actorId: actor.usuarioId,
      actorRol: actor.rol,
      cambiosJson: cambios,
    })
  }
  return (actualizado as unknown as Proyecto) ?? null
}
