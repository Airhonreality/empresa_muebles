// Pruebas de componente de MoneyInput (formato colombiano, pesos enteros). Sin servidor ni base de datos.
// Correr: npx playwright test -c playwright-ct.config.ts money-input
// Contrato (t-195): COP son pesos enteros. "1.250.000" se emite como "1250000". Los centavos se rechazan con motivo.
import { test, expect } from '@playwright/experimental-ct-react'
import { MoneyInputHarness } from './harness/money-input-harness'

test('escribir 1.250.000 y salir del campo emite 1250000', async ({ mount, page }) => {
  await mount(<MoneyInputHarness />)
  const campo = page.getByLabel('Monto')
  await campo.click()
  await campo.fill('1.250.000')
  await campo.press('Enter')
  await expect(page.getByTestId('enviado')).toHaveText('1250000')
})

test('centavos 1.250.000,50 no se emiten y muestran el motivo', async ({ mount, page }) => {
  await mount(<MoneyInputHarness valorInicial="250000" />)
  const campo = page.getByLabel('Monto')
  await campo.click()
  await campo.fill('1.250.000,50')
  await campo.press('Enter')
  await expect(page.getByTestId('enviado')).toHaveText('250000')
  await expect(page.getByRole('alert')).toContainText('pesos enteros')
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
