// lib/ops/entidades/finanzas-lote.ts
// Operación finanzas.lote_movimientos (plan M3, paso 4): registra de una vez 1 a 200 movimientos (entradas y
// salidas) en UNA cuenta. Portada de la rama feat/asistente-finanzas-lote (5aec9fe, 10cbded) a lib/ops.
//   proponer  valida cada fila, detecta duplicados (dentro del lote y contra la base), suma y arma el resumen.
//             No escribe. Si una fila falla, se rechaza el lote completo y se listan las filas.
//   aplicar   revalida los topes e inserta TODAS las filas en la transacción de la confirmación (tx). Un fallo
//             en cualquier fila revierte el lote entero. La idempotencia la da el ciclo del núcleo.
// La procedencia de cuentaId la verifica el núcleo (consume: ['cuentas']) antes de proponer.
// Fuera de esta versión: proyecto, proveedor, cuentas múltiples en un lote y subida de archivos.
import { z } from 'zod'
import { and, eq, inArray, ne, or, sql } from 'drizzle-orm'
import * as s from '@/lib/db/schema'
import { definir } from '../definir'
import type { Ejecutor } from '../repositorio'
import { ConfiguracionInvalida, EntradaInvalida, NoEncontrado } from '../errores'
import { movimientoManualSchema } from '../../validacion/finanzas'
import { formatoPesos } from './cotizacion-logica'
import { topeMovimientoPesos } from './finanzas'

export const MAX_FILAS_LOTE = 200
export const VARIABLE_TOPE_LOTE = 'ASISTENTE_TOPE_LOTE_PESOS'

/**
 * Tope del monto total del lote (pesos enteros). Sin valor por defecto: si falta o no es un entero positivo,
 * falla cerrado. Se lee al usar, no al cargar el módulo.
 */
export function topeLotePesos(entorno: Record<string, string | undefined> = process.env): number {
  const crudo = entorno[VARIABLE_TOPE_LOTE]
  if (crudo === undefined || crudo.trim() === '') {
    throw new ConfiguracionInvalida(`Falta la variable ${VARIABLE_TOPE_LOTE} (tope del monto total de un lote, en pesos). No se preparan lotes hasta configurarla.`)
  }
  const n = Number(crudo)
  if (!Number.isInteger(n) || n <= 0) {
    throw new ConfiguracionInvalida(`${VARIABLE_TOPE_LOTE} debe ser un entero positivo (pesos). No se preparan lotes hasta corregirla.`)
  }
  return n
}

// ── Entrada ────────────────────────────────────────────────────────

/** Forma del lote. Las filas quedan abiertas (looseObject) para que el rechazo llegue con el número de fila. */
export const esquemaLote = z.object({
  cuentaId: z.uuid('cuentaId debe ser un identificador válido'),
  filas: z
    .array(z.looseObject({}))
    .min(1, 'el lote necesita al menos una fila')
    .max(MAX_FILAS_LOTE, `máximo ${MAX_FILAS_LOTE} filas por lote`),
})

/** Campos de una fila. fecha, tipo y monto salen de movimientoManualSchema (no se reinventan). */
const esquemaFila = z.object({
  fecha: movimientoManualSchema.shape.fecha,
  tipo: movimientoManualSchema.shape.tipo,
  descripcion: z.string().trim().min(1, 'la descripción no puede estar vacía').max(200, 'la descripción tiene máximo 200 caracteres'),
  monto: movimientoManualSchema.shape.monto,
  referencia: z.string().trim().min(1, 'la referencia no puede estar vacía').max(60, 'la referencia tiene máximo 60 caracteres').optional(),
})

export interface FilaLote {
  fecha: string
  tipo: 'entrada' | 'salida'
  descripcion: string
  monto: string
  referencia?: string
}

/** Forma guardada en la propuesta (ya validada al proponer). */
const esquemaGuardado = z.object({
  cuentaId: z.uuid(),
  filas: z.array(esquemaFila),
})

// ── Reglas puras ───────────────────────────────────────────────────

/** Fecha de hoy en la zona de la empresa (Bogotá), AAAA-MM-DD. */
export function fechaBogota(ahora: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota', year: 'numeric', month: '2-digit', day: '2-digit' }).format(ahora)
}

/** Día siguiente de una fecha AAAA-MM-DD. */
export function diaSiguiente(fecha: string): string {
  return new Date(new Date(`${fecha}T00:00:00Z`).getTime() + 86_400_000).toISOString().slice(0, 10)
}

