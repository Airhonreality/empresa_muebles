// Pruebas de componente de MoneyInput (formato colombiano). Sin servidor ni base de datos.
// Correr: npx playwright test -c playwright-ct.config.ts money-input
// Contrato: "1.250.000,50" se guarda y envía como "1250000.50" (punto decimal, sin miles).
import { test, expect } from '@playwright/experimental-ct-react'
import { MoneyInputHarness } from './harness/money-input-harness'

test('escribir 1.250.000,50 y salir del campo emite 1250000.50', async ({ mount, page }) => {
  await mount(<MoneyInputHarness />)
  const campo = page.getByLabel('Monto')
  await campo.click()
  await campo.fill('1.250.000,50')
  await campo.press('Enter')
  await expect(page.getByTestId('enviado')).toHaveText('1250000.50')
})

test('entrada con punto decimal 1250000.50 emite el mismo valor', async ({ mount, page }) => {
  await mount(<MoneyInputHarness />)
  const campo = page.getByLabel('Monto')
  await campo.click()
  await campo.fill('1250000.50')
  await campo.press('Enter')
  await expect(page.getByTestId('enviado')).toHaveText('1250000.50')
})

test('texto inválido no se emite y muestra el motivo', async ({ mount, page }) => {
  await mount(<MoneyInputHarness valorInicial="250000" />)
  const campo = page.getByLabel('Monto')
  await campo.click()
  await campo.fill('1.250,500')
  await campo.press('Enter')
  await expect(page.getByTestId('enviado')).toHaveText('250000')
  await expect(page.getByRole('alert')).toContainText('decimales')
})
