// lib/ops/entidades/contrato.ts
// Contrato del proyecto por MCP. Orden del Supervisor (2026-12-19): la IA hace todo lo que un humano hace en el ERP,
// con las mismas reglas. La regla de guardado vive en lib/data/contratos-escritura.ts y la comparten el ERP y el MCP.
//
// Reglas heredadas del ERP (app/erp/(modern)/cotizador/ContratoModal.tsx):
//  - Una cotización tiene un solo contrato. contrato.crear rechaza si ya existe; los cambios van por contrato.actualizar.
//  - Requisitos (requisitosPendientes): contratante, valor > 0, al menos 2 hitos, suma 100 % o montos fijos que cuadran
//    con el total, plazo entero, fecha de entrega y anexo. Se valida al proponer y de nuevo al confirmar, dentro de la
//    transacción que escribe.
//  - Con contrato firmado no cambian plazo, fecha de entrega, cláusula SEXTA, penalidad definitiva ni IVA. Lo que cambie
//    después de la firma se registra como cambio de contrato (contrato.cambio_registrar), no como edición.
//  - El valor, el objeto y las especificaciones salen de la cotización. Si la cotización cambia entre la propuesta y la
//    confirmación, la propuesta vuelve a pendiente con el resumen nuevo (ErrorRevalidacion).
//  - Guardar el contrato pasa el lead del proyecto a contrato_firmado y encola la conversión de Google si hay clic
//    (registrarConversionOfflineDeContrato, con savepoint dentro de la transacción).
//
// Fuera de alcance de esta entidad, a propósito: la firma. El estado 'firmado' existe en la base y el ERP lo lee como
// candado, pero ninguna acción del ERP lo escribe. No se inventa una regla de firma: queda pendiente (ver docs/paridad).
import { z } from 'zod'
import { asc, desc, eq } from 'drizzle-orm'
import * as s from '@/lib/db/schema'
import { definir } from '../definir'
import type { Ejecutor } from '../repositorio'
import { ConflictoEstado, EntradaInvalida, ErrorRevalidacion, NoEncontrado } from '../errores'
import { borradorContrato, cargarCotizacionParaContrato, type BorradorContrato } from '@/lib/data/contrato-borrador'
import {
  actualizarContratoEnTx,
  crearCambioContratoEnTx,
  crearContratoEnTx,
  guardarRetomaEnTx,
  pendientesDeContrato,
} from '@/lib/data/contratos-escritura'
import type { RequisitoPendiente } from '@/lib/data/contrato-validacion'
import { registrarConversionOfflineDeContrato } from '@/lib/data/conversion-offline'
import { sugerirFechaEntrega, textoPlazoSemanas } from '@/lib/data/contrato-fechas'
import { sanitizarUrlsFotos } from '@/lib/r2/sanitize'
import type { DatosContratoEdicion, DatosContratoNuevo, HitoPagoInput } from '@/lib/data/contracts'

// ── Entrada ────────────────────────────────────────────────────────

const fechaIso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'La fecha va en formato AAAA-MM-DD.')
const numeroPesos = /^\d+(\.\d{1,2})?$/

/** Valor en pesos como texto (lo que guarda la base). Acepta número o texto. */
const pesos = z
  .union([z.string(), z.number()])
  .transform((v) => String(v))
  .pipe(z.string().regex(numeroPesos, 'El valor va en pesos, como número positivo.'))

const hitoEntrada = z.strictObject({
  tipo: z.enum(['percentage', 'fixed'], { error: 'El tipo de hito es "percentage" (porcentaje) o "fixed" (monto fijo).' }),
  monto: z.string().regex(numeroPesos, 'El monto del hito va como número positivo: el porcentaje, o los pesos si es monto fijo.'),
  razon: z.string().trim().max(200).default(''),
})

/** Campos que la persona puede indicar. Sin ellos, el contrato usa el borrador del ERP. El código del contrato lo
 *  asigna el sistema y no se acepta desde fuera. */
