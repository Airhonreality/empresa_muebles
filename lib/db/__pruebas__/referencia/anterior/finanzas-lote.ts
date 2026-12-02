// SOLO PRUEBAS (DX-04). Copia SIN cambios de lógica de lib/asistente/ops/ en el commit 5aec9fe. Se usa para ejecutar la versión anterior contra la base efímera.
// lib/asistente/ops/finanzas-lote.ts
// Operación finanzas.lote_movimientos (t-200): registra de una vez 1 a 200 movimientos (entradas y
// salidas) en UNA cuenta. Escritura en dos fases, como el resto del registro:
//   preparar  valida cada fila, detecta duplicados (dentro del lote y contra la base), suma y arma el
//             resumen. No escribe nada. Si una fila falla, se rechaza el lote completo y se listan las filas.
//   confirmar revalida la cuenta y el permiso, e inserta TODAS las filas en una sola transacción.
//             Un fallo en cualquier fila revierte el lote entero. La idempotencia la da confirmarPropuesta
//             (transición pendiente -> ejecutada condicionada al estado).
// Fuera de esta versión: proyecto, proveedor, cuentas múltiples en un lote y subida de archivos.
import { z } from 'zod'
import { movimientoManualSchema } from '../../../../validacion/finanzas'
import { NoAutorizadoError } from '../../../../auth/errors'
import type { DefinicionEscritura } from './herramientas'
import { tienePermiso } from './herramientas'
import { formatoPesos } from '../../../../ops/entidades/cotizacion-logica'
import { topeMovimientoPesos, type DatosMovimiento, type FilaCuenta, type PuertoFinanzas } from './finanzas'

export const MAX_FILAS_LOTE = 200
export const VARIABLE_TOPE_LOTE = 'ASISTENTE_TOPE_LOTE_PESOS'

/**
 * Tope del monto total del lote (pesos enteros). SIN valor por defecto: si falta o no es un entero
 * positivo, la operación se rechaza con un mensaje claro. Se lee al usar, no al cargar el módulo.
 */
export function topeLotePesos(entorno: Record<string, string | undefined> = process.env): number {
  const crudo = entorno[VARIABLE_TOPE_LOTE]
  if (crudo === undefined || crudo.trim() === '') {
    throw new Error(
      `Falta la variable ${VARIABLE_TOPE_LOTE} (tope del monto total de un lote, en pesos). ` +
        'No se preparan lotes de movimientos hasta configurarla.',
    )
  }
  const n = Number(crudo)
  if (!Number.isInteger(n) || n <= 0) {
    throw new Error(`${VARIABLE_TOPE_LOTE} debe ser un entero positivo (pesos). No se preparan lotes hasta corregirla.`)
  }
  return n
}

// ── Entrada ────────────────────────────────────────────────────────

/**
 * Forma de cada fila. El esquema del lote la deja abierta (looseObject) para que el rechazo llegue
 * con el número de fila; la validación real de cada fila está en validarFilas().
 */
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

/** Forma guardada en la propuesta (ya validada al preparar). */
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
function diaSiguiente(fecha: string): string {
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
  return gruposRepetidos(claves).map(
    (g) => `Filas ${listaFilas(g)} son duplicadas dentro del lote (misma fecha, tipo, monto y descripción).`,
  )
}

/** Un movimiento que ya existe en la cuenta con la misma fecha, tipo y monto (lectura inyectada). */
export interface MovimientoExistente {
  fecha: string
  tipo: 'entrada' | 'salida'
  monto: string
}

/** Repositorio de lectura para la detección de duplicados contra la base. */
export interface RepositorioMovimientosLote {
  /** Movimientos de la cuenta cuya fecha está en `fechas` (no anulados). */
  existentes(cuentaId: string, fechas: readonly string[]): Promise<MovimientoExistente[]>
}

/** Filas del lote que pueden ya estar cargadas: misma cuenta, fecha, tipo y monto. */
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

/** Error de preparación con la lista de problemas (una línea por fila o grupo). */
export class ErrorLote extends Error {
  readonly lineas: string[]
  constructor(lineas: string[]) {
    super(`El lote no se preparó. Corrige estas filas y vuelve a preparar:\n${lineas.map((l) => `- ${l}`).join('\n')}`)
    this.name = 'ErrorLote'
    this.lineas = lineas
  }
}

// ── Puertos y operación ────────────────────────────────────────────

/** Cuenta y movimientos dentro de la transacción de confirmación. */
export interface TxLote {
  cuentaPorId(id: string): Promise<FilaCuenta | null>
  /** Inserta el movimiento y ajusta el saldo de la cuenta (misma regla que el alta manual). Devuelve el id. */
  insertarMovimiento(datos: DatosMovimiento): Promise<string>
}

export type EjecutorTransaccionLote = <T>(fn: (tx: TxLote) => Promise<T>) => Promise<T>

export interface DepsFinanzasLote {
  puerto: PuertoFinanzas
  repo: RepositorioMovimientosLote
  transaccion: EjecutorTransaccionLote
  ahora: () => Date
}

export interface ResultadoLote {
  filasInsertadas: number
  movimientoIds: string[]
}

