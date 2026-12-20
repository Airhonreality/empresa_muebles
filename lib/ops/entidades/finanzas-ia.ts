// lib/ops/entidades/finanzas-ia.ts
// Operaciones de finanzas que faltaban para que la IA opere las finanzas como un humano (orden del Supervisor,
// 2026-12-19). Cada escritura replica la regla de su acción del ERP (lib/data/actions/f6.ts y f7-tienda.ts) y usa
// la misma función de cálculo: caja con lib/modules/finanzas/caja.ts, movimientos con lib/ops/movimientos-manuales.ts.
// Las diferencias con la pantalla del ERP, y por qué, están en docs/paridad/finanzas.md.
//
// Flujo de toda escritura: proponer valida y calcula el resumen (sin escribir); aplicar escribe dentro de la
// transacción de la confirmación y vuelve a validar el estado (la propuesta pudo quedar vieja).
import { z } from 'zod'
import { and, desc, eq, gte, lte, or, sql } from 'drizzle-orm'
import * as s from '@/lib/db/schema'
import { calcularCajaDisponible } from '@/lib/modules/finanzas/caja'
import { cuentaFinancieraCrearSchema } from '@/lib/validacion/finanzas'
import { definir } from '../definir'
import type { Ejecutor } from '../repositorio'
import { ConflictoEstado, EntradaInvalida, NoEncontrado } from '../errores'
import { esquemaLimite, limiteDe } from '../limites'
import { sumarMontos } from '../dinero'
import { formatoPesos } from './cotizacion-logica'
import { fechaBogota } from './finanzas-lote'

// ── Piezas comunes de entrada ──────────────────────────────────────────

const uuid = (campo: string) => z.uuid(`${campo} debe ser un identificador válido`)
const fecha = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'fecha AAAA-MM-DD')
  .refine((f) => new Date(`${f}T00:00:00Z`).toISOString().slice(0, 10) === f, 'fecha inexistente')
/** Pesos enteros como texto (lo que guarda la base y lo que usa el formulario de movimientos). */
const pesos = z
  .string()
  .regex(/^\d{1,12}(\.0{1,2})?$/, 'monto en pesos enteros, como texto y sin decimales (ej. "150000")')
  .refine((v) => Number(v) > 0, 'el monto debe ser mayor que cero')
const texto = (max: number) => z.string().trim().min(1, 'no puede estar vacío').max(max)

function numero(valor: string | null | undefined): number {
  const n = Number(valor)
  return Number.isFinite(n) ? n : 0
}

/** Saldo que falta por pagar o cobrar de una obligación. */
function saldoPendiente(o: { montoTotal: string; montoPagado: string }): number {
  return Math.max(0, numero(o.montoTotal) - numero(o.montoPagado))
}

/** Un movimiento ligado a una obligación o a una orden de compra no se edita ni se anula por esta vía. */
function ligadoAObligacion(m: { obligacionId: string | null; ordenCompraId: string | null }): boolean {
  return Boolean(m.obligacionId || m.ordenCompraId)
}

function signo(valor: number): string {
  return `${valor >= 0 ? '+' : '−'}${formatoPesos(Math.abs(valor))}`
}

// ── Carga con error claro (la procedencia ya garantizó que el id vino de una búsqueda) ──

async function cargarCuenta(ex: Ejecutor, id: string) {
  const [f] = await ex.select().from(s.cuentasFinancieras).where(eq(s.cuentasFinancieras.id, id))
  if (!f) throw new NoEncontrado('La cuenta indicada no existe.')
  return f
}

async function cargarMovimiento(ex: Ejecutor, id: string) {
  const [f] = await ex.select().from(s.movimientosFinancieros).where(eq(s.movimientosFinancieros.id, id))
  if (!f) throw new NoEncontrado('El movimiento indicado no existe.')
  return f
}

async function cargarObligacion(ex: Ejecutor, id: string) {
  const [f] = await ex.select().from(s.obligacionesPendientes).where(eq(s.obligacionesPendientes.id, id))
  if (!f) throw new NoEncontrado('La obligación indicada no existe.')
  return f
}

async function cargarOrdenCompra(ex: Ejecutor, id: string) {
  const [f] = await ex.select().from(s.ordenesCompra).where(eq(s.ordenesCompra.id, id))
  if (!f) throw new NoEncontrado('La orden de compra indicada no existe.')
  return f
}

async function cargarCuentaCobro(ex: Ejecutor, id: string) {
  const [f] = await ex.select().from(s.cuentasCobroProveedor).where(eq(s.cuentasCobroProveedor.id, id))
  if (!f) throw new NoEncontrado('La cuenta de cobro indicada no existe.')
  return f
}

/** Caja disponible con los mismos datos que usa el ERP (todas las cuentas menos todas las obligaciones vigentes). */
async function cajaDisponible(ex: Ejecutor): Promise<number> {
  const cuentas = await ex.select().from(s.cuentasFinancieras)
  const obligaciones = await ex.select().from(s.obligacionesPendientes)
  return calcularCajaDisponible(cuentas, obligaciones)
}

// ── Formas de salida ───────────────────────────────────────────────────

function movimientoSalida(m: typeof s.movimientosFinancieros.$inferSelect): z.infer<typeof movimientoSalidaSchema> {
  return {
    id: m.id,
    fecha: m.fecha,
    descripcion: m.descripcion,
    tipo: m.tipo === 'credito' ? 'entrada' : 'salida',
    monto: m.monto,
    estado: m.estado,
    cuentaId: m.cuentaDestinoId ?? m.cuentaOrigenId,
    proyectoId: m.proyectoId,
    proveedorId: m.proveedorId,
    obligacionId: m.obligacionId,
    ordenCompraId: m.ordenCompraId,
    contratoId: m.contratoId,
    medioPago: m.medioPago,
    comprobanteUrl: m.comprobanteUrl,
  }
}

const movimientoSalidaSchema = z.object({
  id: z.string(),
  fecha: z.string(),
  descripcion: z.string().nullable(),
  tipo: z.enum(['entrada', 'salida']),
  monto: z.string(),
  estado: z.string(),
  cuentaId: z.string().nullable(),
  proyectoId: z.string().nullable(),
  proveedorId: z.string().nullable(),
  obligacionId: z.string().nullable(),
  ordenCompraId: z.string().nullable(),
  contratoId: z.string().nullable(),
  medioPago: z.string().nullable(),
  comprobanteUrl: z.string().nullable(),
})

function obligacionSalida(o: typeof s.obligacionesPendientes.$inferSelect) {
  return {
    id: o.id,
    descripcion: o.descripcion,
    origen: o.origen,
    montoTotal: o.montoTotal,
    montoPagado: o.montoPagado,
    saldoPendiente: saldoPendiente(o),
    fechaVencimiento: o.fechaVencimiento,
    estado: o.estado,
    clienteId: o.clienteId,
    proveedorId: o.proveedorId,
    proyectoId: o.proyectoId,
    contratoId: o.contratoId,
    personaId: o.personaId,
    hitoId: o.hitoId,
    ordenCompraId: o.ordenCompraId,
  }
}