const camposContrato = {
  valorTotal: pesos.optional(),
  fechaContrato: fechaIso.optional(),
  plazoSemanas: z.number().int().positive().nullable().optional(),
  fechaEntregaMaxima: fechaIso.nullable().optional(),
  garantiaAnios: z.number().int().min(0).max(20).optional(),
  objetoItems: z.string().max(20000).nullable().optional(),
  anexoPropuestaIdentificacion: z.string().max(500).nullable().optional(),
  especificacionesEstructura: z.string().max(20000).nullable().optional(),
  especificacionesHerrajes: z.string().max(20000).nullable().optional(),
  especificacionesMesones: z.string().max(20000).nullable().optional(),
  especificacionesDesmonte: z.string().max(20000).nullable().optional(),
  contratanteDomicilio: z.string().max(300).nullable().optional(),
  aplicaClausulaPenalidad: z.boolean().optional(),
  aplicaPenalidadDefinitiva: z.boolean().optional(),
  incluyeIVA: z.boolean().optional(),
  /** Si viene, el plan de pagos se REEMPLAZA por completo. Si no viene, los hitos no se tocan. */
  hitos: z.array(hitoEntrada).max(20).optional(),
}

const esquemaCrear = z.strictObject({ cotizacionId: z.uuid('El id de la cotización no es válido'), ...camposContrato })
const esquemaActualizar = esquemaCrear
const esquemaCotizacion = z.strictObject({ cotizacionId: z.uuid('El id de la cotización no es válido') })

type CamposEntrada = Omit<z.infer<typeof esquemaCrear>, 'cotizacionId'>

// ── Auxiliares ─────────────────────────────────────────────────────

/** Hitos de un contrato en su orden, en la forma que valida la regla del contrato. */
async function hitosDe(ex: Ejecutor, contratoId: string): Promise<HitoPagoInput[]> {
  const filas = await ex.select().from(s.hitosPago).where(eq(s.hitosPago.contratoId, contratoId)).orderBy(asc(s.hitosPago.orden))
  return filas.map((h) => ({ tipo: h.tipo, monto: h.montoOPorcentaje, razon: h.razon ?? '' }))
}

/** Requisitos del contrato con los datos que se van a guardar (la misma regla que usa el guardado). */
function pendientesDe(
  ex: Ejecutor,
  proyectoId: string,
  datos: {
    valorTotal: string
    plazoSemanas?: number | null
    fechaEntregaMaxima?: string | null
    anexoPropuestaIdentificacion?: string | null
    hitos?: readonly HitoPagoInput[]
  },
): Promise<RequisitoPendiente[]> {
  return pendientesDeContrato(
    ex,
    proyectoId,
    {
      valorTotal: datos.valorTotal,
      plazoSemanas: datos.plazoSemanas,
      fechaEntregaMaxima: datos.fechaEntregaMaxima,
      anexoPropuestaIdentificacion: datos.anexoPropuestaIdentificacion,
    },
    (datos.hitos ?? []).map((h) => ({ tipo: h.tipo, monto: h.monto })),
  )
}

function mensajeRequisitos(pendientes: readonly RequisitoPendiente[]): string {
  return `El contrato no está completo: ${pendientes.map((r) => r.mensaje).join(' ')}`
}

/** Compara dos valores JSON sin importar el orden de sus claves (jsonb reordena las claves al guardar). */
function mismoValor(a: unknown, b: unknown): boolean {
  return JSON.stringify(ordenar(a)) === JSON.stringify(ordenar(b))
}

function ordenar(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(ordenar)
  if (v && typeof v === 'object') {
    const registro = v as Record<string, unknown>
    return Object.fromEntries(Object.keys(registro).sort().map((k) => [k, ordenar(registro[k])]))
  }
  return v
}

/** Fecha de entrega: la que indique la persona. Si cambia el plazo y no indica fecha, se sugiere una nueva. */
function entregaDe(e: CamposEntrada, fecha: string | null, plazo: number | null, actual: string | null): string | null {
  if (e.fechaEntregaMaxima !== undefined) return e.fechaEntregaMaxima
  if (e.plazoSemanas !== undefined) return sugerirFechaEntrega(fecha, plazo)
  return actual
}

