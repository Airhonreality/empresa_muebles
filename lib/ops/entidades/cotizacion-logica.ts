// lib/ops/entidades/cotizacion-logica.ts
// Lógica pura de cotizacion.crear_completa (movida desde lib/asistente/operaciones/cotizacion-completa.ts en M2,
// sin cambios de contenido). Única implementación: el asistente anterior la reexporta mientras exista.
// Toda lectura y escritura entra por puertos (LecturaCotizacion / EscrituraCotizacion); la operación nueva
// (entidades/cotizacion.ts) los implementa con la conexión de ctx (lectura) y tx (escritura).
//
// Reglas que impone el SERVIDOR, no el modelo:
// - Cliente: existente, con id obtenido de clientes.buscar en el turno. No hay cliente nuevo aquí (S-6).
// - Productos: id obtenido de catalogo.productos_buscar en el turno. El precio sale del catálogo al
//   confirmar; cualquier precio que envíe el modelo se descarta (el esquema no lo conoce).
// - Código COT-AAAA-MM-DD-NN generado aquí (cuenta las del día dentro de la transacción).
// - Totales: calcularTotalesCotizacion. Mano de obra = jornadas × tarifa por rol (misma fórmula que los totales
//   de la cotización, lib/propuesta/mano-obra). Costos, imprevistos, descuento y ajuste = 0 en una cotización nueva.
// - Revalidación: si el total recalculado al confirmar no coincide con el del resumen, no se escribe y se
//   lanza ErrorRevalidacion con el total nuevo.
import { z } from 'zod'
import { calcularTotalLinea, calcularTotalesCotizacion, type TotalesCotizacion } from '../dinero'
import { generarCodigoCotizacion, prefijoCodigoFecha } from '../../data/codigos-cotizacion'
import { TIPOS_ESPACIO } from '../../catalogos/tipos-espacio'
import { jornadasSchema } from '../../validacion/cotizador'
import { montosManoObra, sumarMontosManoObra, type MontosManoObra } from '../../propuesta/mano-obra'
import type { TarifasConErrores } from '../../cotizador/tarifas'

/** Mismo default que la columna proyectos.porcentaje_iva. */
export const PORCENTAJE_IVA = 19

export class ErrorCotizacion extends Error {
  constructor(mensaje: string) {
    super(mensaje)
    this.name = 'ErrorCotizacion'
  }
}

// ── Entrada ────────────────────────────────────────────────────────

/** Cantidad positiva con hasta 2 decimales, como texto (lo que guarda la base). */
const cantidad = z
  .string()
  .regex(/^\d{1,6}(\.\d{1,2})?$/, 'cantidad inválida (número con hasta 2 decimales)')
  .refine((v) => Number(v) > 0, 'la cantidad debe ser mayor que cero')

const esquemaItem = z.object({
  productoId: z.uuid('productoId debe ser un identificador válido'),
  cantidad,
})

const esquemaEspacio = z.object({
  tipoEspacio: z.enum(TIPOS_ESPACIO.map((t) => t.codigo) as [string, ...string[]], { error: 'tipoEspacio no es un tipo de espacio válido' }),
  nombre: z.string().trim().min(1, 'el nombre del espacio no puede estar vacío').max(80),
  items: z.array(esquemaItem).min(1, 'cada espacio necesita al menos un ítem').max(60),
  /** Jornadas de mano de obra del espacio. Si no se indican, quedan en 0 (igual que ficha.espacio_crear). */
  jornadas: jornadasSchema
    .optional()
    .describe('Jornadas de mano de obra del espacio: desarrollo técnico, ensamblaje en taller e instalación en obra. Números con hasta 2 decimales, como texto. Sin indicarlas quedan en 0.'),
})

/** Jornadas tal como las guarda la base (texto decimal), igual que `jornadasSchema`. */
export type JornadasEspacioTexto = z.infer<typeof jornadasSchema>

/**
 * Entrada del modelo. z.object sin `strict`: un campo de precio que envíe el modelo se DESCARTA
 * (no llega a la base). No hay descuento ni precio libre.
 */
export const esquemaCotizacionCompleta = z.object({
  clienteId: z.uuid('clienteId debe ser un identificador válido'),
  nombreProyecto: z.string().trim().min(1, 'el nombre del proyecto no puede estar vacío').max(120),
  direccionObra: z.string().trim().min(1).max(300).optional(),
  espacios: z.array(esquemaEspacio).min(1, 'la cotización necesita al menos un espacio').max(20),
  aplicaIva: z.boolean().optional(),
})