const obligacionSalidaSchema = z.object({
  id: z.string(),
  descripcion: z.string(),
  origen: z.string(),
  montoTotal: z.string(),
  montoPagado: z.string(),
  saldoPendiente: z.number(),
  fechaVencimiento: z.string(),
  estado: z.string(),
  clienteId: z.string().nullable(),
  proveedorId: z.string().nullable(),
  proyectoId: z.string().nullable(),
  contratoId: z.string().nullable(),
  personaId: z.string().nullable(),
  hitoId: z.string().nullable(),
  ordenCompraId: z.string().nullable(),
})

/** Cuenta de cobro sin la firma digital: no hace falta para operar y no debe salir por el MCP. */
function cuentaCobroSalida(c: typeof s.cuentasCobroProveedor.$inferSelect) {
  return {
    id: c.id,
    proveedorId: c.proveedorId,
    concepto: c.concepto,
    valor: c.valor,
    estado: c.estado,
    fechaEmision: c.fechaEmision,
    fechaVencimiento: c.fechaVencimiento,
    ordenCompraId: c.ordenCompraId,
    obligacionId: c.obligacionId,
    urlDocumento: c.urlDocumento,
  }
}

const cuentaCobroSalidaSchema = z.object({
  id: z.string(),
  proveedorId: z.string(),
  concepto: z.string(),
  valor: z.string(),
  estado: z.string(),
  fechaEmision: z.string(),
  fechaVencimiento: z.string().nullable(),
  ordenCompraId: z.string().nullable(),
  obligacionId: z.string().nullable(),
  urlDocumento: z.string().nullable(),
})

// ── Lecturas ───────────────────────────────────────────────────────────

export const finanzasResumen = definir({
  nombre: 'finanzas.resumen',
  descripcion:
    'Resumen financiero: saldo de todas las cuentas, obligaciones pendientes (monto por pagar o cobrar), caja disponible (saldo menos lo pendiente), resumen del mes (entradas, salidas y resultado) y los últimos pagos bloqueados por caja insuficiente.',
  dominio: 'finanzas',
  tipo: 'lectura',
  permiso: 'finanzas:leer',
  superficies: ['chat', 'mcp'],
  produce: ['cuentas'],
  entrada: z.object({}),
  salida: z.object({
    saldoCuentas: z.number(),
    obligacionesPendientes: z.object({ cantidad: z.number(), montoPendiente: z.number() }),
    cajaDisponible: z.number(),
    resumenMes: z.object({
      mes: z.string(),
      entradas: z.number(),
      salidas: z.number(),
      resultado: z.number(),
    }),
    bloqueosCaja: z.array(
      z.object({
        id: z.string(),
        fecha: z.string(),
        ordenCompraId: z.string(),
        montoSolicitado: z.string(),
        saldoDisponible: z.string(),
      }),
    ),
  }),
  ejecutar: async (_entrada, ctx) => {
    const cuentas = await ctx.ex.select().from(s.cuentasFinancieras)
    const obligaciones = await ctx.ex.select().from(s.obligacionesPendientes)
    const bloqueos = await ctx.ex
      .select()
      .from(s.registrosGateCaja)
      .where(eq(s.registrosGateCaja.bloqueado, true))
      .orderBy(desc(s.registrosGateCaja.fecha))
      .limit(20)
    for (const c of cuentas) await ctx.producir('cuentas', c.id)
    // Mismo cálculo que "Resumen del mes" de la pantalla de finanzas: movimientos no anulados del mes en curso
    // (calendario de Bogotá); entradas = créditos, salidas = débitos.
    const mes = fechaBogota(ctx.ahora()).slice(0, 7)
    const delMes = await ctx.ex
      .select({ tipo: s.movimientosFinancieros.tipo, monto: s.movimientosFinancieros.monto })
      .from(s.movimientosFinancieros)
      .where(sql`${s.movimientosFinancieros.estado} <> 'anulado' AND ${s.movimientosFinancieros.fecha} LIKE ${`${mes}%`}`)
    const entradasMes = sumarMontos(delMes.filter((m) => m.tipo === 'credito').map((m) => m.monto))
    const salidasMes = sumarMontos(delMes.filter((m) => m.tipo === 'debito').map((m) => m.monto))
    const vigentes = obligaciones.filter((o) => o.estado !== 'anulada')
    return {
      saldoCuentas: sumarMontos(cuentas.map((c) => c.saldoActual)),
      obligacionesPendientes: {
        cantidad: vigentes.filter((o) => saldoPendiente(o) > 0).length,
        montoPendiente: sumarMontos(vigentes.map((o) => saldoPendiente(o))),
      },
      cajaDisponible: calcularCajaDisponible(cuentas, obligaciones),
      resumenMes: {
        mes,
        entradas: entradasMes,
        salidas: salidasMes,
        resultado: sumarMontos([entradasMes, -salidasMes]),
      },
      bloqueosCaja: bloqueos.map((b) => ({
        id: b.id,
        fecha: b.fecha,
        ordenCompraId: b.ordenCompraId,
        montoSolicitado: b.montoSolicitado,
        saldoDisponible: b.saldoDisponible,
      })),
    }
  },
})

export const finanzasMovimientos = definir({
  nombre: 'finanzas.movimientos',
  descripcion:
    'Lista movimientos financieros (entradas y salidas) con filtros opcionales por cuenta, proyecto, proveedor, obligación, estado y rango de fechas. Devuelve id, fecha, monto y de dónde viene cada uno.',
  dominio: 'finanzas',
  tipo: 'lectura',
  permiso: 'finanzas:leer',
  superficies: ['chat', 'mcp'],
  produce: ['movimientos', 'cuentas'],
  entrada: z.object({
    cuentaId: uuid('cuentaId').optional(),
    proyectoId: uuid('proyectoId').optional(),
    proveedorId: uuid('proveedorId').optional(),
    obligacionId: uuid('obligacionId').optional(),
    estado: z.enum(['asentado', 'anulado']).optional(),
    desde: fecha.optional(),
    hasta: fecha.optional(),
    limite: esquemaLimite.optional(),
  }),
  salida: z.object({ movimientos: z.array(movimientoSalidaSchema), total: z.number() }),
  ejecutar: async (e, ctx) => {
    const filtros = []
    if (e.cuentaId) {
      filtros.push(or(eq(s.movimientosFinancieros.cuentaOrigenId, e.cuentaId), eq(s.movimientosFinancieros.cuentaDestinoId, e.cuentaId)))
    }
    if (e.proyectoId) filtros.push(eq(s.movimientosFinancieros.proyectoId, e.proyectoId))
    if (e.proveedorId) filtros.push(eq(s.movimientosFinancieros.proveedorId, e.proveedorId))
    if (e.obligacionId) filtros.push(eq(s.movimientosFinancieros.obligacionId, e.obligacionId))
    if (e.estado) filtros.push(eq(s.movimientosFinancieros.estado, e.estado))
    if (e.desde) filtros.push(gte(s.movimientosFinancieros.fecha, e.desde))
    if (e.hasta) filtros.push(lte(s.movimientosFinancieros.fecha, e.hasta))
    const filas = await ctx.ex
      .select()
      .from(s.movimientosFinancieros)
      .where(filtros.length ? and(...filtros) : undefined)
      .orderBy(desc(s.movimientosFinancieros.fecha), desc(s.movimientosFinancieros.createdAt))
      .limit(limiteDe(e.limite))
    for (const f of filas) {
      await ctx.producir('movimientos', f.id)
      const cuentaId = f.cuentaDestinoId ?? f.cuentaOrigenId
      if (cuentaId) await ctx.producir('cuentas', cuentaId)
    }
    return { movimientos: filas.map(movimientoSalida), total: filas.length }
  },
})

