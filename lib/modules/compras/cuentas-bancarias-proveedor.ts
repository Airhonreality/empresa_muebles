// lib/modules/compras/cuentas-bancarias-proveedor.ts
// Regla de escritura de las cuentas bancarias y llaves de pago de un proveedor. La usan la pantalla
// (lib/data/actions/f6.ts) y el MCP (lib/ops/entidades/catalogo-ia.ts), así las dos vías escriben igual:
//   - Una sola cuenta principal por proveedor: al marcar una como principal, las demás dejan de serlo.
//   - Una actualización solo toca los campos que llegan (undefined); el resto se conserva.
// No valida qué pide cada tipo (banco, Nequi, Daviplata, Bre-B, otro): eso lo valida quien recibe la entrada.
import { eq } from 'drizzle-orm'
import * as s from '@/lib/db/schema'
import type { Ejecutor } from '@/lib/ops/repositorio'

export type FilaCuentaProveedor = typeof s.proveedorCuentasBancarias.$inferSelect

/** Campos de una cuenta. En una actualización, undefined = no cambia; null = se borra el dato. */
export interface CamposCuentaProveedor {
  tipo: string
  alias: string | null
  bancoId: string | null
  tipoCuenta: string | null
  numeroCuenta: string | null
  titular: string | null
  documentoTitular: string | null
  tipoLlave: string | null
  llave: string | null
  esPrincipal: boolean
  activa: boolean
  notas: string | null
}

export type CamposCuentaParciales = Partial<CamposCuentaProveedor>

export type EntradaCrearCuentaProveedor = CamposCuentaParciales & { proveedorId: string; tipo: string }

async function desmarcarPrincipales(ex: Ejecutor, proveedorId: string, ahora: string): Promise<void> {
  await ex
    .update(s.proveedorCuentasBancarias)
    .set({ esPrincipal: false, updatedAt: ahora })
    .where(eq(s.proveedorCuentasBancarias.proveedorId, proveedorId))
}

/** Crea la cuenta. Si llega como principal, las demás cuentas del proveedor dejan de serlo. */
export async function crearCuentaBancariaProveedor(
  ex: Ejecutor,
  datos: EntradaCrearCuentaProveedor,
  ahora: string,
): Promise<FilaCuentaProveedor> {
  if (datos.esPrincipal) await desmarcarPrincipales(ex, datos.proveedorId, ahora)
  const [nueva] = await ex
    .insert(s.proveedorCuentasBancarias)
    .values({
      proveedorId: datos.proveedorId,
      tipo: datos.tipo,
      alias: datos.alias ?? null,
      bancoId: datos.bancoId ?? null,
      tipoCuenta: datos.tipoCuenta ?? null,
      numeroCuenta: datos.numeroCuenta ?? null,
      titular: datos.titular ?? null,
      documentoTitular: datos.documentoTitular ?? null,
      tipoLlave: datos.tipoLlave ?? null,
      llave: datos.llave ?? null,
      esPrincipal: datos.esPrincipal ?? false,
      activa: datos.activa ?? true,
      notas: datos.notas ?? null,
      updatedAt: ahora,
    })
    .returning()
  return nueva
}

/**
 * Actualiza los campos recibidos. Si llega como principal, las demás cuentas del mismo proveedor dejan de serlo.
 * Devuelve null si la cuenta no existe.
 */
export async function actualizarCuentaBancariaProveedor(
  ex: Ejecutor,
  id: string,
  datos: CamposCuentaParciales,
  ahora: string,
): Promise<FilaCuentaProveedor | null> {
  const [actual] = await ex.select().from(s.proveedorCuentasBancarias).where(eq(s.proveedorCuentasBancarias.id, id))
  if (!actual) return null
  if (datos.esPrincipal) await desmarcarPrincipales(ex, actual.proveedorId, ahora)
  const [actualizada] = await ex
    .update(s.proveedorCuentasBancarias)
    .set({
      tipo: datos.tipo,
      alias: datos.alias,
      bancoId: datos.bancoId,
      tipoCuenta: datos.tipoCuenta,
      numeroCuenta: datos.numeroCuenta,
      titular: datos.titular,
      documentoTitular: datos.documentoTitular,
      tipoLlave: datos.tipoLlave,
      llave: datos.llave,
      esPrincipal: datos.esPrincipal,
      activa: datos.activa,
      notas: datos.notas,
      updatedAt: ahora,
    })
    .where(eq(s.proveedorCuentasBancarias.id, id))
    .returning()
  return actualizada ?? null
}

/** Borra la cuenta (borrado definitivo). Devuelve false si no existía. No mira si era la principal, igual que la pantalla. */
export async function eliminarCuentaBancariaProveedor(ex: Ejecutor, id: string): Promise<boolean> {
  const [eliminada] = await ex
    .delete(s.proveedorCuentasBancarias)
    .where(eq(s.proveedorCuentasBancarias.id, id))
    .returning({ id: s.proveedorCuentasBancarias.id })
  return Boolean(eliminada)
}