export type EntradaCotizacionCompleta = z.infer<typeof esquemaCotizacionCompleta>

// ── Puertos ────────────────────────────────────────────────────────

export interface LecturaCotizacion {
  /** Nombre del cliente existente, o null si no existe. */
  clienteNombre(id: string): Promise<string | null>
  /** Producto de catálogo, o null si no existe. */
  productoCatalogo(id: string): Promise<{ precioPublico: string | null; anulado: boolean } | null>
  /** Tarifas por hora de la base, con los errores si un valor guardado no se puede leer. */
  tarifasManoObra(): Promise<TarifasConErrores>
}

export interface FilaProyecto {
  codigo: string
  clienteId: string
  nombreProyecto: string
  direccionObra: string | null
  descuentoComercial: string
  aplicaIva: boolean
  porcentajeIva: string
}

export interface FilaEspacio {
  proyectoId: string
  nombreEspacio: string
  tipoEspacio: string
  orden: number
  jornadas: JornadasEspacioTexto
}

export interface FilaItem {
  varianteId: string
  catalogoId: string
  cantidad: string
  precioUnitario: string
  totalLinea: string
}

/** Operaciones dentro de la transacción. Todas usan la MISMA conexión (tx). */
export interface EscrituraCotizacion extends LecturaCotizacion {
  /** Cotizaciones cuyo código empieza por el prefijo (para la secuencia del día). */
  cotizacionesDelDia(prefijo: string): Promise<number>
  proyectoInsertar(fila: FilaProyecto): Promise<string>
  espacioInsertar(fila: FilaEspacio): Promise<string>
  itemInsertar(fila: FilaItem): Promise<string>
}

/** Ejecuta `fn` dentro de UNA transacción: si `fn` lanza, no queda ninguna escritura. */
export type EjecutorTransaccion = <T>(fn: (tx: EscrituraCotizacion) => Promise<T>) => Promise<T>

// ── Plan (lectura + cálculo, sin escrituras) ───────────────────────

export interface ItemPlan {
  catalogoId: string
  cantidad: string
  precioUnitario: string
  totalLinea: number
}

export interface PlanCotizacion {
  cliente: { id: string; nombre: string }
  proyecto: Omit<FilaProyecto, 'codigo' | 'clienteId'>
  espacios: Array<{ tipoEspacio: string; nombre: string; items: ItemPlan[]; jornadas: JornadasEspacioTexto; manoObra: MontosManoObra }>
  totales: TotalesCotizacion
  resumen: string
}

/** Etiqueta del subtotal de materiales en el resumen y en las respuestas del asistente. */
export const ETIQUETA_SUBTOTAL_MATERIALES = 'Subtotal materiales (sin mano de obra)'

export function formatoPesos(n: number): string {
  return `$ ${Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`
}

/**
 * Valida el cliente y los productos, resuelve precios y calcula totales. Solo LEE (usa `lectura`).
 * Se usa al preparar (resumen) y, dentro de la transacción, al confirmar (precios vigentes).
 */