export const finanzasObligaciones = definir({
  nombre: 'finanzas.obligaciones',
  descripcion:
    'Lista obligaciones de pago (a proveedores, órdenes de compra, nómina, etc.) y cobros a cliente (origen contrato_hito), con monto total, pagado y saldo pendiente. Usa el id como obligacionId.',
  dominio: 'finanzas',
  tipo: 'lectura',
  permiso: 'finanzas:leer',
  superficies: ['chat', 'mcp'],
  produce: ['obligaciones', 'proveedores'],
  entrada: z.object({
    estado: z.string().trim().min(1).max(30).optional(),
    origen: z.enum(s.origenObligacion.enumValues).optional(),
    proveedorId: uuid('proveedorId').optional(),
    proyectoId: uuid('proyectoId').optional(),
    contratoId: uuid('contratoId').optional(),
    ordenCompraId: uuid('ordenCompraId').optional(),
    soloPendientes: z.boolean().optional(),
    limite: esquemaLimite.optional(),
  }),
  salida: z.object({ obligaciones: z.array(obligacionSalidaSchema), total: z.number() }),
  ejecutar: async (e, ctx) => {
    const filtros = []
    if (e.estado) filtros.push(eq(s.obligacionesPendientes.estado, e.estado))
    if (e.origen) filtros.push(eq(s.obligacionesPendientes.origen, e.origen))
    if (e.proveedorId) filtros.push(eq(s.obligacionesPendientes.proveedorId, e.proveedorId))
    if (e.proyectoId) filtros.push(eq(s.obligacionesPendientes.proyectoId, e.proyectoId))
    if (e.contratoId) filtros.push(eq(s.obligacionesPendientes.contratoId, e.contratoId))
    if (e.ordenCompraId) filtros.push(eq(s.obligacionesPendientes.ordenCompraId, e.ordenCompraId))
    const filas = (
      await ctx.ex
        .select()
        .from(s.obligacionesPendientes)
        .where(filtros.length ? and(...filtros) : undefined)
        .orderBy(s.obligacionesPendientes.fechaVencimiento)
    ).filter((o) => !e.soloPendientes || saldoPendiente(o) > 0)
    const limite = limiteDe(e.limite)
    const mostradas = filas.slice(0, limite)
    for (const o of mostradas) {
      await ctx.producir('obligaciones', o.id)
      if (o.proveedorId) await ctx.producir('proveedores', o.proveedorId)
    }
    return { obligaciones: mostradas.map(obligacionSalida), total: filas.length }
  },
})

export const finanzasCuentasCobro = definir({
  nombre: 'finanzas.cuentas_cobro',
  descripcion:
    'Lista las cuentas de cobro de proveedores (emitidas, vinculadas a una orden de compra, pagadas o anuladas). Sin la firma digital. Usa el id como cuentaCobroId.',
  dominio: 'finanzas',
  tipo: 'lectura',
  permiso: 'finanzas:leer',
  superficies: ['chat', 'mcp'],
  produce: ['cuentas_cobro', 'proveedores'],
  entrada: z.object({
    proveedorId: uuid('proveedorId').optional(),
    ordenCompraId: uuid('ordenCompraId').optional(),
    estado: z.enum(s.estadoCuentaCobro.enumValues).optional(),
    limite: esquemaLimite.optional(),
  }),
  salida: z.object({ cuentas: z.array(cuentaCobroSalidaSchema), total: z.number() }),
  ejecutar: async (e, ctx) => {
    const filtros = []
    if (e.proveedorId) filtros.push(eq(s.cuentasCobroProveedor.proveedorId, e.proveedorId))
    if (e.ordenCompraId) filtros.push(eq(s.cuentasCobroProveedor.ordenCompraId, e.ordenCompraId))
    if (e.estado) filtros.push(eq(s.cuentasCobroProveedor.estado, e.estado))
    const filas = await ctx.ex
      .select()
      .from(s.cuentasCobroProveedor)
      .where(filtros.length ? and(...filtros) : undefined)
      .orderBy(desc(s.cuentasCobroProveedor.fechaEmision))
      .limit(limiteDe(e.limite))
    for (const c of filas) {
      await ctx.producir('cuentas_cobro', c.id)
      await ctx.producir('proveedores', c.proveedorId)
    }
    return { cuentas: filas.map(cuentaCobroSalida), total: filas.length }
  },
})

export const finanzasBancos = definir({
  nombre: 'finanzas.bancos',
  descripcion: 'Lista los bancos del catálogo con su nombre, código y si están activos.',
  dominio: 'finanzas',
  tipo: 'lectura',
  permiso: 'finanzas:leer',
  superficies: ['chat', 'mcp'],
  entrada: z.object({ soloActivos: z.boolean().optional() }),
  salida: z.object({
    bancos: z.array(z.object({ id: z.string(), nombre: z.string(), codigo: z.string().nullable(), activo: z.boolean() })),
    total: z.number(),
  }),
  ejecutar: async (e, ctx) => {
    const filas = await ctx.ex
      .select()
      .from(s.bancos)
      .where(e.soloActivos ? eq(s.bancos.activo, true) : undefined)
      .orderBy(s.bancos.nombre)
    return {
      bancos: filas.map((b) => ({ id: b.id, nombre: b.nombre, codigo: b.codigo, activo: b.activo })),
      total: filas.length,
    }
  },
})

// ── Escrituras: cuentas, movimientos y caja ────────────────────────────

const entradaCuentaCrear = z.object({
  nombre: cuentaFinancieraCrearSchema.shape.nombre,
  tipo: cuentaFinancieraCrearSchema.shape.tipo,
  saldoInicial: cuentaFinancieraCrearSchema.shape.saldoInicial,
})

export const finanzasCuentaCrear = definir({
  nombre: 'finanzas.cuenta_crear',
  descripcion:
    'Crea una cuenta financiera (caja, caja menor, banco, billetera digital u otro) con su saldo inicial en pesos. Requiere confirmación del empleado.',
  dominio: 'finanzas',
  tipo: 'escritura',
  permiso: 'finanzas:escribir',
  superficies: ['chat', 'mcp'],
  entrada: entradaCuentaCrear,
  salida: z.object({ cuentaId: z.string() }),
  proponer: async (e) => ({
    resumen: `Crear la cuenta "${e.nombre}" (${e.tipo}) con saldo inicial ${formatoPesos(Number(e.saldoInicial ?? '0'))}.`,
    payload: { entrada: e },
  }),
  aplicar: async (payload, tx) => {
    const { entrada } = payload as { entrada: z.output<typeof entradaCuentaCrear> }
    const saldo = entrada.saldoInicial ?? '0'
    const [nueva] = await tx
      .insert(s.cuentasFinancieras)
      .values({ nombre: entrada.nombre, tipo: entrada.tipo, saldoInicial: saldo, saldoActual: saldo })
      .returning({ id: s.cuentasFinancieras.id })
    return { cuentaId: nueva.id }
  },
})

