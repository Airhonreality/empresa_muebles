// Equivalencia de subtotal (F5, decisión del plan maestro punto 9): el subtotal de materiales que devuelve
// el asistente debe ser igual, al centavo, al que calcula el cotizador con los mismos ítems.
// El cotizador (app/erp/(modern)/cotizador/[proyectoId]/page.tsx) suma los totalLinea y llama a
// calcularTotalesCotizacion; aquí se reproduce esa llamada con los mismos datos, sin tocar la pantalla.
import assert from 'node:assert/strict'
import { calcularTotalesCotizacion, calcularTotalLinea } from '../../dinero/calculo'
import type { SesionEmpleado } from '../../auth/session'
import { ejecutarHerramienta, Procedencia, type DefinicionAsistente } from '../herramientas'
import { ETIQUETA_SUBTOTAL_MATERIALES } from '../etiquetas'
import { operacionesCotizacion, subtotalMateriales, type DetalleProyecto, type PuertoCotizaciones } from './cotizacion'

const PROY = '44444444-4444-4444-8444-444444444444'
const SESION: SesionEmpleado = { usuarioId: 'u-1', personaId: null, nombre: 'Prueba', email: 'p@prueba.test', rol: 'admin' }

/** Ítems de prueba: [cantidad, precioUnitario]. Incluye cantidad decimal y precio entero. */
const ITEMS: Array<[string, string]> = [
  ['2.5', '10001'], // decimal: 25002.5 -> 25003
  ['3', '4500'], // precio entero, cantidad entera
  ['1.33', '1001'], // decimal: 1331.33 -> 1331
  ['0.75', '999'], // decimal: 749.25 -> 749
]

/** Totales de línea tal como se guardan (calcularTotalLinea, igual que cotizacion-completa.ts). */
const TOTALES_LINEA = ITEMS.map(([c, p]) => calcularTotalLinea(c, p).toString())

/** Lo que hace el cotizador: suma de totalLinea y calcularTotalesCotizacion con mano de obra y resto en cero. */
function subtotalCotizador(totales: string[]): number {
  const materiales = totales.reduce((s, t) => s + Number(t), 0)
  return calcularTotalesCotizacion({
    materiales,
    manoObra: 0,
    costosOperativos: 0,
    imprevistos: 0,
    descuento: 0,
    ajuste: 0,
    aplicaIva: false,
    porcentajeIva: 19,
  }).subtotal
}

function detalleCon(totales: string[]): DetalleProyecto {
  return {
    id: PROY,
    codigo: 'COT-2026-11-29-01',
    nombreProyecto: 'Proyecto de prueba',
    estado: 'cotizado',
    direccionObra: null,
    aplicaIva: false,
    porcentajeIva: '19',
    cliente: { id: '11111111-1111-4111-8111-111111111111', nombre: 'Cliente' },
    espacios: [{
      id: '88888888-8888-4888-8888-888888888888',
      nombre: 'Cocina',
      tipoEspacio: null,
      items: totales.map((t) => ({ productoId: null, nombre: null, cantidad: '1', precioUnitario: '0', totalLinea: t })),
    }],
  }
}

function puertoCon(totales: string[]): PuertoCotizaciones {
  const suma = totales.reduce((s, t) => s + Number(t), 0)
  return {
    async proyectos() {
      return [{ id: PROY, codigo: 'COT-2026-11-29-01', nombreProyecto: 'Proyecto de prueba', estado: 'cotizado', clienteId: null, clienteNombre: 'Cliente', creadoEn: '2026-11-29T00:00:00.000Z' }]
    },
    // La base devuelve la suma cruda por proyecto (sin redondear): el asistente la pasa por la función del cotizador.
    async materialesPorProyecto() { return new Map([[PROY, suma]]) },
    async detalle() { return detalleCon(totales) },
  }
}

async function ejecutar(op: DefinicionAsistente[], nombre: string, entrada: unknown): Promise<Record<string, unknown>> {
  const definicion = op.find((d) => d.nombre === nombre)
  assert.ok(definicion, `falta la operación ${nombre}`)
  return JSON.parse(await ejecutarHerramienta(definicion, entrada, SESION, { procedencia: new Procedencia() }))
}

const casos: Array<[string, () => Promise<void>]> = [
  ['subtotalMateriales coincide con el cotizador para el conjunto fijo (decimales y enteros)', async () => {
    assert.equal(subtotalMateriales(TOTALES_LINEA), subtotalCotizador(TOTALES_LINEA))
  }],
  ['el conjunto de prueba incluye cantidad decimal y precio entero', async () => {
    assert.ok(ITEMS.some(([c]) => c.includes('.')), 'debe haber una cantidad decimal')
    assert.ok(ITEMS.some(([, p]) => /^\d+$/.test(p)), 'debe haber un precio entero')
  }],
  ['cotizacion.consultar devuelve el mismo subtotal que el cotizador, al centavo', async () => {
    const r = await ejecutar(operacionesCotizacion(puertoCon(TOTALES_LINEA)), 'cotizacion.consultar', { id: PROY })
    assert.equal(r[ETIQUETA_SUBTOTAL_MATERIALES], String(subtotalCotizador(TOTALES_LINEA)))
  }],
  ['cotizacion.buscar devuelve el mismo subtotal que el cotizador, al centavo', async () => {
    const r = await ejecutar(operacionesCotizacion(puertoCon(TOTALES_LINEA)), 'cotizacion.buscar', {})
    const fila = (r.resultados as Array<Record<string, unknown>>)[0]
    assert.ok(fila, 'buscar debe devolver el proyecto con materiales')
    assert.equal(fila[ETIQUETA_SUBTOTAL_MATERIALES], String(subtotalCotizador(TOTALES_LINEA)))
  }],
  ['con totales de línea con decimales guardados, consultar y el cotizador redondean igual', async () => {
    const decimales = ['25002.5', '13500', '1331.33', '749.25']
    const r = await ejecutar(operacionesCotizacion(puertoCon(decimales)), 'cotizacion.consultar', { id: PROY })
    assert.equal(r[ETIQUETA_SUBTOTAL_MATERIALES], String(subtotalCotizador(decimales)))
    assert.equal(subtotalCotizador(decimales), 40583) // 40583.08 redondeado a pesos una sola vez
  }],
  ['la etiqueta de materiales no cambia', async () => {
    assert.equal(ETIQUETA_SUBTOTAL_MATERIALES, 'Subtotal materiales (sin mano de obra)')
  }],
]

async function main(): Promise<void> {
  let fallos = 0
  for (const [nombre, fn] of casos) {
    try {
      await fn()
      console.log(`ok - ${nombre}`)
    } catch (err) {
      fallos++
      console.error(`FALLO - ${nombre}:`, err)
    }
  }
  if (fallos > 0) process.exit(1)
  console.log(`${casos.length} casos ok`)
}

void main()
