// Pruebas de componente de la fila de ítem del cotizador en vista móvil (FilaItemContrato real).
// Viewport 390x844 con isMobile y hasTouch. Sin servidor ni base de datos.
// Correr: npx playwright test -c playwright-ct.config.ts fila-item-movil
import { test, expect } from '@playwright/experimental-ct-react'
import { FilaItemHarness } from './harness/fila-item-harness'

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })

test('tocar la cantidad la enfoca, acepta escritura y el cambio se propaga', async ({ mount, page }) => {
  await mount(<FilaItemHarness />)
  const campo = page.getByRole('textbox', { name: /^Cantidad/ })
  await campo.tap()
  await expect(campo).toBeFocused()
  await page.keyboard.press('Control+A')
  await page.keyboard.type('2,5')
  await expect(campo).toHaveValue('2,5')
  // Salir del campo (toque fuera) confirma el valor hacia el orquestador.
  await page.getByRole('button', { name: 'fuera' }).tap()
  await expect
    .poll(async () => Number((await page.getByTestId('cantidad-emitida').textContent())?.replace(',', '.')))
    .toBe(2.5)
})

test('el input de cantidad y los botones -/+ miden al menos 44px de alto', async ({ mount, page }) => {
  await mount(<FilaItemHarness />)
  const campo = page.getByRole('textbox', { name: /^Cantidad/ })
  const menos = page.getByRole('button', { name: /^Disminuir cantidad/ })
  const mas = page.getByRole('button', { name: /^Aumentar cantidad/ })
  const cajaCampo = await campo.boundingBox()
  const cajaMenos = await menos.boundingBox()
  const cajaMas = await mas.boundingBox()
  console.log('MEDIDAS input', JSON.stringify(cajaCampo), 'menos', JSON.stringify(cajaMenos), 'mas', JSON.stringify(cajaMas))
  expect(cajaCampo!.height).toBeGreaterThanOrEqual(44)
  expect(cajaMenos!.height).toBeGreaterThanOrEqual(44)
  expect(cajaMas!.height).toBeGreaterThanOrEqual(44)
})

test('el input de cantidad tiene ancho util (no aplastado por la cuadricula)', async ({ mount, page }) => {
  await mount(<FilaItemHarness />)
  const campo = page.getByRole('textbox', { name: /^Cantidad/ })
  const caja = await campo.boundingBox()
  console.log('ANCHO input cantidad', caja?.width)
  expect(caja!.width).toBeGreaterThanOrEqual(56)
})

test('el tamano de fuente del input de cantidad es de al menos 16px (sin zoom en iOS)', async ({ mount, page }) => {
  await mount(<FilaItemHarness />)
  const campo = page.getByRole('textbox', { name: /^Cantidad/ })
  const fuente = await campo.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))
  console.log('FUENTE input cantidad', fuente)
  expect(fuente).toBeGreaterThanOrEqual(16)
})