const esquemaEdicionMovimiento = z.object({
  movimientoId: uuid('movimientoId'),
  fecha,
  descripcion: texto(500),
  monto: pesos,
  proyectoId: uuid('proyectoId').nullable().optional(),
  proveedorId: uuid('proveedorId').nullable().optional(),
  comprobanteUrl: z.string().trim().min(1).max(500).nullable().optional(),
})

export const finanzasMovimientoEditar = definir({
  nombre: 'finanzas.movimiento_editar',
  descripcion:
    'Corrige fecha, descripción, monto, proyecto, proveedor o comprobante de un movimiento ya registrado. No cambia su tipo ni su cuenta; si cambia el monto, ajusta el saldo de la cuenta. No aplica a movimientos ligados a una obligación u orden de compra. Requiere confirmación.',
  dominio: 'finanzas',
  tipo: 'escritura',
  permiso: 'finanzas:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['movimientos'],
  entrada: esquemaEdicionMovimiento,
  salida: z.object({ movimientoId: z.string(), monto: z.string() }),
  proponer: async (e, ctx) => {
    const m = await cargarMovimiento(ctx.ex, e.movimientoId)
    if (m.estado === 'anulado') throw new ConflictoEstado('No se puede editar un movimiento anulado.')
    if (ligadoAObligacion(m)) {
      throw new ConflictoEstado(
        'Este movimiento paga o cobra una obligación u orden de compra: no se edita por aquí, para no desincronizar el saldo pendiente.',
      )
    }
    if (m.tipo === 'credito' && e.proveedorId) throw new EntradaInvalida('Solo se puede asociar un proveedor a una salida.')
    const delta = (Number(e.monto) - numero(m.monto)) * (m.tipo === 'credito' ? 1 : -1)
    return {
      resumen: `Editar el movimiento "${m.descripcion ?? ''}" del ${m.fecha}: ${formatoPesos(numero(m.monto))} → ${formatoPesos(Number(e.monto))}. Ajuste de saldo en la cuenta: ${signo(delta)}.`,
      payload: { entrada: e },
    }
  },
  aplicar: async (payload, tx) => {
    const { entrada: e } = payload as { entrada: z.output<typeof esquemaEdicionMovimiento> }
    const m = await cargarMovimiento(tx, e.movimientoId)
    if (m.estado === 'anulado') throw new ConflictoEstado('No se puede editar un movimiento anulado.')
    if (ligadoAObligacion(m)) throw new ConflictoEstado('Este movimiento está ligado a una obligación u orden de compra.')
    const [actualizado] = await tx
      .update(s.movimientosFinancieros)
      .set({
        fecha: e.fecha,
        descripcion: e.descripcion,
        monto: e.monto,
        proyectoId: e.proyectoId ?? null,
        proveedorId: e.proveedorId ?? null,
        comprobanteUrl: e.comprobanteUrl ?? null,
      })
      .where(eq(s.movimientosFinancieros.id, m.id))
      .returning()
    const cuentaId = m.cuentaOrigenId ?? m.cuentaDestinoId
    const delta = (Number(e.monto) - numero(m.monto)) * (m.tipo === 'credito' ? 1 : -1)
    if (cuentaId && delta !== 0) {
      await tx
        .update(s.cuentasFinancieras)
        .set({ saldoActual: sql`${s.cuentasFinancieras.saldoActual} + ${delta}::numeric` })
        .where(eq(s.cuentasFinancieras.id, cuentaId))
    }
    return { movimientoId: actualizado.id, monto: actualizado.monto }
  },
})

export const finanzasMovimientoAnular = definir({
  nombre: 'finanzas.movimiento_anular',
  descripcion:
    'Anula un movimiento registrado (borrado lógico): revierte su efecto en el saldo de la cuenta y queda marcado como anulado. No aplica a movimientos ligados a una obligación u orden de compra. Requiere confirmación.',
  dominio: 'finanzas',
  tipo: 'escritura',
  permiso: 'finanzas:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['movimientos'],
  entrada: z.object({ movimientoId: uuid('movimientoId') }),
  salida: z.object({ movimientoId: z.string(), estado: z.literal('anulado') }),
  proponer: async (e, ctx) => {
    const m = await cargarMovimiento(ctx.ex, e.movimientoId)
    if (m.estado === 'anulado') throw new ConflictoEstado('El movimiento ya está anulado.')
    if (ligadoAObligacion(m)) {
      throw new ConflictoEstado('Este movimiento está ligado a una obligación u orden de compra: no se anula por aquí.')
    }
    return {
      resumen: `Anular el movimiento "${m.descripcion ?? ''}" del ${m.fecha} (${formatoPesos(numero(m.monto))}, ${m.tipo === 'credito' ? 'entrada' : 'salida'}). Se revierte su efecto en el saldo de la cuenta.`,
      payload: { entrada: e },
    }
  },
  aplicar: async (payload, tx) => {
    const { entrada: e } = payload as { entrada: { movimientoId: string } }
    const m = await cargarMovimiento(tx, e.movimientoId)
    if (m.estado === 'anulado') throw new ConflictoEstado('El movimiento ya está anulado.')
    if (ligadoAObligacion(m)) throw new ConflictoEstado('Este movimiento está ligado a una obligación u orden de compra.')
    const cuentaId = m.cuentaOrigenId ?? m.cuentaDestinoId
    if (cuentaId) {
      const reverso = numero(m.monto) * (m.tipo === 'credito' ? -1 : 1)
      await tx
        .update(s.cuentasFinancieras)
        .set({ saldoActual: sql`${s.cuentasFinancieras.saldoActual} + ${reverso}::numeric` })
        .where(eq(s.cuentasFinancieras.id, cuentaId))
    }
    await tx.update(s.movimientosFinancieros).set({ estado: 'anulado' }).where(eq(s.movimientosFinancieros.id, m.id))
    return { movimientoId: m.id, estado: 'anulado' as const }
  },
})

// ── Escrituras: obligaciones (pagos y cobros) ──────────────────────────

const entradaPagoObligacion = z.object({
  obligacionId: uuid('obligacionId'),
  cuentaId: uuid('cuentaId'),
  monto: pesos,
  medioPago: z.string().trim().min(1).max(40).optional(),
})