export async function planificarCotizacion(entrada: EntradaCotizacionCompleta, lectura: LecturaCotizacion): Promise<PlanCotizacion> {
  const nombreCliente = await lectura.clienteNombre(entrada.clienteId)
  if (nombreCliente === null) throw new ErrorCotizacion('El cliente indicado no existe.')
  const cliente = { id: entrada.clienteId, nombre: nombreCliente }

  // Antes de sumar nada: si un valor de tarifa guardado no se puede leer, no se crea una cotización con
  // mano de obra mal calculada. (Una fila de tarifa ausente usa el valor por defecto, como en los totales.)
  const tarifas = await lectura.tarifasManoObra()
  if (tarifas.errores.length > 0) {
    throw new ErrorCotizacion(`No se puede calcular la mano de obra: ${tarifas.errores.join('; ')}. Corrige la tarifa en parámetros y vuelve a intentarlo.`)
  }

  let materiales = 0
  const espacios: PlanCotizacion['espacios'] = []
  const manoObraPorEspacio: MontosManoObra[] = []
  for (const esp of entrada.espacios) {
    const items: ItemPlan[] = []
    for (const it of esp.items) {
      // El precio manda el catálogo. No hay otra fuente de precio en este módulo.
      const producto = await lectura.productoCatalogo(it.productoId)
      if (!producto || producto.anulado) throw new ErrorCotizacion(`Producto de catálogo no disponible: ${it.productoId}`)
      if (producto.precioPublico === null) throw new ErrorCotizacion(`El producto ${it.productoId} no tiene precio público.`)
      const precioUnitario = producto.precioPublico
      const totalLinea = calcularTotalLinea(it.cantidad, precioUnitario)
      materiales += totalLinea
      items.push({ catalogoId: it.productoId, cantidad: it.cantidad, precioUnitario, totalLinea })
    }
    const jornadas: JornadasEspacioTexto = esp.jornadas ?? {
      jornadasDesarrolloTecnico: '0',
      jornadasEnsamblajeTaller: '0',
      jornadasInstalacionObra: '0',
    }
    const montosEspacio = montosManoObra(
      { dev: jornadas.jornadasDesarrolloTecnico, ens: jornadas.jornadasEnsamblajeTaller, inst: jornadas.jornadasInstalacionObra },
      tarifas,
    )
    manoObraPorEspacio.push(montosEspacio)
    espacios.push({ tipoEspacio: esp.tipoEspacio, nombre: esp.nombre, items, jornadas, manoObra: montosEspacio })
  }

  const aplicaIva = entrada.aplicaIva === true
  const manoObra = sumarMontosManoObra(manoObraPorEspacio).total
  const totales = calcularTotalesCotizacion({
    materiales,
    manoObra,
    costosOperativos: 0,
    imprevistos: 0,
    descuento: 0,
    ajuste: 0,
    aplicaIva,
    porcentajeIva: PORCENTAJE_IVA,
  })

  const numItems = espacios.reduce((n, e) => n + e.items.length, 0)
  const partes = [
    `Cotización "${entrada.nombreProyecto}" para ${cliente.nombre}.`,
    `Espacios (${espacios.length}): ${espacios.map((e) => e.nombre).join(', ')}.`,
    `Ítems: ${numItems}.`,
    aplicaIva
      ? `${ETIQUETA_SUBTOTAL_MATERIALES} ${formatoPesos(totales.subtotal)}, IVA ${PORCENTAJE_IVA}% ${formatoPesos(totales.iva)}, valor con IVA ${formatoPesos(totales.total)}.`
      : `${ETIQUETA_SUBTOTAL_MATERIALES} ${formatoPesos(totales.subtotal)} (sin IVA).`,
    `Mano de obra ${formatoPesos(manoObra)}. Costos operativos, imprevistos, descuento y ajuste en cero (valores de una cotización nueva).`,
  ]

  return {
    cliente,
    proyecto: {
      nombreProyecto: entrada.nombreProyecto,
      direccionObra: entrada.direccionObra ?? null,
      descuentoComercial: '0',
      aplicaIva,
      porcentajeIva: String(PORCENTAJE_IVA),
    },
    espacios,
    totales,
    resumen: partes.join(' '),
  }
}

// ── Escritura (dentro de la transacción) ───────────────────────────

export interface ResultadoCotizacionCreada {
  proyectoId: string
  codigo: string
  clienteId: string
  espacioIds: string[]
  totalItems: number
  totales: TotalesCotizacion
}

/** Escribe un plan ya calculado. Debe llamarse con el `tx` de la misma transacción. */
export async function persistirCotizacion(plan: PlanCotizacion, tx: EscrituraCotizacion, ahora: Date): Promise<ResultadoCotizacionCreada> {
  const existentes = await tx.cotizacionesDelDia(prefijoCodigoFecha(ahora))
  const codigo = generarCodigoCotizacion(ahora, existentes + 1)
  const proyectoId = await tx.proyectoInsertar({ codigo, clienteId: plan.cliente.id, ...plan.proyecto })

  const espacioIds: string[] = []
  let totalItems = 0
  for (const [orden, esp] of plan.espacios.entries()) {
    const espacioId = await tx.espacioInsertar({
      proyectoId,
      nombreEspacio: esp.nombre,
      tipoEspacio: esp.tipoEspacio,
      orden,
      jornadas: esp.jornadas,
    })
    espacioIds.push(espacioId)
    for (const it of esp.items) {
      await tx.itemInsertar({
        varianteId: espacioId,
        catalogoId: it.catalogoId,
        cantidad: it.cantidad,
        precioUnitario: it.precioUnitario,
        totalLinea: String(it.totalLinea),
      })
      totalItems++
    }
  }
  return { proyectoId, codigo, clienteId: plan.cliente.id, espacioIds, totalItems, totales: plan.totales }
}

