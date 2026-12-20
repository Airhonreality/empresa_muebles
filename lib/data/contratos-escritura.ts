// lib/data/contratos-escritura.ts
// Escritura del contrato del proyecto, de la retoma de medidas y de los cambios de contrato. Es la ÚNICA regla de
// guardado: la usan las server actions del ERP (lib/data/actions/core.ts y f3.ts) y las operaciones del MCP
// (lib/ops/entidades/contrato.ts). Cada función recibe la transacción del llamador y no abre la suya: así el ERP y la
// IA escriben lo mismo, con las mismas validaciones.
import { eq } from 'drizzle-orm'
import type { PgDatabase } from 'drizzle-orm/pg-core'
import type { PostgresJsQueryResultHKT } from 'drizzle-orm/postgres-js'
import * as s from '@/lib/db/schema'
import { sanitizarUrlsFotos } from '@/lib/r2/sanitize'
import { derivarEntradaHitos, requisitosPendientes, type HitoParaValidar, type RequisitoPendiente } from './contrato-validacion'
import type { DatosContratoEdicion, DatosContratoNuevo, HitoPagoInput } from './contracts'

/** Ejecutor de lectura y escritura: la base o una transacción (una transacción es también un PgDatabase). */
export type Consultor = PgDatabase<PostgresJsQueryResultHKT, typeof s>

/** Descripción del cambio de contrato que abre una anomalía de retoma. Es la misma constante para escribirlo y para
 *  deduplicarlo: no se busca por subcadena (antes `includes('Retoma')` no coincidía y cada guardado duplicaba el cambio). */
export const DESCRIPCION_ANOMALIA_RETOMA = 'Anomalía detectada en retoma de medidas'

/** Columnas del contrato que se escriben en alta y en edición. `proyectoId` y `codigoContrato` quedan AFUERA a
 *  propósito: son inmutables una vez creado el contrato (cambiar el código rompería el UNIQUE y la referencia del
 *  cliente ya emitido). */
export function columnasContrato(data: DatosContratoEdicion) {
  return {
    valorTotal: data.valorTotal,
    fechaContrato: data.fechaContrato ?? null,
    plazoSemanas: data.plazoSemanas ?? null,
    plazoEjecucionTexto: data.plazoEjecucionTexto ?? '4 a 5',
    fechaEntregaMaxima: data.fechaEntregaMaxima ?? null,
    holguraDias: data.holguraDias ?? 8,
    garantiaAnios: data.garantiaAnios ?? 2,
    objetoItems: data.objetoItems ?? null,
    alcanceSuministros: data.alcanceSuministros ?? null,
    anexoPropuestaIdentificacion: data.anexoPropuestaIdentificacion ?? null,
    especificacionesEstructura: data.especificacionesEstructura ?? null,
    especificacionesHerrajes: data.especificacionesHerrajes ?? null,
    especificacionesMesones: data.especificacionesMesones ?? null,
    especificacionesDesmonte: data.especificacionesDesmonte ?? null,
    contratanteDomicilio: data.contratanteDomicilio ?? null,
    emailAsunto: data.emailAsunto ?? null,
    emailCuerpo: data.emailCuerpo ?? null,
    // t-170: `?? true` y no `?? false`. Un UPDATE que no mencione el campo tiene que dejar el
    // numeral SEXTA como estaba; si el default fuera `false`, reabrir el modal para cambiar otra
    // cosa borraría en silencio la cláusula de penalidad de un contrato ya firmado.
    aplicaClausulaPenalidad: data.aplicaClausulaPenalidad ?? true,
    aplicaPenalidadDefinitiva: data.aplicaPenalidadDefinitiva ?? true,
    incluyeIVA: data.incluyeIVA ?? false,
  }
}

/** t-166: `orden` en base 1. La UI numera los hitos desde 1, así que base 1 es la correcta. */
export function filasHitos(contratoId: string, hitos: readonly HitoPagoInput[]) {
  return hitos.map((h, i) => ({
    contratoId,
    orden: i + 1,
    tipo: h.tipo,
    montoOPorcentaje: h.monto,
    razon: h.razon,
  }))
}

/** Campos del contrato que mira la validación, tal como quedan guardados al escribir. */
export interface CamposValidablesContrato {
  valorTotal: string
  plazoSemanas?: number | null
  fechaEntregaMaxima?: string | null
  anexoPropuestaIdentificacion?: string | null
}

/**
 * Requisitos pendientes del contrato, con la MISMA función que usa la pantalla (requisitosPendientes, en
 * lib/data/contrato-validacion.ts): contratante, valor > 0, al menos 2 hitos, suma 100 % (o suma en pesos que
 * cuadra con el total si hay montos fijos), plazo entero, fecha de entrega y anexo. Lo que la pantalla trae consigo
 * (el cliente vinculado) se toma del proyecto. Lanza si la cotización no existe.
 */
export async function pendientesDeContrato(
  ex: Consultor,
  proyectoId: string,
  campos: CamposValidablesContrato,
  hitos: readonly HitoParaValidar[],
): Promise<RequisitoPendiente[]> {
  const [proyecto] = await ex.select({ clienteId: s.proyectos.clienteId }).from(s.proyectos).where(eq(s.proyectos.id, proyectoId))
  if (!proyecto) throw new Error('El contrato no se guarda: la cotización no existe.')
  let nombreCliente = ''
  if (proyecto.clienteId) {
    const [cliente] = await ex.select({ nombre: s.clientes.nombre }).from(s.clientes).where(eq(s.clientes.id, proyecto.clienteId))
    nombreCliente = cliente?.nombre ?? ''
  }
  return requisitosPendientes({
    tieneCliente: proyecto.clienteId !== null,
    nombreCliente,
    valorTotal: campos.valorTotal,
    plazoSemanas: campos.plazoSemanas == null ? '' : String(campos.plazoSemanas),
    fechaEntregaMaxima: campos.fechaEntregaMaxima ?? '',
    anexoPropuestaIdentificacion: campos.anexoPropuestaIdentificacion ?? '',
    ...derivarEntradaHitos(campos.valorTotal, hitos),
  })
}