export const finanzasObligacionPagar = definir({
  nombre: 'finanzas.obligacion_pagar',
  descripcion:
    'Paga una obligación a un tercero (proveedor, nómina, etc.) desde una cuenta: sale dinero de la cuenta, baja el saldo pendiente y la obligación queda pagada o parcial. Un pago mayor al saldo se rechaza. Las cobranzas a cliente se registran con finanzas.cobro_registrar. Requiere confirmación.',
  dominio: 'finanzas',
  tipo: 'escritura',
  permiso: 'finanzas:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['obligaciones', 'cuentas'],
  entrada: entradaPagoObligacion,
  salida: z.object({ movimientoId: z.string(), obligacionEstado: z.string(), saldoPendiente: z.number() }),
  proponer: async (e, ctx) => {
    const ob = await cargarObligacion(ctx.ex, e.obligacionId)
    if (ob.origen === 'contrato_hito') {
      throw new ConflictoEstado('Es un cobro al cliente: regístralo con finanzas.cobro_registrar (entra dinero a la cuenta), no como pago.')
    }
    const saldo = saldoPendiente(ob)
    if (saldo <= 0) throw new ConflictoEstado('La obligación no tiene saldo pendiente.')
    if (Number(e.monto) > saldo) throw new ConflictoEstado(`El pago supera el saldo pendiente de la obligación (${formatoPesos(saldo)}).`)
    const cuenta = await cargarCuenta(ctx.ex, e.cuentaId)
    return {
      resumen: `Pagar ${formatoPesos(Number(e.monto))} de "${ob.descripcion}" desde "${cuenta.nombre}". Saldo pendiente: ${formatoPesos(saldo)} → ${formatoPesos(saldo - Number(e.monto))}.`,
      payload: { entrada: e },
    }
  },
  aplicar: async (payload, tx, ctx) => {
    const { entrada: e } = payload as { entrada: z.output<typeof entradaPagoObligacion> }
    const ob = await tx.select().from(s.obligacionesPendientes).where(eq(s.obligacionesPendientes.id, e.obligacionId)).for('update').then((f) => f[0])
    if (!ob) throw new NoEncontrado('La obligación indicada no existe.')
    if (ob.origen === 'contrato_hito') throw new ConflictoEstado('Es un cobro al cliente: usa finanzas.cobro_registrar.')
    const saldo = saldoPendiente(ob)
    if (Number(e.monto) > saldo) throw new ConflictoEstado(`El pago supera el saldo pendiente de la obligación (${formatoPesos(saldo)}).`)
    const cuenta = await cargarCuenta(tx, e.cuentaId)
    const [movimiento] = await tx
      .insert(s.movimientosFinancieros)
      .values({
        fecha: fechaBogota(ctx.ahora()),
        descripcion: `Pago obligación: ${ob.descripcion}`,
        tipo: 'debito',
        monto: e.monto,
        cuentaOrigenId: cuenta.id,
        obligacionId: ob.id,
        proyectoId: ob.proyectoId,
        contratoId: ob.contratoId,
        socioId: ob.personaId,
        medioPago: e.medioPago ?? null,
      })
      .returning({ id: s.movimientosFinancieros.id })
    await tx
      .update(s.cuentasFinancieras)
      .set({ saldoActual: sql`${s.cuentasFinancieras.saldoActual} - ${e.monto}::numeric` })
      .where(eq(s.cuentasFinancieras.id, cuenta.id))
    const nuevoPagado = numero(ob.montoPagado) + Number(e.monto)
    const estado = nuevoPagado >= numero(ob.montoTotal) ? 'pagado' : 'parcial'
    await tx
      .update(s.obligacionesPendientes)
      .set({ montoPagado: sql`${s.obligacionesPendientes.montoPagado} + ${e.monto}::numeric`, estado })
      .where(eq(s.obligacionesPendientes.id, ob.id))
    return { movimientoId: movimiento.id, obligacionEstado: estado, saldoPendiente: saldo - Number(e.monto) }
  },
})

export const finanzasCobroRegistrar = definir({
  nombre: 'finanzas.cobro_registrar',
  descripcion:
    'Registra un cobro al cliente de una obligación de cobro (origen contrato_hito, el abono de un hito del contrato): entra dinero a la cuenta y baja el saldo por cobrar. No puede superar el saldo. Requiere confirmación.',
  dominio: 'finanzas',
  tipo: 'escritura',
  permiso: 'finanzas:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['obligaciones', 'cuentas'],
  entrada: entradaPagoObligacion,
  salida: z.object({ movimientoId: z.string(), obligacionEstado: z.string(), saldoPendiente: z.number() }),
  proponer: async (e, ctx) => {
    const ob = await cargarObligacion(ctx.ex, e.obligacionId)
    if (ob.origen !== 'contrato_hito') {
      throw new ConflictoEstado('Solo se cobra al cliente una obligación de cobro (origen contrato_hito). Los pagos a terceros van en finanzas.obligacion_pagar.')
    }
    const saldo = saldoPendiente(ob)
    if (saldo <= 0) throw new ConflictoEstado('El cobro ya está completo: no queda saldo por cobrar.')
    if (Number(e.monto) > saldo) throw new ConflictoEstado(`El cobro supera el saldo por cobrar (${formatoPesos(saldo)}).`)
    const cuenta = await cargarCuenta(ctx.ex, e.cuentaId)
    return {
      resumen: `Cobrar ${formatoPesos(Number(e.monto))} a cliente por "${ob.descripcion}" a "${cuenta.nombre}". Saldo por cobrar: ${formatoPesos(saldo)} → ${formatoPesos(saldo - Number(e.monto))}.`,
      payload: { entrada: e },
    }
  },
  aplicar: async (payload, tx, ctx) => {
    const { entrada: e } = payload as { entrada: z.output<typeof entradaPagoObligacion> }
    const ob = await tx.select().from(s.obligacionesPendientes).where(eq(s.obligacionesPendientes.id, e.obligacionId)).for('update').then((f) => f[0])
    if (!ob) throw new NoEncontrado('La obligación indicada no existe.')
    if (ob.origen !== 'contrato_hito') throw new ConflictoEstado('Solo se cobra una obligación de cobro al cliente.')
    const saldo = saldoPendiente(ob)
    if (Number(e.monto) > saldo) throw new ConflictoEstado(`El cobro supera el saldo por cobrar (${formatoPesos(saldo)}).`)
    const cuenta = await cargarCuenta(tx, e.cuentaId)
    const [movimiento] = await tx
      .insert(s.movimientosFinancieros)
      .values({
        fecha: fechaBogota(ctx.ahora()),
        descripcion: `Cobro: ${ob.descripcion}`,
        tipo: 'credito',
        monto: e.monto,
        cuentaDestinoId: cuenta.id,
        obligacionId: ob.id,
        proyectoId: ob.proyectoId,
        contratoId: ob.contratoId,
        medioPago: e.medioPago ?? null,
      })
      .returning({ id: s.movimientosFinancieros.id })
    await tx
      .update(s.cuentasFinancieras)
      .set({ saldoActual: sql`${s.cuentasFinancieras.saldoActual} + ${e.monto}::numeric` })
      .where(eq(s.cuentasFinancieras.id, cuenta.id))
    const nuevoPagado = numero(ob.montoPagado) + Number(e.monto)
    const estado = nuevoPagado >= numero(ob.montoTotal) ? 'pagado' : 'parcial'
    await tx
      .update(s.obligacionesPendientes)
      .set({ montoPagado: sql`${s.obligacionesPendientes.montoPagado} + ${e.monto}::numeric`, estado })
      .where(eq(s.obligacionesPendientes.id, ob.id))
    return { movimientoId: movimiento.id, obligacionEstado: estado, saldoPendiente: saldo - Number(e.monto) }
  },
})

// ── Escrituras: órdenes de compra pagadas desde caja ───────────────────

