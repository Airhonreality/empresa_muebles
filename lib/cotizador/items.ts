// Reglas de escritura de ítems de cotización.
// Extraídas de lib/data/actions/core.ts sin cambiar su lógica: las Server Actions del ERP y las operaciones del
// MCP llaman a estas mismas funciones (una sola regla). `tx` es la base o una transacción.
import { eq } from 'drizzle-orm'
import * as s from '@/lib/db/schema'
import { calcularTotalLinea } from '@/lib/dinero/calculo'
import { sanitizarUrlsFotos } from '@/lib/r2/sanitize'
import { sanitizarCamposPersonalizados } from '@/lib/data/actions/mappers'
import { validarEntrada } from '@/lib/validacion/validar'
import { itemCrearSchema, itemActualizarSchema } from '@/lib/validacion/cotizador'
import type { ItemVariante } from '@/lib/data/contracts'
import type { Conexion } from './conexion'

export async function crearItemEn(
  tx: Conexion,
  data: Partial<ItemVariante> & { varianteId: string; catalogoId: string | null; cantidad: string }
): Promise<ItemVariante> {
  const validado = validarEntrada(itemCrearSchema, data)
  const precioUnitario = validado.precioUnitario ?? '0'
  // DEC-1 (2026-09-05, plan_cotizador_tanstack_query.md): id opcional cliente-generado
  // (crypto.randomUUID()) para la mutation optimista de TanStack Query. onConflictDoNothing
  // hace que un reintento con el mismo id (retry de red, doble-submit, re-run del onMutate)
  // sea idempotente en vez de duplicar la línea — mismo patrón que crearProyectoAction.
  const [nuevo] = await tx.insert(s.itemsVariante).values({
    id: validado.id,
    varianteId: validado.varianteId,
    catalogoId: validado.catalogoId,
    nombrePersonalizado: validado.nombrePersonalizado ?? null,
    cantidad: validado.cantidad,
    precioUnitario,
    totalLinea: String(calcularTotalLinea(validado.cantidad, precioUnitario)),
    anulado: validado.anulado ?? false,
    esReferencial: validado.esReferencial ?? false,
    fuenteReferencial: validado.fuenteReferencial ?? null,
    grupoReferencial: validado.grupoReferencial ?? null,
    comentario: validado.comentario ?? null,
    grupoItemId: validado.grupoItemId ?? null,
    fotoUrl: validado.fotoUrl ? (sanitizarUrlsFotos([validado.fotoUrl])?.[0] ?? null) : null,
    marca: validado.marca ?? null,
    referencia: validado.referencia ?? null,
    color: validado.color ?? null,
    dimensiones: validado.dimensiones ?? null,
    acabado: validado.acabado ?? null,
    espesor: validado.espesor ?? null,
    camposPersonalizados: sanitizarCamposPersonalizados(validado.camposPersonalizados),
    // 🆕 Jornadas por item (Fase 3.2, 2026-10-29)
    jornadasDesarrolloTecnico: validado.jornadasDesarrolloTecnico ?? '0',
    jornadasEnsamblajeTaller: validado.jornadasEnsamblajeTaller ?? '0',
    jornadasInstalacionObra: validado.jornadasInstalacionObra ?? '0',
  }).onConflictDoNothing({ target: s.itemsVariante.id }).returning()

  if (!nuevo) {
    if (!validado.id) throw new Error('crearItemAction: conflicto de id sin id de entrada')
    const [existente] = await tx.select().from(s.itemsVariante).where(eq(s.itemsVariante.id, validado.id))
    if (existente) return existente as unknown as ItemVariante
    throw new Error('crearItemAction: conflicto de id sin fila existente')
  }
  return nuevo as unknown as ItemVariante
}

export async function actualizarItemEn(
  tx: Conexion,
  id: string,
  partial: Partial<Pick<ItemVariante, 'catalogoId' | 'cantidad' | 'precioUnitario' | 'nombrePersonalizado' | 'anulado' | 'esReferencial' | 'fuenteReferencial' | 'grupoReferencial' | 'comentario' | 'grupoItemId' | 'fotoUrl' | 'marca' | 'referencia' | 'color' | 'dimensiones' | 'acabado' | 'espesor' | 'camposPersonalizados' | 'jornadasDesarrolloTecnico' | 'jornadasEnsamblajeTaller' | 'jornadasInstalacionObra'>>
): Promise<ItemVariante | null> {
  const validado = validarEntrada(itemActualizarSchema, partial)
    const [actual] = await tx.select().from(s.itemsVariante).where(eq(s.itemsVariante.id, id))
    if (!actual) return null
    const cantidad = validado.cantidad ?? actual.cantidad
    const precioUnitario = validado.precioUnitario ?? actual.precioUnitario
    const [actualizado] = await tx.update(s.itemsVariante).set({
      ...validado,
      ...(validado.camposPersonalizados !== undefined
        ? { camposPersonalizados: sanitizarCamposPersonalizados(validado.camposPersonalizados) }
        : {}),
      fotoUrl: validado.fotoUrl !== undefined ? (validado.fotoUrl ? (sanitizarUrlsFotos([validado.fotoUrl])?.[0] ?? null) : null) : undefined,
      totalLinea: String(calcularTotalLinea(cantidad, precioUnitario)),
      updatedAt: new Date().toISOString(),
    }).where(eq(s.itemsVariante.id, id)).returning()
    return actualizado as unknown as ItemVariante
}

export async function eliminarItemEn(
  tx: Conexion,
  id: string
): Promise<boolean> {
    const [item] = await tx.select().from(s.itemsVariante).where(eq(s.itemsVariante.id, id))
    if (!item) return false

    // Verificar si el ítem está referenciado en BOM (producción)
    const [bom] = await tx
      .select({ id: s.bomMaterial.id })
      .from(s.bomMaterial)
      .where(eq(s.bomMaterial.itemVarianteId, id))
      .limit(1)

    // Verificar si el proyecto padre ya tiene contrato emitido
    let tieneContrato = false
    const [variante] = await tx
      .select({ proyectoId: s.espacioVariantes.proyectoId })
      .from(s.espacioVariantes)
      .where(eq(s.espacioVariantes.id, item.varianteId))
      .limit(1)

    if (variante?.proyectoId) {
      const [contrato] = await tx
        .select({ id: s.contratos.id })
        .from(s.contratos)
        .where(eq(s.contratos.proyectoId, variante.proyectoId))
        .limit(1)
      tieneContrato = Boolean(contrato)
    }

    if (bom || tieneContrato) {
      // Soft delete si hay contrato o BOM (auditoría / trazabilidad)
      const [actualizado] = await tx
        .update(s.itemsVariante)
        .set({ anulado: true, updatedAt: new Date().toISOString() })
        .where(eq(s.itemsVariante.id, id))
        .returning()
      return Boolean(actualizado)
    }

    // Hard delete en borrador (cero registros fantasmas en Neon)
    const [eliminado] = await tx
      .delete(s.itemsVariante)
      .where(eq(s.itemsVariante.id, id))
      .returning({ id: s.itemsVariante.id })
    return Boolean(eliminado)
}

