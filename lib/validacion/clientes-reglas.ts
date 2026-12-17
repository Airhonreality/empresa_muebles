// Regla de negocio compartida de clientes (D3, docs/mision_fase2.md): un documento no puede repetirse entre clientes.
// La usan la UI (lib/data/actions/core.ts: crearClienteAction, actualizarClienteAction) y el MCP
// (lib/ops/entidades/clientes.ts, bloque `unico`). Mismo mensaje en ambas superficies.
import { eq, and, ne, sql } from 'drizzle-orm'
import * as s from '@/lib/db/schema'
import type { Ejecutor } from '@/lib/ops/repositorio'

/** Mensaje único cuando el documento ya pertenece a otro cliente. */
export function mensajeDocumentoDuplicado(idExistente: string): string {
  return `Ya existe un cliente con ese documento (id ${idExistente}). Úsalo en la cotización en lugar de crear otro.`
}

/**
 * Serializa las altas/ediciones concurrentes del mismo documento. No hay índice único sobre clientes.documento (no se
 * toca el schema), así que sin esto dos transacciones simultáneas pueden pasar la comprobación y crear el duplicado.
 * El bloqueo es de transacción (xact): se libera al terminar la transacción que lo tomó. Debe llamarse dentro de una
 * transacción, antes de verificarDocumentoUnico. Un documento vacío no bloquea nada.
 */
export async function bloquearDocumentoCliente(ex: Ejecutor, documento: string): Promise<void> {
  const doc = documento.trim()
  if (doc === '') return
  await ex.execute(sql`SELECT pg_advisory_xact_lock(hashtext('cliente-documento:' || ${doc}))`)
}

/**
 * Bloquea el documento y luego comprueba que no pertenezca a otro cliente. Es el camino que usan la UI y el MCP:
 * tomar el bloqueo antes de verificar es lo que hace segura la comprobación frente a altas simultáneas.
 */
export async function verificarDocumentoUnicoBloqueado(ex: Ejecutor, documento: string, excluirId?: string): Promise<string | null> {
  await bloquearDocumentoCliente(ex, documento)
  return verificarDocumentoUnico(ex, documento, excluirId)
}

/**
 * Busca otro cliente con el mismo documento. Devuelve el id del existente o null.
 * `excluirId`: al actualizar, el propio cliente no cuenta como duplicado.
 * Un documento vacío no se valida (no es identidad).
 */
export async function verificarDocumentoUnico(ex: Ejecutor, documento: string, excluirId?: string): Promise<string | null> {
  const doc = documento.trim()
  if (doc === '') return null
  const condicion = excluirId
    ? and(eq(s.clientes.documento, doc), ne(s.clientes.id, excluirId))
    : eq(s.clientes.documento, doc)
  const [f] = await ex.select({ id: s.clientes.id }).from(s.clientes).where(condicion).limit(1)
  return f?.id ?? null
}