export const finanzasOcPagar = definir({
  nombre: 'finanzas.oc_pagar',
  descripcion:
    'Paga una orden de compra en estado en_pago desde una cuenta, si la caja disponible alcanza (regla de caja del ERP). La orden queda pagada y su obligación, saldada. Si la caja no alcanza, no se propone el pago. Requiere confirmación.',
  dominio: 'finanzas',
  tipo: 'escritura',
  permiso: 'finanzas:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['ordenes_compra', 'cuentas'],
  entrada: z.object({
    ordenCompraId: uuid('ordenCompraId'),
    cuentaId: uuid('cuentaId'),
    medioPago: z.string().trim().min(1).max(40).optional(),
  }),
  salida: z.object({
    bloqueado: z.boolean(),
    movimientoId: z.string().optional(),
    registroGateId: z.string().optional(),
    ordenEstado: z.string().optional(),
    saldoDisponible: z.number().optional(),
  }),
  proponer: async (e, ctx) => {
    const oc = await cargarOrdenCompra(ctx.ex, e.ordenCompraId)
    if (oc.estado !== 'en_pago') {
      throw new ConflictoEstado(`La orden ${oc.codigoOrden} está en "${oc.estado}"; solo se paga una orden en "en_pago".`)
    }
    const cuenta = await cargarCuenta(ctx.ex, e.cuentaId)
    const monto = numero(oc.montoTotal)
    const disponible = await cajaDisponible(ctx.ex)
    if (monto > disponible) {
      throw new ConflictoEstado(
        `Caja insuficiente: disponible ${formatoPesos(disponible)} y la orden pide ${formatoPesos(monto)}. No se propone el pago.`,
      )
    }
    return {
      resumen: `Pagar la orden ${oc.codigoOrden} (${formatoPesos(monto)}) desde "${cuenta.nombre}". Caja disponible antes del pago: ${formatoPesos(disponible)}.`,
      payload: { entrada: e },
    }
  },
  aplicar: async (payload, tx, ctx) => {
    const { entrada: e } = payload as { entrada: { ordenCompraId: string; cuentaId: string; medioPago?: string } }
    const oc = await tx.select().from(s.ordenesCompra).where(eq(s.ordenesCompra.id, e.ordenCompraId)).for('update').then((f) => f[0])
    if (!oc || oc.estado !== 'en_pago') throw new ConflictoEstado('La orden ya no está en "en_pago".')
    const [obVinculada] = await tx
      .select()
      .from(s.obligacionesPendientes)
      .where(eq(s.obligacionesPendientes.ordenCompraId, oc.id))
      .for('update')
    const monto = numero(oc.montoTotal)
    const ahora = ctx.ahora()
    const disponible = await cajaDisponible(tx)
    if (monto > disponible) {
      // Igual que el ERP: el intento queda registrado como bloqueado y no se mueve dinero. Se devuelve normal (no es
      // un error) para que el registro no se revierta con la transacción.
      const [gate] = await tx
        .insert(s.registrosGateCaja)
        .values({
          ordenCompraId: oc.id,
          fecha: ahora.toISOString(),
          montoSolicitado: oc.montoTotal,
          saldoDisponible: String(disponible),
          bloqueado: true,
        })
        .returning({ id: s.registrosGateCaja.id })
      return { bloqueado: true, registroGateId: gate.id, saldoDisponible: disponible }
    }
    const cuenta = await cargarCuenta(tx, e.cuentaId)
    const [movimiento] = await tx
      .insert(s.movimientosFinancieros)
      .values({
        fecha: fechaBogota(ahora),
        descripcion: `Pago OC ${oc.codigoOrden}`,
        tipo: 'debito',
        monto: oc.montoTotal,
        cuentaOrigenId: cuenta.id,
        obligacionId: obVinculada?.id ?? null,
        ordenCompraId: oc.id,
        proyectoId: oc.proyectoId,
        medioPago: e.medioPago ?? null,
      })
      .returning({ id: s.movimientosFinancieros.id })
    await tx
      .update(s.cuentasFinancieras)
      .set({ saldoActual: sql`${s.cuentasFinancieras.saldoActual} - ${oc.montoTotal}::numeric` })
      .where(eq(s.cuentasFinancieras.id, cuenta.id))
    await tx.update(s.ordenesCompra).set({ estado: 'pagada', updatedAt: ahora.toISOString() }).where(eq(s.ordenesCompra.id, oc.id))
    if (obVinculada) {
      const nuevoPagado = numero(obVinculada.montoPagado) + monto
      const estado = nuevoPagado >= numero(obVinculada.montoTotal) ? 'pagado' : 'parcial'
      await tx
        .update(s.obligacionesPendientes)
        .set({ montoPagado: sql`${s.obligacionesPendientes.montoPagado} + ${oc.montoTotal}::numeric`, estado })
        .where(eq(s.obligacionesPendientes.id, obVinculada.id))
    }
    return { bloqueado: false, movimientoId: movimiento.id, ordenEstado: 'pagada' }
  },
})

// ── Escrituras: cuentas de cobro de proveedores ────────────────────────

const esquemaCuentaCobro = z.object({
  proveedorId: uuid('proveedorId'),
  concepto: texto(200),
  valor: pesos,
  firmaDigital: texto(5000),
  fechaEmision: fecha,
  fechaVencimiento: fecha.optional(),
})

export const finanzasCuentaCobroCrear = definir({
  nombre: 'finanzas.cuenta_cobro_crear',
  descripcion:
    'Registra una cuenta de cobro de un proveedor (con firma digital obligatoria). Genera la obligación de pago al proveedor por el mismo valor. El proveedor debe venir de proveedores.buscar. Requiere confirmación.',
  dominio: 'finanzas',
  tipo: 'escritura',
  permiso: 'finanzas:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['proveedores'],
  entrada: esquemaCuentaCobro,
  salida: z.object({ cuentaCobroId: z.string(), obligacionId: z.string() }),
  proponer: async (e, ctx) => {
    const [prov] = await ctx.ex.select().from(s.proveedores).where(eq(s.proveedores.id, e.proveedorId))
    if (!prov) throw new NoEncontrado('El proveedor indicado no existe.')
    if (e.fechaVencimiento && e.fechaVencimiento < e.fechaEmision) {
      throw new EntradaInvalida('La fecha de vencimiento es anterior a la de emisión.')
    }
    return {
      resumen: `Registrar la cuenta de cobro de ${prov.nombre} por ${formatoPesos(Number(e.valor))} ("${e.concepto}"), emitida el ${e.fechaEmision}. Genera una obligación de pago al proveedor.`,
      payload: { entrada: e },
    }
  },
  aplicar: async (payload, tx) => {
    const { entrada: e } = payload as { entrada: z.output<typeof esquemaCuentaCobro> }
    const [obligacion] = await tx
      .insert(s.obligacionesPendientes)
      .values({
        descripcion: `Cuenta de cobro: ${e.concepto}`,
        origen: 'proveedor',
        montoTotal: e.valor,
        montoPagado: '0',
        fechaVencimiento: e.fechaVencimiento ?? e.fechaEmision,
        estado: 'pendiente',
        proveedorId: e.proveedorId,
        deduccionDiseno3d: false,
      })
      .returning({ id: s.obligacionesPendientes.id })
    const [cuenta] = await tx
      .insert(s.cuentasCobroProveedor)
      .values({
        proveedorId: e.proveedorId,
        obligacionId: obligacion.id,
        concepto: e.concepto,
        valor: e.valor,
        estado: 'emitida',
        firmaDigital: e.firmaDigital,
        fechaEmision: e.fechaEmision,
        fechaVencimiento: e.fechaVencimiento ?? null,
      })
      .returning({ id: s.cuentasCobroProveedor.id })
    return { cuentaCobroId: cuenta.id, obligacionId: obligacion.id }
  },
})