/** Monto en centavos enteros para comparar sin errores de punto flotante. */
export function centavos(monto: string): number {
  return Math.round(Number(monto) * 100)
}

/** Descripción normalizada para detectar duplicados: sin acentos, minúsculas y espacios colapsados. */
export function normalizarDescripcion(texto: string): string {
  return texto.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim()
}

export interface ProblemaFila {
  fila: number
  motivo: string
}

/** Filas válidas y problemas de las que no lo son. Los números de fila son base 1 (como los ve el empleado). */
export function validarFilas(
  filas: readonly unknown[],
  opciones: { fechaLimite: string; topeFila: number },
): { validas: FilaLote[]; problemas: ProblemaFila[] } {
  const validas: FilaLote[] = []
  const problemas: ProblemaFila[] = []
  filas.forEach((crudo, i) => {
    const fila = i + 1
    const r = esquemaFila.safeParse(crudo)
    if (!r.success) {
      problemas.push({ fila, motivo: r.error.issues.map((x) => x.message).join('; ') })
      return
    }
    const { fecha, monto } = r.data
    const motivos: string[] = []
    if (new Date(`${fecha}T00:00:00Z`).toISOString().slice(0, 10) !== fecha) motivos.push('fecha inexistente')
    else if (fecha > opciones.fechaLimite) motivos.push('la fecha no puede ser futura (más de 1 día)')
    if (Number(monto) > opciones.topeFila) motivos.push(`supera el tope de ${formatoPesos(opciones.topeFila)} por movimiento`)
    if (motivos.length > 0) {
      problemas.push({ fila, motivo: motivos.join('; ') })
      return
    }
    validas.push(r.data)
  })
  return { validas, problemas }
}

/** Agrupa las filas que comparten la clave y devuelve los grupos de más de una fila (números de fila). */
function gruposRepetidos(filas: readonly { fila: number; clave: string }[]): number[][] {
  const porClave = new Map<string, number[]>()
  for (const f of filas) {
    const lista = porClave.get(f.clave) ?? []
    lista.push(f.fila)
    porClave.set(f.clave, lista)
  }
  return [...porClave.values()].filter((g) => g.length > 1)
}

function listaFilas(filas: number[]): string {
  if (filas.length === 2) return `${filas[0]} y ${filas[1]}`
  return `${filas.slice(0, -1).join(', ')} y ${filas[filas.length - 1]}`
}

/** Duplicados dentro del lote: misma fecha, tipo, monto y descripción normalizada. Una línea por grupo. */
export function lineasDuplicadosEnLote(filas: readonly FilaLote[], numerosFila: readonly number[]): string[] {
  const claves = filas.map((f, i) => ({
    fila: numerosFila[i],
    clave: `${f.fecha}|${f.tipo}|${centavos(f.monto)}|${normalizarDescripcion(f.descripcion)}`,
  }))
  return gruposRepetidos(claves).map((g) => `Filas ${listaFilas(g)} son duplicadas dentro del lote (misma fecha, tipo, monto y descripción).`)
}

/** Un movimiento que ya existe en la cuenta con la misma fecha, tipo y monto. */
export interface MovimientoExistente {
  fecha: string
  tipo: 'entrada' | 'salida'
  monto: string
}

/** Filas del lote que pueden ya estar cargadas: misma fecha, tipo y monto que un movimiento existente. */
export function problemasContraBase(
  filas: readonly FilaLote[],
  numerosFila: readonly number[],
  existentes: readonly MovimientoExistente[],
): ProblemaFila[] {
  const claveExistente = new Set(existentes.map((e) => `${e.fecha}|${e.tipo}|${centavos(e.monto)}`))
  const problemas: ProblemaFila[] = []
  filas.forEach((f, i) => {
    if (claveExistente.has(`${f.fecha}|${f.tipo}|${centavos(f.monto)}`)) {
      problemas.push({
        fila: numerosFila[i],
        motivo: `posible duplicado: ya hay una ${f.tipo} de ${formatoPesos(Number(f.monto))} el ${f.fecha} en esta cuenta`,
      })
    }
  })
  return problemas
}

/** Texto final de la descripción guardada: la referencia (si hay) va al final. */
export function componerDescripcion(fila: Pick<FilaLote, 'descripcion' | 'referencia'>): string {
  return fila.referencia ? `${fila.descripcion} (Ref. ${fila.referencia})` : fila.descripcion
}

