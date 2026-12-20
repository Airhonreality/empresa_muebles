// Alta y edición de datos maestros del proyecto (cotización). Extraído de lib/data/actions/core.ts: el ERP y el
// MCP usan estas funciones (una sola regla de valores por defecto y de lista blanca de edición).
import { eq } from 'drizzle-orm'
import * as s from '@/lib/db/schema'
import type { Proyecto } from '@/lib/data/contracts'
import { filtrarEdicionProyecto, type DatosEdicionProyecto } from '@/lib/data/proyecto-edicion'
import type { Conexion } from './conexion'
import { exigirVerificadorValido } from '@/lib/auth/verificadores'

/**
 * Fija el verificador de la cotización. Es la única escritura de este campo: la regla (un empleado activo con rol de
 * verificador, D3/I-035) se cumple aquí y la usan el ERP y el MCP. Si la regla no se cumple, lanza y no escribe nada.
 */
export async function fijarVerificadorEn(tx: Conexion, id: string, verificadorId: string): Promise<Proyecto | null> {
  await exigirVerificadorValido(verificadorId)
  const [actualizado] = await tx.update(s.proyectos)
    .set({ verificadorId, updatedAt: new Date().toISOString() })
    .where(eq(s.proyectos.id, id)).returning()
  return (actualizado as unknown as Proyecto) ?? null
}

/** Valores de una cotización nueva. El estado inicial lo fija el servidor ('activa'); el código lo genera el llamador. */
export function valoresNuevoProyecto(
  codigo: string,
  data: Omit<Partial<Proyecto>, 'estado'> & { nombreProyecto: string },
  descuentoComercial: string,
) {
  return {
    id: data.id,
    codigo,
    nombreProyecto: data.nombreProyecto,
    estado: 'activa' as const,
    tipoProyecto: (data.tipoProyecto as 'personalizado' | 'producto_fijo') ?? 'personalizado',
    direccionObra: data.direccionObra ?? null,
    costosOperativos: data.costosOperativos ?? '0',
    imprevistosInstalacion: data.imprevistosInstalacion ?? '0',
    descuentoComercial,
    ajusteArbitrario: data.ajusteArbitrario ?? '0',
    aplicaIva: data.aplicaIva ?? false,
    porcentajeIva: data.porcentajeIva ?? '19',
    garantiaAnios: data.garantiaAnios ?? 2,
    diasEntregaEstimados: data.diasEntregaEstimados ?? null,
    descripcionSemantica: data.descripcionSemantica ?? null,
    clienteId: data.clienteId ?? null,
    comercialId: data.comercialId ?? null,
    verificadorId: data.verificadorId ?? null,
    fechaEntradaDesarrollo: data.fechaEntradaDesarrollo ?? null,
    comercialVendedorId: data.comercialVendedorId ?? null,
  }
}

/** Edita solo los campos de la lista blanca (lib/data/proyecto-edicion.ts). Estado y montos tienen su propia regla. */
export async function actualizarDatosProyectoEn(tx: Conexion, id: string, partial: DatosEdicionProyecto): Promise<Proyecto | null> {
  const cambios = filtrarEdicionProyecto(partial)
  const [actualizado] = await tx.update(s.proyectos)
    .set({ ...cambios, tipoProyecto: cambios.tipoProyecto as 'personalizado' | 'producto_fijo' | undefined, updatedAt: new Date().toISOString() })
    .where(eq(s.proyectos.id, id)).returning()
  return (actualizado as unknown as Proyecto) ?? null
}