/**
 * Valida el contrato dentro de la misma transacción que escribe, así que un rechazo no deja filas. No marca el
 * contrato como firmado: solo valida que esté completo.
 */
async function exigirContratoCompleto(
  tx: Consultor,
  proyectoId: string,
  campos: CamposValidablesContrato,
  hitos: readonly HitoParaValidar[],
): Promise<void> {
  const pendientes = await pendientesDeContrato(tx, proyectoId, campos, hitos)
  if (pendientes.length > 0) {
    throw new Error(`El contrato no se guarda. ${pendientes.map((r) => r.mensaje).join(' ')}`)
  }
}

/** Alta del contrato con su plan de pagos. Valida, inserta el contrato y los hitos. */
export async function crearContratoEnTx(tx: Consultor, data: DatosContratoNuevo) {
  await exigirContratoCompleto(tx, data.proyectoId, data, data.hitos ?? [])
  const [creado] = await tx
    .insert(s.contratos)
    .values({ proyectoId: data.proyectoId, codigoContrato: data.codigoContrato, ...columnasContrato(data) })
    .returning()
  const hitos = data.hitos ?? []
  if (hitos.length > 0) {
    await tx.insert(s.hitosPago).values(filasHitos(creado.id, hitos))
  }
  return creado
}

/**
 * Edita un contrato existente. Contrato y hitos van en la MISMA transacción: si el plan de pagos quedara a medias con
 * el encabezado actualizado, el contrato impreso ya no cuadraría con los hitos. Sin `hitos` en la entrada, el plan que
 * queda es el que ya existe y se valida contra ese. Devuelve `null` si el id no existe.
 */
export async function actualizarContratoEnTx(tx: Consultor, id: string, data: DatosContratoEdicion) {
  const [previo] = await tx.select({ proyectoId: s.contratos.proyectoId }).from(s.contratos).where(eq(s.contratos.id, id))
  if (!previo) return null
  const hitosQueQuedan: HitoParaValidar[] = data.hitos ?? (await tx
    .select({ tipo: s.hitosPago.tipo, monto: s.hitosPago.montoOPorcentaje })
    .from(s.hitosPago)
    .where(eq(s.hitosPago.contratoId, id)))
  await exigirContratoCompleto(tx, previo.proyectoId, data, hitosQueQuedan)
  const [fila] = await tx
    .update(s.contratos)
    .set({ ...columnasContrato(data), updatedAt: new Date().toISOString() })
    .where(eq(s.contratos.id, id))
    .returning()
  if (!fila) return null

  if (data.hitos !== undefined) {
    // Reemplazo completo del plan de pagos: se borra el anterior y se reinserta el nuevo con `orden` reasignado,
    // para que quitar un hito medio no deje huecos en la numeración.
    await tx.delete(s.hitosPago).where(eq(s.hitosPago.contratoId, id))
    if (data.hitos.length > 0) {
      await tx.insert(s.hitosPago).values(filasHitos(id, data.hitos))
    }
  }
  return fila
}

/** Registra un cambio de contrato (adicional, cambio o reproceso). */
export async function crearCambioContratoEnTx(tx: Consultor, datos: typeof s.cambiosContrato.$inferInsert) {
  const [nuevo] = await tx.insert(s.cambiosContrato).values(datos).returning()
  return nuevo
}

/**
 * Guarda la retoma de medidas del proyecto (una por proyecto: la crea o la actualiza). Si la retoma marca anomalía,
 * abre un cambio de contrato con DESCRIPCION_ANOMALIA_RETOMA, una sola vez.
 */
export async function guardarRetomaEnTx(
  tx: Consultor,
  proyectoId: string,
  data: { medidas?: Record<string, unknown>; fotos?: string[]; anomaliaDetectada?: boolean },
) {
  const [existente] = await tx.select().from(s.retomas).where(eq(s.retomas.proyectoId, proyectoId))
  const anomalia = data.anomaliaDetectada ?? existente?.anomaliaDetectada ?? false
  let retoma: typeof s.retomas.$inferSelect
  if (existente) {
    const fotos = sanitizarUrlsFotos(data.fotos) ?? existente.fotos
    const [actualizada] = await tx.update(s.retomas).set({
      medidas: data.medidas ?? existente.medidas, fotos, anomaliaDetectada: anomalia, updatedAt: new Date().toISOString(),
    }).where(eq(s.retomas.id, existente.id)).returning()
    retoma = actualizada
  } else {
    const [nueva] = await tx.insert(s.retomas).values({
      proyectoId, medidas: data.medidas ?? null, fotos: sanitizarUrlsFotos(data.fotos) ?? [], anomaliaDetectada: anomalia,
    }).returning()
    retoma = nueva
  }
  if (anomalia) {
    const cambiosExistentes = await tx.select().from(s.cambiosContrato).where(eq(s.cambiosContrato.proyectoId, proyectoId))
    const yaExiste = cambiosExistentes.some((c) => c.descripcion === DESCRIPCION_ANOMALIA_RETOMA)
    if (!yaExiste) {
      await tx.insert(s.cambiosContrato).values({
        proyectoId, tipoCambio: 'cambio', descripcion: DESCRIPCION_ANOMALIA_RETOMA, disparaDesfase: true,
      })
    }
  }
  return retoma
}
