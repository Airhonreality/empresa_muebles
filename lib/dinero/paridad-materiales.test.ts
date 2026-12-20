// Paridad de la regla "total de materiales" y de la numeración de cotizaciones. Sin DB, sin React.
// Ejecutar: DATABASE_URL='postgres://test:test@localhost:5432/no_connect_placeholder' npx tsx lib/dinero/paridad-materiales.test.ts
//
// Qué documenta este archivo:
// - La regla base (D5) es lib/dinero/materiales.ts: solo espacios activa=true, ítems anulado=false y
//   esReferencial=false. Ficha, cotizador y presentación la importan; esta prueba usa la función REAL.
// - El MCP (lib/ops/entidades/cotizacion.ts) aplica el mismo WHERE en SQL; no se puede importar en una prueba
//   pura (abre conexión a BD). Esa equivalencia la cubre lib/db/__pruebas__ en Postgres efímero.
// - La presentación pública oculta espacios con visibleEnPropuestaPublica=false: es intencional y se prueba
//   como filtro encima de la regla base.
// - La numeración COT-AAAA-MM-DD-NN: formato, relleno sin truncar, y que el conteo vive FUERA de la
//   función pura (persistirCotizacion recibe el conteo del día desde el puerto `tx`).
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { generarSlides } from '../data/presentacion'
import { subtotalMaterialesDeEspacios, type EspacioMaterial } from './materiales'
import { generarCodigoCotizacion, prefijoCodigoFecha } from '../data/codigos-cotizacion'
import {
  persistirCotizacion,
  type EscrituraCotizacion,
  type PlanCotizacion,
} from '../ops/entidades/cotizacion-logica'
import type { Proyecto, Cliente, EspacioVariante, ItemVariante } from '../data/contracts'

// ── Datos de prueba ────────────────────────────────────────────────────

interface EspacioMin { id: string; activa: boolean; visibleEnPropuestaPublica: boolean; orden: number }
interface ItemMin { id: string; varianteId: string; totalLinea: string; anulado: boolean; esReferencial: boolean }

function espacio(id: string, extra: Partial<EspacioMin> = {}): EspacioMin {
  return { id, activa: true, visibleEnPropuestaPublica: true, orden: 0, ...extra }
}
function item(id: string, varianteId: string, totalLinea: string, extra: Partial<ItemMin> = {}): ItemMin {
  return { id, varianteId, totalLinea, anulado: false, esReferencial: false, ...extra }
}

// ── Las reglas de "materiales" ─────────────────────────────────────────
// Desde D5 (docs/mision_fase2.md) la regla vive en UNA función pura (lib/dinero/materiales.ts). La ficha
// y la presentación llaman a esa misma función; la presentación añade solo su filtro de visibilidad pública.

function porEspacios(espacios: EspacioMin[], items: ItemMin[]): EspacioMaterial[] {
  return espacios.map((e) => ({ activa: e.activa, items: items.filter((i) => i.varianteId === e.id) }))
}

/** Regla base real (ficha, cotizador y MCP usan esta función). El MCP además filtra en SQL con el mismo WHERE. */
function materialesCanonico(espacios: EspacioMin[], items: ItemMin[]): number {
  return subtotalMaterialesDeEspacios(porEspacios(espacios, items))
}

/** Presentación comercial: generarSlides real (filtro de visibilidad público) y suma de subtotales `espacio_items`. */
function materialesPresentacion(espacios: EspacioMin[], items: ItemMin[]): number {
  const proyecto = { id: 'p1', nombreProyecto: 'Prueba' } as unknown as Proyecto
  const espaciosTipados = espacios.map((e) => ({
    id: e.id, proyectoId: 'p1', nombreEspacio: e.id, nombreVariante: 'Inicial', tipoEspacio: null,
    descripcion: null, activa: e.activa, visibleEnPropuestaPublica: e.visibleEnPropuestaPublica,
    orden: e.orden, fotosEspacio: [], fotosDisenio: [], fotosReferencia: [], plantillaEspacioId: null,
    jornadasDesarrolloTecnico: '0', jornadasEnsamblajeTaller: '0', jornadasInstalacionObra: '0',
  })) as unknown as EspacioVariante[]
  const itemsTipados = items.map((i) => ({
    id: i.id, varianteId: i.varianteId, catalogoId: null, nombrePersonalizado: null, cantidad: '1',
    precioUnitario: i.totalLinea, totalLinea: i.totalLinea, anulado: i.anulado, esReferencial: i.esReferencial,
  })) as unknown as ItemVariante[]
  const slides = generarSlides(proyecto, null as Cliente | null, espaciosTipados, itemsTipados, [])
  return slides.reduce((acc, s) => {
    if (s.tipo !== 'espacio_items') return acc
    return acc + Number(s.subtotal.replace(/\D/g, ''))
  }, 0)
}

// ── Casos ──────────────────────────────────────────────────────────────

test('caso base: espacio activo, ítems vigentes -> ficha y presentación coinciden', () => {
  const esp = [espacio('A')]
  const its = [item('1', 'A', '1000000'), item('2', 'A', '250000')]
  assert.equal(materialesCanonico(esp, its), 1250000)
  assert.equal(materialesPresentacion(esp, its), 1250000)
})