/** Datos de un contrato nuevo: lo que propone el ERP, con lo que la persona indicó encima. */
function datosNuevos(base: BorradorContrato, e: CamposEntrada): DatosContratoNuevo {
  const plazoSemanas = e.plazoSemanas !== undefined ? e.plazoSemanas : base.plazoSemanas
  const fechaContrato = e.fechaContrato ?? base.fechaContrato
  return {
    proyectoId: base.proyectoId,
    codigoContrato: base.codigoContrato,
    valorTotal: e.valorTotal ?? base.valorTotal,
    fechaContrato,
    plazoSemanas,
    plazoEjecucionTexto: textoPlazoSemanas(plazoSemanas) ?? '4 a 5',
    fechaEntregaMaxima: entregaDe(e, fechaContrato, plazoSemanas, base.fechaEntregaMaxima),
    holguraDias: 8,
    garantiaAnios: e.garantiaAnios ?? base.garantiaAnios,
    objetoItems: e.objetoItems !== undefined ? e.objetoItems : base.objetoItems,
    anexoPropuestaIdentificacion: e.anexoPropuestaIdentificacion !== undefined ? e.anexoPropuestaIdentificacion : base.anexoPropuestaIdentificacion,
    especificacionesEstructura: e.especificacionesEstructura !== undefined ? e.especificacionesEstructura : base.especificacionesEstructura,
    especificacionesHerrajes: e.especificacionesHerrajes !== undefined ? e.especificacionesHerrajes : base.especificacionesHerrajes,
    especificacionesMesones: e.especificacionesMesones !== undefined ? e.especificacionesMesones : base.especificacionesMesones,
    especificacionesDesmonte: e.especificacionesDesmonte !== undefined ? e.especificacionesDesmonte : base.especificacionesDesmonte,
    contratanteDomicilio: e.contratanteDomicilio !== undefined ? e.contratanteDomicilio : base.contratanteDomicilio,
    aplicaClausulaPenalidad: e.aplicaClausulaPenalidad ?? base.aplicaClausulaPenalidad,
    aplicaPenalidadDefinitiva: e.aplicaPenalidadDefinitiva ?? base.aplicaPenalidadDefinitiva,
    incluyeIVA: e.incluyeIVA ?? base.incluyeIVA,
    hitos: e.hitos ?? base.hitos,
  }
}

/** Datos de edición: los del contrato actual, con los cambios que indicó la persona. Sin hitos, el plan no se toca. */
function datosEdicion(actual: typeof s.contratos.$inferSelect, e: CamposEntrada): DatosContratoEdicion {
  const plazoSemanas = e.plazoSemanas !== undefined ? e.plazoSemanas : actual.plazoSemanas
  const fechaContrato = e.fechaContrato !== undefined ? e.fechaContrato : actual.fechaContrato
  return {
    valorTotal: e.valorTotal ?? actual.valorTotal,
    fechaContrato,
    plazoSemanas,
    plazoEjecucionTexto: textoPlazoSemanas(plazoSemanas) ?? '4 a 5',
    fechaEntregaMaxima: entregaDe(e, fechaContrato, plazoSemanas, actual.fechaEntregaMaxima),
    // Un valor nulo en la base cae al valor por defecto del escritor (8 días, 2 años), igual que al crear.
    holguraDias: actual.holguraDias ?? undefined,
    garantiaAnios: e.garantiaAnios ?? actual.garantiaAnios ?? undefined,
    objetoItems: e.objetoItems !== undefined ? e.objetoItems : actual.objetoItems,
    alcanceSuministros: actual.alcanceSuministros,
    anexoPropuestaIdentificacion: e.anexoPropuestaIdentificacion !== undefined ? e.anexoPropuestaIdentificacion : actual.anexoPropuestaIdentificacion,
    especificacionesEstructura: e.especificacionesEstructura !== undefined ? e.especificacionesEstructura : actual.especificacionesEstructura,
    especificacionesHerrajes: e.especificacionesHerrajes !== undefined ? e.especificacionesHerrajes : actual.especificacionesHerrajes,
    especificacionesMesones: e.especificacionesMesones !== undefined ? e.especificacionesMesones : actual.especificacionesMesones,
    especificacionesDesmonte: e.especificacionesDesmonte !== undefined ? e.especificacionesDesmonte : actual.especificacionesDesmonte,
    contratanteDomicilio: e.contratanteDomicilio !== undefined ? e.contratanteDomicilio : actual.contratanteDomicilio,
    emailAsunto: actual.emailAsunto,
    emailCuerpo: actual.emailCuerpo,
    aplicaClausulaPenalidad: e.aplicaClausulaPenalidad ?? actual.aplicaClausulaPenalidad,
    aplicaPenalidadDefinitiva: e.aplicaPenalidadDefinitiva ?? actual.aplicaPenalidadDefinitiva,
    incluyeIVA: e.incluyeIVA ?? actual.incluyeIVA,
    hitos: e.hitos,
  }
}