export const finanzasCuentaCobroVincularOc = definir({
  nombre: 'finanzas.cuenta_cobro_vincular_oc',
  descripcion:
    'Vincula una cuenta de cobro emitida a una orden de compra del mismo proveedor. La cuenta pasa a "vinculada". Requiere confirmación.',
  dominio: 'finanzas',
  tipo: 'escritura',
  permiso: 'finanzas:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['cuentas_cobro', 'ordenes_compra'],
  entrada: z.object({ cuentaCobroId: uuid('cuentaCobroId'), ordenCompraId: uuid('ordenCompraId') }),
  salida: z.object({ cuentaCobroId: z.string(), estado: z.literal('vinculada') }),
  proponer: async (e, ctx) => {
    const cc = await cargarCuentaCobro(ctx.ex, e.cuentaCobroId)
    if (cc.estado !== 'emitida') throw new ConflictoEstado(`La cuenta de cobro está "${cc.estado}"; solo se vincula una emitida.`)
    const oc = await cargarOrdenCompra(ctx.ex, e.ordenCompraId)
    if (oc.proveedorId !== cc.proveedorId) throw new EntradaInvalida('La orden de compra es de otro proveedor.')
    return {
      resumen: `Vincular la cuenta de cobro "${cc.concepto}" (${formatoPesos(numero(cc.valor))}) a la orden ${oc.codigoOrden}.`,
      payload: { entrada: e },
    }
  },
  aplicar: async (payload, tx) => {
    const { entrada: e } = payload as { entrada: { cuentaCobroId: string; ordenCompraId: string } }
    const cc = await tx.select().from(s.cuentasCobroProveedor).where(eq(s.cuentasCobroProveedor.id, e.cuentaCobroId)).for('update').then((f) => f[0])
    if (!cc) throw new NoEncontrado('La cuenta de cobro indicada no existe.')
    if (cc.estado !== 'emitida') throw new ConflictoEstado(`La cuenta de cobro está "${cc.estado}".`)
    await tx
      .update(s.cuentasCobroProveedor)
      .set({ ordenCompraId: e.ordenCompraId, estado: 'vinculada' })
      .where(eq(s.cuentasCobroProveedor.id, cc.id))
    return { cuentaCobroId: cc.id, estado: 'vinculada' as const }
  },
})

export const finanzasCuentaCobroAdjuntarFactura = definir({
  nombre: 'finanzas.cuenta_cobro_adjuntar_factura',
  descripcion: 'Adjunta el documento (factura o soporte) a una cuenta de cobro, por su URL. Requiere confirmación.',
  dominio: 'finanzas',
  tipo: 'escritura',
  permiso: 'finanzas:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['cuentas_cobro'],
  entrada: z.object({ cuentaCobroId: uuid('cuentaCobroId'), urlDocumento: z.url('urlDocumento debe ser una URL válida').max(500) }),
  salida: z.object({ cuentaCobroId: z.string() }),
  proponer: async (e, ctx) => {
    const cc = await cargarCuentaCobro(ctx.ex, e.cuentaCobroId)
    if (cc.estado === 'anulada') throw new ConflictoEstado('La cuenta de cobro está anulada.')
    return { resumen: `Adjuntar el documento a la cuenta de cobro "${cc.concepto}": ${e.urlDocumento}.`, payload: { entrada: e } }
  },
  aplicar: async (payload, tx) => {
    const { entrada: e } = payload as { entrada: { cuentaCobroId: string; urlDocumento: string } }
    await tx
      .update(s.cuentasCobroProveedor)
      .set({ urlDocumento: e.urlDocumento })
      .where(eq(s.cuentasCobroProveedor.id, e.cuentaCobroId))
    return { cuentaCobroId: e.cuentaCobroId }
  },
})

export const finanzasCuentaCobroMarcarPagada = definir({
  nombre: 'finanzas.cuenta_cobro_marcar_pagada',
  descripcion:
    'Marca una cuenta de cobro como pagada. Exige que su obligación esté completamente pagada (con un pago de salida registrado). Requiere confirmación.',
  dominio: 'finanzas',
  tipo: 'escritura',
  permiso: 'finanzas:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['cuentas_cobro'],
  entrada: z.object({ cuentaCobroId: uuid('cuentaCobroId') }),
  salida: z.object({ cuentaCobroId: z.string(), estado: z.literal('pagada') }),
  proponer: async (e, ctx) => {
    const cc = await cargarCuentaCobro(ctx.ex, e.cuentaCobroId)
    if (cc.estado === 'pagada') throw new ConflictoEstado('La cuenta de cobro ya está pagada.')
    if (cc.estado === 'anulada') throw new ConflictoEstado('La cuenta de cobro está anulada.')
    if (!cc.obligacionId) throw new ConflictoEstado('La cuenta de cobro no tiene obligación vinculada.')
    const ob = await cargarObligacion(ctx.ex, cc.obligacionId)
    if (ob.estado !== 'pagado') {
      throw new ConflictoEstado(`Su obligación está "${ob.estado}": pagala completa antes de marcar la cuenta como pagada.`)
    }
    const [pago] = await ctx.ex
      .select({ id: s.movimientosFinancieros.id })
      .from(s.movimientosFinancieros)
      .where(and(eq(s.movimientosFinancieros.obligacionId, ob.id), eq(s.movimientosFinancieros.tipo, 'debito')))
      .limit(1)
    if (!pago) throw new ConflictoEstado('No hay un pago de salida registrado para la obligación de esta cuenta de cobro.')
    return {
      resumen: `Marcar como pagada la cuenta de cobro "${cc.concepto}" (${formatoPesos(numero(cc.valor))}).`,
      payload: { entrada: e },
    }
  },
  aplicar: async (payload, tx) => {
    const { entrada: e } = payload as { entrada: { cuentaCobroId: string } }
    const cc = await tx.select().from(s.cuentasCobroProveedor).where(eq(s.cuentasCobroProveedor.id, e.cuentaCobroId)).for('update').then((f) => f[0])
    if (!cc) throw new NoEncontrado('La cuenta de cobro indicada no existe.')
    if (cc.estado === 'pagada' || cc.estado === 'anulada') throw new ConflictoEstado(`La cuenta de cobro está "${cc.estado}".`)
    await tx.update(s.cuentasCobroProveedor).set({ estado: 'pagada' }).where(eq(s.cuentasCobroProveedor.id, cc.id))
    return { cuentaCobroId: cc.id, estado: 'pagada' as const }
  },
})