test('espacio inactivo con ítems -> se excluye en la regla base y en la presentación', () => {
  const esp = [espacio('A'), espacio('B', { activa: false })]
  const its = [item('1', 'A', '100000'), item('2', 'B', '900000')]
  assert.equal(materialesCanonico(esp, its), 100000)
  assert.equal(materialesPresentacion(esp, its), 100000)
})

test('ítem anulado -> ficha, regla base y presentación excluyen (antes la ficha lo sumaba)', () => {
  const esp = [espacio('A')]
  const its = [item('1', 'A', '100000'), item('2', 'A', '40000', { anulado: true })]
  assert.equal(materialesCanonico(esp, its), 100000)
  assert.equal(materialesPresentacion(esp, its), 100000)
})

test('ítem referencial -> las tres superficies excluyen', () => {
  const esp = [espacio('A')]
  const its = [item('1', 'A', '100000'), item('2', 'A', '75000', { esReferencial: true })]
  assert.equal(materialesCanonico(esp, its), 100000)
  assert.equal(materialesPresentacion(esp, its), 100000)
})

test('espacio activo oculto en propuesta pública -> la regla base lo incluye; la presentación lo oculta a propósito', () => {
  const esp = [espacio('A'), espacio('B', { visibleEnPropuestaPublica: false })]
  const its = [item('1', 'A', '100000'), item('2', 'B', '300000')]
  // La ficha y el MCP ven el proyecto completo (regla base).
  assert.equal(materialesCanonico(esp, its), 400000)
  // La presentación pública solo muestra lo visible: es un filtro encima de la regla base, no una divergencia.
  const visibles = esp.filter((e) => e.visibleEnPropuestaPublica)
  assert.equal(materialesPresentacion(esp, its), materialesCanonico(visibles, its))
  assert.equal(materialesPresentacion(esp, its), 100000)
})

test('redondeo: la presentación y la regla base redondean igual (a pesos, half-up)', () => {
  const esp = [espacio('A')]
  const its = [item('1', 'A', '1000.4'), item('2', 'A', '1000.4')]
  assert.equal(materialesCanonico(esp, its), 2001)
  assert.equal(materialesPresentacion(esp, its), 2001)
})

// ── Numeración de cotizaciones ─────────────────────────────────────────

const FORMATO = /^COT-\d{4}-\d{2}-\d{2}-\d{3,}$/

test('prefijoCodigoFecha y generarCodigoCotizacion: formato COT-AAAA-MM-DD-NN con fecha local', () => {
  const fecha = new Date(2026, 11, 17, 10, 30) // 17-dic-2026, hora local
  assert.equal(prefijoCodigoFecha(fecha), 'COT-2026-12-17')
  assert.equal(generarCodigoCotizacion(fecha, 1), 'COT-2026-12-17-001')
  assert.equal(generarCodigoCotizacion(fecha, 9), 'COT-2026-12-17-009')
  assert.match(generarCodigoCotizacion(fecha, 42), FORMATO)
})

test('secuencia de tres dígitos no se trunca (100 -> 100, no 10)', () => {
  const fecha = new Date(2026, 7, 15)
  assert.equal(generarCodigoCotizacion(fecha, 100), 'COT-2026-08-15-100')
  assert.equal(generarCodigoCotizacion(fecha, 0), 'COT-2026-08-15-001') // secuencia mínima 1
})

function fakeTx(delDia: number, guardados: string[]): EscrituraCotizacion {
  let n = 0
  return {
    clienteNombre: async () => 'Cliente',
    productoCatalogo: async () => null,
    tarifasManoObra: async () => ({ tarifaDev: 0, tarifaAssembly: 0, tarifaInstall: 0, errores: [] }),
    cotizacionesDelDia: async () => delDia,
    proyectoInsertar: async (fila) => { guardados.push(fila.codigo); return `proy-${++n}` },
    espacioInsertar: async () => `esp-${++n}`,
    itemInsertar: async () => `it-${++n}`,
  }
}

test('mismo conteo del día -> mismo código en dos llamadas; el conteo viene del puerto tx', async () => {
  const plan = {
    cliente: { id: 'c1', nombre: 'Cliente' },
    proyecto: { nombreProyecto: 'P', direccionObra: null, descuentoComercial: '0', aplicaIva: false, porcentajeIva: '19' },
    espacios: [],
    totales: { subtotal: 0, iva: 0, total: 0 },
    resumen: '',
  } as unknown as PlanCotizacion
  const ahora = new Date(2026, 11, 17, 9, 0)
  const guardados: string[] = []
  const r1 = await persistirCotizacion(plan, fakeTx(2, guardados), ahora)
  const r2 = await persistirCotizacion(plan, fakeTx(2, guardados), ahora)
  assert.equal(r1.codigo, 'COT-2026-12-17-003')
  assert.equal(r2.codigo, r1.codigo)
  // Con otro conteo (5 ya existentes) cambia la secuencia: el conteo es entrada, no lo calcula la función.
  const r3 = await persistirCotizacion(plan, fakeTx(5, guardados), ahora)
  assert.equal(r3.codigo, 'COT-2026-12-17-006')
  assert.match(r1.codigo, FORMATO)
})