/** Lo que cambiaría una firma: plazo, fecha de entrega, cláusula SEXTA, penalidad definitiva e IVA (la UI los bloquea). */
function bloqueadosPorFirma(e: CamposEntrada, actual: typeof s.contratos.$inferSelect): string[] {
  const bloqueados: string[] = []
  if (e.plazoSemanas !== undefined && e.plazoSemanas !== actual.plazoSemanas) bloqueados.push('el plazo de ejecución')
  if (e.fechaEntregaMaxima !== undefined && e.fechaEntregaMaxima !== actual.fechaEntregaMaxima) bloqueados.push('la fecha de entrega')
  if (e.aplicaClausulaPenalidad !== undefined && e.aplicaClausulaPenalidad !== actual.aplicaClausulaPenalidad) bloqueados.push('la cláusula SEXTA')
  if (e.aplicaPenalidadDefinitiva !== undefined && e.aplicaPenalidadDefinitiva !== actual.aplicaPenalidadDefinitiva) bloqueados.push('la penalidad definitiva')
  if (e.incluyeIVA !== undefined && e.incluyeIVA !== actual.incluyeIVA) bloqueados.push('el IVA')
  return bloqueados
}

function exigirNoBloqueadoPorFirma(e: CamposEntrada, actual: typeof s.contratos.$inferSelect): void {
  if (actual.estado !== 'firmado') return
  const bloqueados = bloqueadosPorFirma(e, actual)
  if (bloqueados.length > 0) {
    throw new ConflictoEstado(
      `El contrato está firmado: no se puede cambiar ${bloqueados.join(', ')} sin un otrosí. Regístralo con contrato.cambio_registrar.`,
    )
  }
}

function pesosLegibles(valor: string): string {
  return Number(valor).toLocaleString('es-CO')
}

function resumenCrear(d: DatosContratoNuevo): string {
  const hitos = d.hitos?.length ?? 0
  return (
    `Crear el contrato ${d.codigoContrato} por $${pesosLegibles(d.valorTotal)} COP, ${hitos} hito(s) de pago, ` +
    `plazo ${d.plazoSemanas ?? 'sin plazo'} semana(s), entrega ${d.fechaEntregaMaxima ?? 'sin fecha'}, ` +
    `garantía ${d.garantiaAnios ?? 2} año(s)${d.incluyeIVA ? ', incluye IVA' : ''}.`
  )
}

function resumenActualizar(codigo: string, e: CamposEntrada): string {
  const cambios: string[] = []
  if (e.valorTotal !== undefined) cambios.push(`valor $${pesosLegibles(e.valorTotal)} COP`)
  if (e.plazoSemanas !== undefined) cambios.push(`plazo ${e.plazoSemanas ?? 'vacío'} semana(s)`)
  if (e.fechaEntregaMaxima !== undefined) cambios.push(`fecha de entrega ${e.fechaEntregaMaxima ?? 'vacía'}`)
  if (e.fechaContrato !== undefined) cambios.push(`fecha del contrato ${e.fechaContrato}`)
  if (e.garantiaAnios !== undefined) cambios.push(`garantía ${e.garantiaAnios} año(s)`)
  if (e.objetoItems !== undefined) cambios.push('objeto')
  if (e.anexoPropuestaIdentificacion !== undefined) cambios.push('anexo')
  if (e.contratanteDomicilio !== undefined) cambios.push('domicilio del contratante')
  if (
    e.especificacionesEstructura !== undefined || e.especificacionesHerrajes !== undefined ||
    e.especificacionesMesones !== undefined || e.especificacionesDesmonte !== undefined
  ) cambios.push('especificaciones')
  if (e.aplicaClausulaPenalidad !== undefined) cambios.push(`cláusula SEXTA ${e.aplicaClausulaPenalidad ? 'pactada' : 'no pactada'}`)
  if (e.aplicaPenalidadDefinitiva !== undefined) cambios.push(`penalidad definitiva ${e.aplicaPenalidadDefinitiva ? 'pactada' : 'no pactada'}`)
  if (e.incluyeIVA !== undefined) cambios.push(e.incluyeIVA ? 'incluye IVA' : 'sin IVA')
  if (e.hitos !== undefined) cambios.push(`plan de pagos de ${e.hitos.length} hito(s)`)
  const detalle = cambios.length > 0 ? cambios.join('; ') : 'sin cambios'
  return `Actualizar el contrato ${codigo}: ${detalle}.`
}

