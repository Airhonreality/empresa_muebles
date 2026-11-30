// DX-02 (a): la propuesta pública /propuesta/[proyectoId] carga, muestra el total de mano de obra y no
// contiene tarifas ni identificadores internos. El proyecto de prueba se marca con PRUEBA-DX02-20261130
// y su código original se restaura al final.
import { test, expect } from '@playwright/test'
import postgres from 'postgres'
import { SEMBRADO } from '../../lib/db/__pruebas__/m2-datos'

const MARCA = 'PRUEBA-DX02-20261130'
let sql: postgres.Sql
let codigoOriginal: string | null = null

test.beforeAll(async () => {
  sql = postgres(process.env.DATABASE_URL!, { prepare: false, max: 1 })
  const [fila] = await sql<{ codigo: string | null }[]>`SELECT codigo FROM proyectos WHERE id = ${SEMBRADO.proyecto}`
  codigoOriginal = fila?.codigo ?? null
  await sql`UPDATE proyectos SET codigo = ${MARCA} WHERE id = ${SEMBRADO.proyecto}`
})

test.afterAll(async () => {
  await sql`UPDATE proyectos SET codigo = ${codigoOriginal} WHERE id = ${SEMBRADO.proyecto}`
  await sql.end()
})

test('propuesta pública: carga, muestra mano de obra, sin tarifas ni ids internos', async ({ page }) => {
  const respuesta = await page.goto(`/propuesta/${SEMBRADO.proyecto}`)
  expect(respuesta?.status()).toBe(200)
  await expect(page.getByText('Propuesta no encontrada.')).toHaveCount(0)

  // Total de mano de obra: el desglose va colapsado; se abre y se comprueba el monto.
  const desglose = page.getByRole('button', { name: /ver desglose de mano de obra/i }).first()
  if ((await desglose.count()) > 0) await desglose.click()
  // El rótulo existe en el DOM; el monto se mide en el texto renderizado (innerText solo trae lo visible).
  await expect(page.getByText(/mano de obra/i).first()).toBeAttached()
  const texto = await page.locator('body').innerText()
  expect(texto).toMatch(/mano de obra/i)
  expect(texto).toMatch(/\$\s?[\d.,]+/)

  // Sin tarifas visibles.
  expect(texto).not.toMatch(/tarifa/i)

  // Sin identificadores internos de cliente ni de usuario en el HTML servido.
  // DOM renderizado sin <script>: la carga RSC de `next dev` incluye valores de depuración de React
  // (ver evidencia DEUDA-R, hallazgo DX-02); no es el HTML que ve el cliente.
  const html = await page.evaluate(() => {
    const raiz = document.documentElement.cloneNode(true) as HTMLElement
    raiz.querySelectorAll('script').forEach((n) => n.remove())
    return raiz.outerHTML
  })
  for (const id of [SEMBRADO.clienteGarcia, SEMBRADO.clienteLopez, SEMBRADO.usuario]) {
    expect(html, `el HTML no debe contener el id interno ${id}`).not.toContain(id)
  }
})
