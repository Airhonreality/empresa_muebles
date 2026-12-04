// DX-02 (b): Configuración del asistente. El bloque de topes tiene dos selectores con los valores
// predefinidos, guarda y recarga con el valor elegido. Limpia la clave topes_movimientos al terminar.
import { test, expect } from '@playwright/test'
import postgres from 'postgres'
import { OPCIONES_TOPE_MOVIMIENTO_PESOS as MOVIMIENTO, OPCIONES_TOPE_LOTE_PESOS as LOTE } from '../../lib/validacion/topes-movimientos'
import { CORREO_DX02, CLAVE_DX02 } from './constantes'

let sql: postgres.Sql

test.beforeAll(() => {
  sql = postgres(process.env.DATABASE_URL!, { prepare: false, max: 1 })
})

test.afterAll(async () => {
  await sql`DELETE FROM configuracion_asistente WHERE clave = 'topes_movimientos'`
  await sql.end()
})

async function abrirConfiguracion(page: import('@playwright/test').Page) {
  await page.getByRole('button', { name: 'Abrir asistente (Ctrl+/)' }).click()
  await page.getByRole('button', { name: 'Configuración', exact: true }).click()
}

async function iniciarSesion(page: import('@playwright/test').Page) {
  await page.goto('/erp/login')
  await page.getByLabel('Email').fill(CORREO_DX02)
  await page.getByLabel('Contraseña').fill(CLAVE_DX02)
  await page.getByRole('button', { name: 'Ingresar' }).click()
  await page.waitForURL((u) => u.pathname.startsWith('/erp') && !u.pathname.startsWith('/erp/login'))
}

// Guardar exige elegir un modelo de la lista del proveedor. En DX-02 esa lista sale de un catálogo local
// (tests/dx02/catalogo-falso.mjs, vía OPENROUTER_CATALOGO_URL_PRUEBA), así que no depende de la red.
test('topes del asistente: dos selectores con los valores predefinidos', async ({ page }) => {
  await iniciarSesion(page)
  await abrirConfiguracion(page)
  const movimiento = page.getByLabel('Tope por movimiento (pesos)')
  const lote = page.getByLabel('Tope por lote (pesos)')
  await expect(movimiento).toBeVisible()

  // Dos selectores con exactamente los valores predefinidos (sin el placeholder).
  const opcionesMovimiento = await movimiento.locator('option').evaluateAll((os) => (os as HTMLOptionElement[]).map((o) => o.value).filter(Boolean))
  const opcionesLote = await lote.locator('option').evaluateAll((os) => (os as HTMLOptionElement[]).map((o) => o.value).filter(Boolean))
  expect(opcionesMovimiento).toEqual(MOVIMIENTO.map(String))
  expect(opcionesLote).toEqual(LOTE.map(String))
})

test.describe('guardado de topes', () => {

test('topes del asistente: guardan y recargan el valor elegido', async ({ page }) => {
  await iniciarSesion(page)
  await abrirConfiguracion(page)
  const movimiento = page.getByLabel('Tope por movimiento (pesos)')
  const lote = page.getByLabel('Tope por lote (pesos)')

  // Espera a que la configuración cargada desde el servidor llegue antes de elegir (si no, la carga la sobrescribe).
  await expect(movimiento).toHaveValue(String(5_000_000))
  await expect(lote).toHaveValue(String(25_000_000))
  // Guarda con un valor elegido.
  const elegidoMovimiento = String(MOVIMIENTO[1])
  const elegidoLote = String(LOTE[1])
  await movimiento.selectOption(elegidoMovimiento)
  await lote.selectOption(elegidoLote)
  await page.getByRole('button', { name: 'Guardar configuración' }).click()
  await expect(page.getByText('Configuración guardada.')).toBeVisible()
  // La escritura llegó a la base (no solo la confirmación en pantalla).
  const [fila] = await sql<{ valor: { movimientoPesos: number; lotePesos: number } }[]>`SELECT valor FROM configuracion_asistente WHERE clave = 'topes_movimientos'`
  expect(fila?.valor).toEqual({ movimientoPesos: MOVIMIENTO[1], lotePesos: LOTE[1] })

  // Recarga y comprueba que el valor persiste.
  await page.reload()
  await abrirConfiguracion(page)
  await expect(page.getByLabel('Tope por movimiento (pesos)')).toHaveValue(elegidoMovimiento)
  await expect(page.getByLabel('Tope por lote (pesos)')).toHaveValue(elegidoLote)
})
})