interface PayloadCrear {
  cotizacionId: string
  entrada: CamposEntrada
  /** Borrador tal como lo vio la persona al proponer. Al confirmar se recalcula y se compara. */
  base: BorradorContrato
}

interface PayloadActualizar {
  cotizacionId: string
  entrada: CamposEntrada
}

// ── Lecturas ───────────────────────────────────────────────────────

export const contratoConsultar = definir({
  nombre: 'contrato.consultar',
  descripcion:
    'Lee el contrato de una cotización: datos, plan de pagos, si la firma bloquea cambios, los requisitos que faltan ' +
    '(listoParaGuardar) y, si todavía no existe, el borrador que propone el ERP con el valor de la cotización. Úsalo antes de crear o cambiar un contrato.',
  dominio: 'contrato',
  tipo: 'lectura',
  permiso: 'contratos:leer',
  superficies: ['chat', 'mcp'],
  produce: ['cotizaciones'],
  entrada: esquemaCotizacion,
  salida: z.object({ encontrado: z.boolean() }).passthrough(),
  ejecutar: async ({ cotizacionId }, ctx) => {
    const carga = await cargarCotizacionParaContrato(ctx.ex, cotizacionId)
    if (!carga) return { encontrado: false }
    await ctx.producir('cotizaciones', cotizacionId)
    const valorCotizacion = carga.totales.total
    const [contrato] = await ctx.ex.select().from(s.contratos).where(eq(s.contratos.proyectoId, cotizacionId)).limit(1)
    if (!contrato) {
      const borrador = borradorContrato(carga, ctx.ahora())
      const pendientes = await pendientesDe(ctx.ex, cotizacionId, borrador)
      return {
        encontrado: true,
        cotizacionId,
        contrato: null,
        borradorSugerido: borrador,
        valorCotizacion: String(valorCotizacion),
        tarifasErrores: carga.totales.tarifasErrores,
        requisitosPendientes: pendientes,
        listoParaGuardar: pendientes.length === 0,
      }
    }
    const hitos = await hitosDe(ctx.ex, contrato.id)
    const pendientes = await pendientesDe(ctx.ex, cotizacionId, {
      valorTotal: contrato.valorTotal,
      plazoSemanas: contrato.plazoSemanas,
      fechaEntregaMaxima: contrato.fechaEntregaMaxima,
      anexoPropuestaIdentificacion: contrato.anexoPropuestaIdentificacion,
      hitos,
    })
    return {
      encontrado: true,
      cotizacionId,
      contrato,
      hitos,
      firmado: contrato.estado === 'firmado',
      valorCotizacion: String(valorCotizacion),
      tarifasErrores: carga.totales.tarifasErrores,
      requisitosPendientes: pendientes,
      listoParaGuardar: pendientes.length === 0,
    }
  },
})

export const contratoCambiosListar = definir({
  nombre: 'contrato.cambios_listar',
  descripcion:
    'Lista los cambios de contrato de una cotización (adicionales, cambios y reprocesos), del más reciente al más antiguo. ' +
    'Indica si cada cambio dispara un desfase de cronograma.',
  dominio: 'contrato',
  tipo: 'lectura',
  permiso: 'contratos:leer',
  superficies: ['chat', 'mcp'],
  produce: ['cotizaciones'],
  entrada: esquemaCotizacion,
  salida: z.object({ encontrado: z.boolean() }).passthrough(),
  ejecutar: async ({ cotizacionId }, ctx) => {
    const [proyecto] = await ctx.ex.select({ id: s.proyectos.id }).from(s.proyectos).where(eq(s.proyectos.id, cotizacionId)).limit(1)
    if (!proyecto) return { encontrado: false }
    await ctx.producir('cotizaciones', cotizacionId)
    const cambios = await ctx.ex
      .select()
      .from(s.cambiosContrato)
      .where(eq(s.cambiosContrato.proyectoId, cotizacionId))
      .orderBy(desc(s.cambiosContrato.createdAt))
    return { encontrado: true, cotizacionId, cambios }
  },
})