export const finanzasCuentaCobroAnular = definir({
  nombre: 'finanzas.cuenta_cobro_anular',
  descripcion:
    'Anula una cuenta de cobro emitida o vinculada. Su obligación también se anula y deja de comprometer caja. No se anula si ya está pagada o si su obligación tiene pagos aplicados. Requiere confirmación.',
  dominio: 'finanzas',
  tipo: 'escritura',
  permiso: 'finanzas:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['cuentas_cobro'],
  entrada: z.object({ cuentaCobroId: uuid('cuentaCobroId') }),
  salida: z.object({ cuentaCobroId: z.string(), estado: z.literal('anulada') }),
  proponer: async (e, ctx) => {
    const cc = await cargarCuentaCobro(ctx.ex, e.cuentaCobroId)
    if (cc.estado === 'pagada') throw new ConflictoEstado('Una cuenta de cobro pagada no se anula.')
    if (cc.estado === 'anulada') throw new ConflictoEstado('La cuenta de cobro ya está anulada.')
    if (cc.obligacionId) {
      const ob = await cargarObligacion(ctx.ex, cc.obligacionId)
      if (numero(ob.montoPagado) > 0) {
        throw new ConflictoEstado('Su obligación tiene pagos aplicados: no se puede anular sin revertirlos primero.')
      }
    }
    return {
      resumen: `Anular la cuenta de cobro "${cc.concepto}" por ${formatoPesos(numero(cc.valor))}. Su obligación deja de comprometer caja.`,
      payload: { entrada: e },
    }
  },
  aplicar: async (payload, tx) => {
    const { entrada: e } = payload as { entrada: { cuentaCobroId: string } }
    const cc = await tx.select().from(s.cuentasCobroProveedor).where(eq(s.cuentasCobroProveedor.id, e.cuentaCobroId)).for('update').then((f) => f[0])
    if (!cc) throw new NoEncontrado('La cuenta de cobro indicada no existe.')
    if (cc.estado === 'pagada' || cc.estado === 'anulada') throw new ConflictoEstado(`La cuenta de cobro está "${cc.estado}".`)
    await tx.update(s.cuentasCobroProveedor).set({ estado: 'anulada' }).where(eq(s.cuentasCobroProveedor.id, cc.id))
    if (cc.obligacionId) {
      await tx.update(s.obligacionesPendientes).set({ estado: 'anulada' }).where(eq(s.obligacionesPendientes.id, cc.obligacionId))
    }
    return { cuentaCobroId: cc.id, estado: 'anulada' as const }
  },
})

// ── Escritura: bancos ──────────────────────────────────────────────────

export const finanzasBancoCrear = definir({
  nombre: 'finanzas.banco_crear',
  descripcion: 'Da de alta un banco en el catálogo (nombre único, código opcional). Requiere confirmación.',
  dominio: 'finanzas',
  tipo: 'escritura',
  permiso: 'finanzas:escribir',
  superficies: ['chat', 'mcp'],
  entrada: z.object({
    nombre: texto(120),
    codigo: z.string().trim().min(1).max(20).optional(),
    activo: z.boolean().optional(),
  }),
  salida: z.object({ bancoId: z.string() }),
  proponer: async (e, ctx) => {
    const [existente] = await ctx.ex.select({ id: s.bancos.id }).from(s.bancos).where(eq(s.bancos.nombre, e.nombre))
    if (existente) throw new ConflictoEstado('Ya existe un banco con ese nombre.')
    return {
      resumen: `Dar de alta el banco "${e.nombre}"${e.codigo ? ` (código ${e.codigo})` : ''}.`,
      payload: { entrada: e },
    }
  },
  aplicar: async (payload, tx) => {
    const { entrada: e } = payload as { entrada: { nombre: string; codigo?: string; activo?: boolean } }
    const [nuevo] = await tx
      .insert(s.bancos)
      .values({ nombre: e.nombre, codigo: e.codigo ?? null, activo: e.activo ?? true })
      .returning({ id: s.bancos.id })
    return { bancoId: nuevo.id }
  },
})

// ── Lectura: órdenes de compra por pagar (su id alimenta finanzas.oc_pagar) ──

const ordenCompraSalidaSchema = z.object({
  id: z.string(),
  codigoOrden: z.string(),
  proveedorId: z.string(),
  proyectoId: z.string().nullable(),
  montoTotal: z.string(),
  estado: z.string(),
  mecanicaPago: z.string(),
})

export const finanzasOrdenesCompra = definir({
  nombre: 'finanzas.ordenes_compra',
  descripcion:
    'Lista órdenes de compra, todas o filtradas por estado (las listas para pagar desde caja están en "en_pago"). Usa el id como ordenCompraId.',
  dominio: 'finanzas',
  tipo: 'lectura',
  permiso: 'finanzas:leer',
  superficies: ['chat', 'mcp'],
  produce: ['ordenes_compra', 'proveedores'],
  entrada: z.object({
    estado: z.enum(s.estadoOrdenCompra.enumValues).optional(),
    proveedorId: uuid('proveedorId').optional(),
    limite: esquemaLimite.optional(),
  }),
  salida: z.object({ ordenes: z.array(ordenCompraSalidaSchema), total: z.number() }),
  ejecutar: async (e, ctx) => {
    const filtros = [
      e.estado ? eq(s.ordenesCompra.estado, e.estado) : undefined,
      e.proveedorId ? eq(s.ordenesCompra.proveedorId, e.proveedorId) : undefined,
    ]
    const filas = await ctx.ex
      .select()
      .from(s.ordenesCompra)
      .where(and(...filtros))
      .orderBy(desc(s.ordenesCompra.createdAt))
      .limit(limiteDe(e.limite))
    for (const o of filas) {
      await ctx.producir('ordenes_compra', o.id)
      await ctx.producir('proveedores', o.proveedorId)
    }
    return {
      ordenes: filas.map((o) => ({
        id: o.id,
        codigoOrden: o.codigoOrden,
        proveedorId: o.proveedorId,
        proyectoId: o.proyectoId,
        montoTotal: o.montoTotal,
        estado: o.estado,
        mecanicaPago: o.mecanicaPago,
      })),
      total: filas.length,
    }
  },
})

/** Operaciones nuevas de finanzas. El registro (lib/ops/registro.ts) las añade junto a las existentes. */
export const OPERACIONES_FINANZAS_IA = [
  finanzasResumen,
  finanzasMovimientos,
  finanzasObligaciones,
  finanzasCuentasCobro,
  finanzasBancos,
  finanzasOrdenesCompra,
  finanzasCuentaCrear,
  finanzasMovimientoEditar,
  finanzasMovimientoAnular,
  finanzasObligacionPagar,
  finanzasCobroRegistrar,
  finanzasOcPagar,
  finanzasCuentaCobroCrear,
  finanzasCuentaCobroVincularOc,
  finanzasCuentaCobroAdjuntarFactura,
  finanzasCuentaCobroMarcarPagada,
  finanzasCuentaCobroAnular,
  finanzasBancoCrear,
] as const

/** Dominio de finanzas: ya existe en lib/ops/dominios.ts; se exporta para que el registro lo reutilice. */
export const DOMINIO_FINANZAS_IA = {
  nombre: 'finanzas',
  descripcion: 'Cuentas, caja, movimientos, obligaciones, cobros, pagos y cuentas de cobro de proveedores.',
} as const