export interface ResumenLote {
  filas: number
  entradas: { cantidad: number; centavos: number }
  salidas: { cantidad: number; centavos: number }
  /** Entradas menos salidas, en centavos. */
  netoCentavos: number
  /** Entradas más salidas, en centavos: lo que se compara con el tope del lote. */
  brutoCentavos: number
}

export function resumirLote(filas: readonly FilaLote[]): ResumenLote {
  const resumen: ResumenLote = {
    filas: filas.length,
    entradas: { cantidad: 0, centavos: 0 },
    salidas: { cantidad: 0, centavos: 0 },
    netoCentavos: 0,
    brutoCentavos: 0,
  }
  for (const f of filas) {
    const c = centavos(f.monto)
    const grupo = f.tipo === 'entrada' ? resumen.entradas : resumen.salidas
    grupo.cantidad += 1
    grupo.centavos += c
  }
  resumen.netoCentavos = resumen.entradas.centavos - resumen.salidas.centavos
  resumen.brutoCentavos = resumen.entradas.centavos + resumen.salidas.centavos
  return resumen
}

// ── Lectura y escritura en base ─────────────────────────────────────

/** Movimientos no anulados de la cuenta cuya fecha está en `fechas` (duplicados contra la base). */
async function existentesEnCuenta(ex: Ejecutor, cuentaId: string, fechas: readonly string[]): Promise<MovimientoExistente[]> {
  const filas = await ex
    .select({ fecha: s.movimientosFinancieros.fecha, tipo: s.movimientosFinancieros.tipo, monto: s.movimientosFinancieros.monto })
    .from(s.movimientosFinancieros)
    .where(
      and(
        inArray(s.movimientosFinancieros.fecha, [...fechas]),
        ne(s.movimientosFinancieros.estado, 'anulado'),
        or(
          and(eq(s.movimientosFinancieros.tipo, 'credito'), eq(s.movimientosFinancieros.cuentaDestinoId, cuentaId)),
          and(eq(s.movimientosFinancieros.tipo, 'debito'), eq(s.movimientosFinancieros.cuentaOrigenId, cuentaId)),
        ),
      ),
    )
  return filas.map((f) => ({ fecha: f.fecha, tipo: f.tipo === 'credito' ? 'entrada' : 'salida', monto: String(f.monto) }))
}

/** Inserta un movimiento y ajusta el saldo, en la transacción recibida. Misma regla que movimiento_registrar. */
async function insertarMovimiento(tx: Ejecutor, cuentaId: string, f: FilaLote): Promise<string> {
  const esEntrada = f.tipo === 'entrada'
  const [movimiento] = await tx
    .insert(s.movimientosFinancieros)
    .values({
      fecha: f.fecha,
      descripcion: componerDescripcion(f),
      tipo: esEntrada ? 'credito' : 'debito',
      monto: f.monto,
      estado: 'asentado',
      cuentaOrigenId: esEntrada ? null : cuentaId,
      cuentaDestinoId: esEntrada ? cuentaId : null,
      medioPago: null,
    })
    .returning({ id: s.movimientosFinancieros.id })
  await tx
    .update(s.cuentasFinancieras)
    .set({
      saldoActual: esEntrada
        ? sql`${s.cuentasFinancieras.saldoActual} + ${f.monto}::numeric`
        : sql`${s.cuentasFinancieras.saldoActual} - ${f.monto}::numeric`,
    })
    .where(eq(s.cuentasFinancieras.id, cuentaId))
  return movimiento.id
}

async function existeCuenta(ex: Ejecutor, id: string, nombre: boolean): Promise<string | null> {
  const [f] = await ex.select({ id: s.cuentasFinancieras.id, nombre: s.cuentasFinancieras.nombre }).from(s.cuentasFinancieras).where(eq(s.cuentasFinancieras.id, id))
  if (!f) return null
  return nombre ? f.nombre : f.id
}

// ── Operación ───────────────────────────────────────────────────────