export const contratoRetomaConsultar = definir({
  nombre: 'contrato.retoma_consultar',
  descripcion: 'Lee la retoma de medidas de una cotización: medidas, fotos y si hubo anomalía. Devuelve null si no hay retoma.',
  dominio: 'contrato',
  tipo: 'lectura',
  permiso: 'produccion:leer',
  superficies: ['chat', 'mcp'],
  produce: ['cotizaciones'],
  entrada: esquemaCotizacion,
  salida: z.object({ encontrado: z.boolean() }).passthrough(),
  ejecutar: async ({ cotizacionId }, ctx) => {
    const [proyecto] = await ctx.ex.select({ id: s.proyectos.id }).from(s.proyectos).where(eq(s.proyectos.id, cotizacionId)).limit(1)
    if (!proyecto) return { encontrado: false }
    await ctx.producir('cotizaciones', cotizacionId)
    const [retoma] = await ctx.ex.select().from(s.retomas).where(eq(s.retomas.proyectoId, cotizacionId)).limit(1)
    return { encontrado: true, cotizacionId, retoma: retoma ?? null }
  },
})

// ── Escrituras (propuesta → confirmación) ──────────────────────────

export const contratoCrear = definir({
  nombre: 'contrato.crear',
  descripcion:
    'Crea el contrato de una cotización que no tiene uno. Sin datos, usa el borrador del ERP (valor = total de la cotización, ' +
    'plan de pagos de las condiciones del proyecto o el de 50/25/25, objeto y especificaciones de los ítems). Indica solo lo que ' +
    'quieras cambiar. El código lo asigna el sistema. Requiere confirmación (propuestas.confirmar).',
  dominio: 'contrato',
  tipo: 'escritura',
  permiso: 'contratos:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['cotizaciones'],
  entrada: esquemaCrear,
  salida: z.object({ contratoId: z.string(), codigoContrato: z.string(), valorTotal: z.string(), hitos: z.number() }),
  proponer: async (entrada, ctx) => {
    const { cotizacionId } = entrada
    const carga = await cargarCotizacionParaContrato(ctx.ex, cotizacionId)
    if (!carga) throw new NoEncontrado('No existe esa cotización.')
    const [existente] = await ctx.ex
      .select({ codigo: s.contratos.codigoContrato })
      .from(s.contratos)
      .where(eq(s.contratos.proyectoId, cotizacionId))
      .limit(1)
    if (existente) {
      throw new ConflictoEstado(`La cotización ya tiene contrato (${existente.codigo}). Para cambiarlo usa contrato.actualizar.`)
    }
    const base = borradorContrato(carga, ctx.ahora())
    const datos = datosNuevos(base, entrada)
    const pendientes = await pendientesDe(ctx.ex, cotizacionId, datos)
    if (pendientes.length > 0) throw new EntradaInvalida(mensajeRequisitos(pendientes))
    const payload: PayloadCrear = { cotizacionId, entrada, base }
    return { resumen: resumenCrear(datos), payload }
  },
  aplicar: async (payload, tx, ctx) => {
    const p = payload as PayloadCrear
    const carga = await cargarCotizacionParaContrato(tx, p.cotizacionId)
    if (!carga) throw new NoEncontrado('La cotización ya no existe.')
    // La fecha de firma se fija con la propuesta; el resto se recalcula y se compara con lo que vio la persona.
    const base = borradorContrato(carga, ctx.ahora(), p.base.fechaContrato)
    if (!mismoValor(base, p.base)) {
      const nuevo: PayloadCrear = { cotizacionId: p.cotizacionId, entrada: p.entrada, base }
      throw new ErrorRevalidacion(
        'La cotización cambió después de la propuesta del contrato. Revisa el resumen nuevo y confirma otra vez.',
        nuevo,
        resumenCrear(datosNuevos(base, p.entrada)),
      )
    }
    const creado = await crearContratoEnTx(tx, datosNuevos(base, p.entrada))
    await registrarConversionOfflineDeContrato(creado, undefined, tx)
    const hitos = await hitosDe(tx, creado.id)
    return { contratoId: creado.id, codigoContrato: creado.codigoContrato, valorTotal: creado.valorTotal, hitos: hitos.length }
  },
})