export function operacionFinanzasLote(deps: DepsFinanzasLote): DefinicionEscritura<typeof esquemaLote> {
  const def: DefinicionEscritura<typeof esquemaLote> = {
    nombre: 'finanzas.lote_movimientos',
    dominio: 'finanzas',
    operacion: 'lote_movimientos',
    descripcion:
      'Registra un lote de 1 a 200 movimientos (entradas y salidas) en UNA cuenta (cuentaId de finanzas.cuentas). ' +
      'Cada fila es un objeto con: fecha (AAAA-MM-DD, no futura más de 1 día), tipo ("entrada" o "salida"), ' +
      'descripcion (1-200 caracteres), monto (texto con punto decimal, pesos enteros, p. ej. "1250000"; sin comas, ' +
      'separadores de miles ni signo) y referencia opcional (1-60 caracteres, p. ej. número de comprobante). ' +
      'Si una fila tiene un error, no se prepara ninguno. Requiere confirmación del empleado.',
    permiso: 'finanzas:escribir',
    canales: ['chat', 'mcp'],
    esEscritura: true,
    esquema: esquemaLote,
    preparar: async (entrada, _usuario, ctx) => {
      ctx.procedencia.exigir('cuenta', entrada.cuentaId, 'cuenta financiera')
      const topeLote = topeLotePesos()
      const topeFila = topeMovimientoPesos()
      const cuenta = await deps.puerto.cuentaPorId(entrada.cuentaId)
      if (!cuenta) throw new Error('La cuenta indicada no existe.')

      // 1. Cada fila. Si alguna falla, no hay lote: se listan todas.
      const fechaLimite = diaSiguiente(fechaBogota(deps.ahora()))
      const { validas, problemas: problemasFila } = validarFilas(entrada.filas, { fechaLimite, topeFila })
      if (problemasFila.length > 0) {
        throw new ErrorLote(problemasFila.map((p) => `Fila ${p.fila}: ${p.motivo}`))
      }
      // Números de fila originales de las filas válidas (aquí todas lo son, en orden).
      const numeros = validas.map((_, i) => i + 1)

      // 2. Duplicados dentro del lote.
      const dentro = lineasDuplicadosEnLote(validas, numeros)
      if (dentro.length > 0) throw new ErrorLote(dentro)

      // 3. Duplicados contra la base: misma cuenta, fecha, tipo y monto.
      const fechas = [...new Set(validas.map((f) => f.fecha))]
      const existentes = await deps.repo.existentes(entrada.cuentaId, fechas)
      const contraBase = problemasContraBase(validas, numeros, existentes)
      if (contraBase.length > 0) throw new ErrorLote(contraBase.map((p) => `Fila ${p.fila}: ${p.motivo}`))

      // 4. Totales y tope del lote.
      const resumen = resumirLote(validas)
      if (resumen.brutoCentavos > topeLote * 100) {
        throw new Error(
          `El monto total del lote (${formatoPesos(resumen.brutoCentavos / 100)}) supera el tope de ${formatoPesos(topeLote)} por lote.`,
        )
      }

      // 5. Resumen legible para la propuesta.
      const pesos = (c: number) => formatoPesos(c / 100)
      const texto =
        `Lote de ${resumen.filas} movimientos en "${cuenta.nombre}": ` +
        `entradas ${resumen.entradas.cantidad} por ${pesos(resumen.entradas.centavos)}; ` +
        `salidas ${resumen.salidas.cantidad} por ${pesos(resumen.salidas.centavos)}; ` +
        `neto ${pesos(resumen.netoCentavos)}.`
      return { resumen: texto, datos: { cuentaId: entrada.cuentaId, filas: validas } }
    },
    confirmar: async (datos, usuario) => {
      const guardado = esquemaGuardado.parse(datos)
      // Permiso vigente al confirmar (confirmarPropuesta ya lo comprueba; aquí se revalida por seguridad).
      if (!tienePermiso(usuario, def)) throw new NoAutorizadoError(def.permiso)
      // El tope se vuelve a comprobar: pudo cambiar la variable entre preparar y confirmar.
      const topeLote = topeLotePesos()
      const topeFila = topeMovimientoPesos()
      for (const f of guardado.filas) {
        if (Number(f.monto) > topeFila) throw new Error(`El monto supera el tope de ${formatoPesos(topeFila)} por movimiento.`)
      }
      if (resumirLote(guardado.filas).brutoCentavos > topeLote * 100) {
        throw new Error(`El monto total del lote supera el tope de ${formatoPesos(topeLote)}.`)
      }

      const movimientoIds = await deps.transaccion(async (tx) => {
        // La cuenta se revalida dentro de la misma transacción que las inserciones.
        if (!(await tx.cuentaPorId(guardado.cuentaId))) throw new Error('La cuenta indicada ya no existe.')
        const ids: string[] = []
        for (const f of guardado.filas) {
          ids.push(
            await tx.insertarMovimiento({
              cuentaId: guardado.cuentaId,
              tipo: f.tipo,
              monto: f.monto,
              fecha: f.fecha,
              descripcion: componerDescripcion(f),
            }),
          )
        }
        return ids
      })
      const resultado: ResultadoLote = { filasInsertadas: movimientoIds.length, movimientoIds }
      return resultado
    },
  }
  return def
}