export const finanzasLoteMovimientos = definir({
  nombre: 'finanzas.lote_movimientos',
  descripcion: `Registra un lote de 1 a 200 movimientos (entradas y salidas) en UNA cuenta (cuentaId de finanzas.cuentas). Cada fila es un objeto con: fecha (AAAA-MM-DD, no futura más de 1 día), tipo ("entrada" o "salida"), descripcion (1-200 caracteres), monto (texto con punto decimal, pesos enteros, p. ej. "1250000"; sin comas, separadores de miles ni signo) y referencia opcional (1-60 caracteres, p. ej. número de comprobante). Si una fila tiene un error, no se prepara ninguno. Requiere confirmación del empleado.`,
  dominio: 'finanzas',
  tipo: 'escritura',
  permiso: 'finanzas:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['cuentas'],
  entrada: esquemaLote,
  salida: z.object({ filasInsertadas: z.number(), movimientoIds: z.array(z.string()) }),
  proponer: async (entrada, ctx) => {
    // Topes primero: si faltan, se falla cerrado antes de leer nada.
    const topeLote = topeLotePesos()
    const topeFila = topeMovimientoPesos()
    const nombreCuenta = await existeCuenta(ctx.ex, entrada.cuentaId, true)
    if (nombreCuenta === null) throw new NoEncontrado('La cuenta indicada no existe.')

    // 1. Cada fila. Si alguna falla, no hay lote: se listan todas.
    const fechaLimite = diaSiguiente(fechaBogota(ctx.ahora()))
    const { validas, problemas } = validarFilas(entrada.filas, { fechaLimite, topeFila })
    if (problemas.length > 0) {
      throw new EntradaInvalida(`El lote no se preparó. Corrige estas filas y vuelve a preparar:\n${problemas.map((p) => `- Fila ${p.fila}: ${p.motivo}`).join('\n')}`)
    }
    const numeros = validas.map((_, i) => i + 1)

    // 2. Duplicados dentro del lote.
    const dentro = lineasDuplicadosEnLote(validas, numeros)
    if (dentro.length > 0) throw new EntradaInvalida(`El lote no se preparó:\n${dentro.map((l) => `- ${l}`).join('\n')}`)

    // 3. Duplicados contra la base: misma cuenta, fecha, tipo y monto.
    const fechas = [...new Set(validas.map((f) => f.fecha))]
    const existentes = await existentesEnCuenta(ctx.ex, entrada.cuentaId, fechas)
    const contraBase = problemasContraBase(validas, numeros, existentes)
    if (contraBase.length > 0) {
      throw new EntradaInvalida(`El lote no se preparó:\n${contraBase.map((p) => `- Fila ${p.fila}: ${p.motivo}`).join('\n')}`)
    }

    // 4. Tope del lote (monto bruto: entradas más salidas).
    const resumen = resumirLote(validas)
    if (resumen.brutoCentavos > topeLote * 100) {
      throw new EntradaInvalida(`El monto total del lote (${formatoPesos(resumen.brutoCentavos / 100)}) supera el tope de ${formatoPesos(topeLote)} por lote.`)
    }

    // 5. Resumen legible para el empleado.
    const pesos = (c: number) => formatoPesos(c / 100)
    const resumenTexto =
      `Lote de ${resumen.filas} movimientos en "${nombreCuenta}": ` +
      `entradas ${resumen.entradas.cantidad} por ${pesos(resumen.entradas.centavos)}; ` +
      `salidas ${resumen.salidas.cantidad} por ${pesos(resumen.salidas.centavos)}; ` +
      `neto ${pesos(resumen.netoCentavos)}.`
    return { resumen: resumenTexto, payload: { cuentaId: entrada.cuentaId, filas: validas } }
  },
  aplicar: async (payload, tx) => {
    const guardado = esquemaGuardado.parse(payload)
    // El tope se vuelve a comprobar: pudo cambiar la variable entre proponer y confirmar.
    const topeLote = topeLotePesos()
    const topeFila = topeMovimientoPesos()
    for (const f of guardado.filas) {
      if (Number(f.monto) > topeFila) throw new EntradaInvalida(`El monto supera el tope de ${formatoPesos(topeFila)} por movimiento.`)
    }
    if (resumirLote(guardado.filas).brutoCentavos > topeLote * 100) {
      throw new EntradaInvalida(`El monto total del lote supera el tope de ${formatoPesos(topeLote)}.`)
    }
    // La cuenta se revalida dentro de la misma transacción que las inserciones.
    if ((await existeCuenta(tx, guardado.cuentaId, false)) === null) throw new NoEncontrado('La cuenta indicada ya no existe.')
    const movimientoIds: string[] = []
    for (const f of guardado.filas) movimientoIds.push(await insertarMovimiento(tx, guardado.cuentaId, f))
    return { filasInsertadas: movimientoIds.length, movimientoIds }
  },
})