export const contratoActualizar = definir({
  nombre: 'contrato.actualizar',
  descripcion:
    'Cambia el contrato existente de una cotización. Indica solo lo que cambia; lo que no indiques se conserva. ' +
    'Si indicas hitos, el plan de pagos se reemplaza por completo y debe sumar 100 % (o cuadrar con el total si son montos fijos). ' +
    'Con contrato firmado no se cambian plazo, fecha de entrega, cláusula SEXTA, penalidad definitiva ni IVA: eso va con contrato.cambio_registrar. ' +
    'Requiere confirmación (propuestas.confirmar).',
  dominio: 'contrato',
  tipo: 'escritura',
  permiso: 'contratos:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['cotizaciones'],
  entrada: esquemaActualizar,
  salida: z.object({ contratoId: z.string(), codigoContrato: z.string(), valorTotal: z.string(), hitos: z.number() }),
  proponer: async (entrada, ctx) => {
    const { cotizacionId, ...campos } = entrada
    const [actual] = await ctx.ex.select().from(s.contratos).where(eq(s.contratos.proyectoId, cotizacionId)).limit(1)
    if (!actual) throw new NoEncontrado('La cotización no tiene contrato. Créalo con contrato.crear.')
    const e = campos as CamposEntrada
    exigirNoBloqueadoPorFirma(e, actual)
    const edicion = datosEdicion(actual, e)
    const hitos = edicion.hitos ?? (await hitosDe(ctx.ex, actual.id))
    const pendientes = await pendientesDe(ctx.ex, cotizacionId, {
      valorTotal: edicion.valorTotal,
      plazoSemanas: edicion.plazoSemanas ?? null,
      fechaEntregaMaxima: edicion.fechaEntregaMaxima ?? null,
      anexoPropuestaIdentificacion: edicion.anexoPropuestaIdentificacion ?? null,
      hitos,
    })
    if (pendientes.length > 0) throw new EntradaInvalida(mensajeRequisitos(pendientes))
    const payload: PayloadActualizar = { cotizacionId, entrada: e }
    return { resumen: resumenActualizar(actual.codigoContrato, e), payload }
  },
  aplicar: async (payload, tx) => {
    const p = payload as PayloadActualizar
    const [actual] = await tx.select().from(s.contratos).where(eq(s.contratos.proyectoId, p.cotizacionId)).limit(1)
    if (!actual) throw new NoEncontrado('El contrato ya no existe.')
    exigirNoBloqueadoPorFirma(p.entrada, actual)
    const fila = await actualizarContratoEnTx(tx, actual.id, datosEdicion(actual, p.entrada))
    if (!fila) throw new NoEncontrado('El contrato ya no existe.')
    await registrarConversionOfflineDeContrato(fila, undefined, tx)
    const hitos = await hitosDe(tx, fila.id)
    return { contratoId: fila.id, codigoContrato: fila.codigoContrato, valorTotal: fila.valorTotal, hitos: hitos.length }
  },
})

export const contratoCambioRegistrar = definir({
  nombre: 'contrato.cambio_registrar',
  descripcion:
    'Registra un cambio de contrato de una cotización: adicional, cambio o reproceso. Es la vía para lo que cambia después de la firma. ' +
    'Indica si dispara un desfase de cronograma. Requiere confirmación (propuestas.confirmar).',
  dominio: 'contrato',
  tipo: 'escritura',
  permiso: 'contratos:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['cotizaciones'],
  entrada: z.strictObject({
    cotizacionId: z.uuid('El id de la cotización no es válido'),
    tipoCambio: z.enum(['adicional', 'cambio', 'reproceso'], { error: 'El tipo de cambio es "adicional", "cambio" o "reproceso".' }),
    descripcion: z.string().trim().min(3, 'Describe el cambio (mínimo 3 caracteres).').max(1000),
    disparaDesfase: z.boolean().default(false),
  }),
  salida: z.object({ cambioId: z.string(), tipoCambio: z.string() }),
  proponer: async (entrada, ctx) => {
    const [proyecto] = await ctx.ex
      .select({ codigo: s.proyectos.codigo })
      .from(s.proyectos)
      .where(eq(s.proyectos.id, entrada.cotizacionId))
      .limit(1)
    if (!proyecto) throw new NoEncontrado('No existe esa cotización.')
    const desfase = entrada.disparaDesfase ? ' Dispara desfase de cronograma.' : ''
    return {
      resumen: `Registrar un cambio de contrato (${entrada.tipoCambio}) en ${proyecto.codigo}: "${entrada.descripcion}".${desfase}`,
      payload: entrada,
    }
  },
  aplicar: async (payload, tx) => {
    const e = payload as { cotizacionId: string; tipoCambio: 'adicional' | 'cambio' | 'reproceso'; descripcion: string; disparaDesfase: boolean }
    const nuevo = await crearCambioContratoEnTx(tx, {
      proyectoId: e.cotizacionId,
      tipoCambio: e.tipoCambio,
      descripcion: e.descripcion,
      disparaDesfase: e.disparaDesfase,
    })
    return { cambioId: nuevo.id, tipoCambio: nuevo.tipoCambio }
  },
})

export const contratoRetomaGuardar = definir({
  nombre: 'contrato.retoma_guardar',
  descripcion:
    'Guarda la retoma de medidas de una cotización (una por cotización: crea o actualiza). Las fotos deben ser URL http(s); las otras se descartan. ' +
    'Si marca anomalía, abre un cambio de contrato (solo una vez). Requiere confirmación (propuestas.confirmar).',
  dominio: 'contrato',
  tipo: 'escritura',
  permiso: 'produccion:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['cotizaciones'],
  entrada: z.strictObject({
    cotizacionId: z.uuid('El id de la cotización no es válido'),
    medidas: z.record(z.string(), z.unknown()).optional(),
    fotos: z.array(z.string().max(2000)).max(50).optional(),
    anomaliaDetectada: z.boolean().optional(),
  }),
  salida: z.object({ retomaId: z.string(), anomaliaDetectada: z.boolean() }),
  proponer: async (entrada, ctx) => {
    const [proyecto] = await ctx.ex
      .select({ codigo: s.proyectos.codigo })
      .from(s.proyectos)
      .where(eq(s.proyectos.id, entrada.cotizacionId))
      .limit(1)
    if (!proyecto) throw new NoEncontrado('No existe esa cotización.')
    const fotosValidas = sanitizarUrlsFotos(entrada.fotos) ?? []
    const descartadas = (entrada.fotos?.length ?? 0) - fotosValidas.length
    const partes = [`Guardar la retoma de ${proyecto.codigo}: ${fotosValidas.length} foto(s)`]
    if (descartadas > 0) partes.push(`${descartadas} descartada(s) (no son URL http(s) válidas o están repetidas)`)
    if (entrada.anomaliaDetectada) partes.push('la anomalía abre un cambio de contrato')
    return { resumen: `${partes.join('; ')}.`, payload: entrada }
  },
  aplicar: async (payload, tx) => {
    const e = payload as { cotizacionId: string; medidas?: Record<string, unknown>; fotos?: string[]; anomaliaDetectada?: boolean }
    const retoma = await guardarRetomaEnTx(tx, e.cotizacionId, {
      medidas: e.medidas,
      fotos: e.fotos,
      anomaliaDetectada: e.anomaliaDetectada,
    })
    return { retomaId: retoma.id, anomaliaDetectada: retoma.anomaliaDetectada }
  },
})

// ── Registro de la entidad ─────────────────────────────────────────

/** Operaciones de contrato. El orquestador las une a OPERACIONES en lib/ops/registro.ts. */
export const OPERACIONES_CONTRATO = [
  contratoConsultar,
  contratoCambiosListar,
  contratoRetomaConsultar,
  contratoCrear,
  contratoActualizar,
  contratoCambioRegistrar,
  contratoRetomaGuardar,
] as const

/** Entrada del dominio en DESCRIPCION_DOMINIOS (lib/ops/dominios.ts). */
export const DOMINIO_CONTRATO = {
  nombre: 'Contrato',
  descripcion:
    'Contrato del proyecto: leer, crear y cambiar el contrato con las reglas del ERP (requisitos, plan de pagos, borrador desde la cotización), registrar cambios y guardar la retoma de medidas. La firma no está disponible por MCP.',
} as const
