// Plantillas de espacio: catálogo, editor, reglas (ítem libre, nombre duplicado), guardar desde el
// cotizador, materializar en un proyecto y la diferencia entre snapshot y lectura viva de precios.
// Corre contra la base local desechable (localhost:55432/muebles_test, DATA_IMPL=drizzle). Cada prueba
// crea sus propias plantillas con un sufijo único para no depender de las demás.
import { test, expect, type Page, type Locator } from '@playwright/test'
import postgres from 'postgres'

const PROYECTO_ID = '00000000-0000-4000-8000-000000000201' // proyecto sembrado por scripts/seed-test-local.ts
const ESPACIO_SEMBRADO = 'Cocina de Pruebas'
const PRODUCTO = 'Producto de prueba con precio' // TEST-PROD-001, precio público inicial 200.000
const PRECIO_INICIAL = '200000'
const PRECIO_NUEVO = '250000'

function sufijo(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
}

/** Cuenta, en la base de prueba, las filas de espacio con ese nombre en el proyecto sembrado.
 *  Solo acepta la base local desechable: falla si la URL no es localhost:55432/muebles_test. */
async function contarEspaciosEnBase(nombreEspacio: string): Promise<number> {
  const url = process.env.DATABASE_URL ?? ''
  const puertoBase = process.env.TEST_DB_PORT ?? '55432'
  if (!url.includes(`localhost:${puertoBase}/muebles_test`)) {
    throw new Error('contarEspaciosEnBase: DATABASE_URL no es la base local de prueba')
  }
  const sql = postgres(url, { max: 1 })
  try {
    const filas = await sql`select count(*)::int as n from espacio_variantes
      where proyecto_id = ${PROYECTO_ID} and nombre_espacio = ${nombreEspacio}`
    return filas[0].n as number
  } finally {
    await sql.end()
  }
}

function formulario(page: Page): Locator {
  return page.getByRole('dialog', { name: /plantilla de espacio/ })
}

/** Ir a Catálogo → pestaña Plantillas. */
async function irAPlantillasCatalogo(page: Page) {
  await page.goto('/erp/catalogo')
  await page.getByRole('button', { name: 'Plantillas', exact: true }).click()
  await expect(page.getByRole('button', { name: '+ Nueva plantilla', exact: true })).toBeVisible()
}

/** Abre el editor de plantilla nueva y crea la cabecera (nombre y tipo). Devuelve el diálogo. */
async function crearCabecera(page: Page, nombre: string): Promise<Locator> {
  await page.getByRole('button', { name: '+ Nueva plantilla', exact: true }).click()
  const dialogo = formulario(page)
  await expect(dialogo).toBeVisible()
  await dialogo.getByLabel('Nombre de la plantilla').fill(nombre)
  await dialogo.getByLabel('Tipo de espacio').selectOption('cocina')
  await dialogo.getByRole('button', { name: 'Crear plantilla', exact: true }).click()
  await expect(dialogo.getByRole('button', { name: 'Guardar cabecera', exact: true })).toBeVisible()
  return dialogo
}

/** Grupo de ítems dentro del editor de plantilla (menú "añadir otro" → Agrupar). */
async function agregarGrupo(dialogo: Locator, nombreGrupo: string) {
  await dialogo.getByRole('button', { name: 'Opciones adicionales para agregar ítems' }).click()
  await dialogo.getByRole('button', { name: 'Agrupar', exact: true }).click()
  await dialogo.getByPlaceholder('Nombre del grupo (ej: Cocina alta, Módulos bajos)').fill(nombreGrupo)
  await dialogo.getByRole('button', { name: 'Crear', exact: true }).click()
  await expect(dialogo.getByText(nombreGrupo, { exact: true })).toBeVisible()
}

/** Ítem de catálogo (+ Añadir item → búsqueda en catálogo). */
async function agregarItemCatalogo(dialogo: Locator, textoProducto: string) {
  await dialogo.getByRole('button', { name: '+ Añadir item', exact: true }).click()
  await dialogo.getByPlaceholder('Buscar en catálogo...').fill(textoProducto)
  await dialogo.getByRole('option', { name: new RegExp(textoProducto) }).click()
  await expect(dialogo.getByLabel(`Ítem ${textoProducto}`, { exact: true })).toBeVisible()
}

/** Cierra el editor (Escape) y espera a que desaparezca. */
async function cerrarEditor(page: Page) {
  await page.keyboard.press('Escape')
  await expect(formulario(page)).toHaveCount(0)
}

/** Tarjeta de plantilla en el catálogo (pestaña Plantillas). */
function tarjetaPlantilla(page: Page, nombre: string): Locator {
  return page.locator('.grid > div').filter({ has: page.getByRole('heading', { name: nombre, exact: true }) })
}

/** Plantilla completa con grupo e ítem de catálogo; cierra el editor y deja el catálogo en la pestaña Plantillas. */
async function crearPlantillaConProducto(page: Page, nombre: string) {
  await irAPlantillasCatalogo(page)
  const dialogo = await crearCabecera(page, nombre)
  await agregarGrupo(dialogo, 'Módulos bajos')
  await agregarItemCatalogo(dialogo, PRODUCTO)
  await cerrarEditor(page)
  await expect(tarjetaPlantilla(page, nombre)).toBeVisible()
}

/** Cambia el precio público del producto de prueba desde el formulario de catálogo. */
async function fijarPrecioProducto(page: Page, precio: string) {
  await page.goto('/erp/catalogo')
  await page.getByRole('button', { name: new RegExp(PRODUCTO) }).click()
  const dialogo = page.getByRole('dialog', { name: 'Editar producto' })
  await expect(dialogo).toBeVisible()
  // El campo de dinero no tiene label asociado (MoneyInput): se ubica por el texto visible de su bloque.
  // Se escribe tecla a tecla: el campo formatea en vivo y `fill` concatena con el valor formateado.
  const campo = dialogo.getByText('Precio público', { exact: true }).locator('xpath=..').locator('input')
  await campo.click()
  await campo.press('ControlOrMeta+A')
  await campo.press('Backspace')
  await campo.pressSequentially(precio)
  await dialogo.getByRole('button', { name: 'Guardar cambios', exact: true }).click()
  await expect(dialogo).toHaveCount(0)
}

/** Materializa una plantilla del catálogo en el proyecto sembrado (+ Desde Catálogo). */
async function materializarEnProyecto(page: Page, nombrePlantilla: string) {
  await page.goto(`/erp/cotizador/${PROYECTO_ID}`)
  await page.getByRole('button', { name: '+ Desde Catálogo', exact: true }).click()
  const selector = page.getByRole('dialog', { name: 'Seleccionar Plantilla del Catálogo' })
  await expect(selector).toBeVisible()
  await selector.locator('.grid > div').filter({ hasText: nombrePlantilla }).getByRole('button', { name: 'Materializar', exact: true }).click()
  await expect(selector).toHaveCount(0)
  // El grupo materializado queda expandido en escritorio: se espera su encabezado ya expandido.
  await expect(encabezadoGrupo(page, nombrePlantilla)).toHaveAttribute('aria-expanded', 'true', { timeout: 20_000 })
}

/** Encabezado del grupo de espacio (role=button con aria-expanded, ver page.tsx: el nombre es su texto). */
function encabezadoGrupo(page: Page, nombreGrupo: string): Locator {
  return page.locator('[role="button"][aria-expanded]').filter({ hasText: nombreGrupo }).first()
}

test.describe('plantillas de espacio', () => {
  test('a. catálogo: pestañas Productos y Plantillas; cambiar a Plantillas', async ({ page }) => {
    await page.goto('/erp/catalogo')
    await expect(page.getByRole('button', { name: 'Productos', exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Plantillas', exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: '+ Nuevo producto', exact: true })).toBeVisible()

    await page.getByRole('button', { name: 'Plantillas', exact: true }).click()
    await expect(page.getByRole('button', { name: '+ Nueva plantilla', exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: '+ Nuevo producto', exact: true })).toHaveCount(0)
  })

  test('b. crear plantilla desde catálogo: grupo e ítem de catálogo; aparece con variante Inicial', async ({ page }) => {
    const nombre = `Plantilla B ${sufijo()}`
    await crearPlantillaConProducto(page, nombre)

    const tarjeta = tarjetaPlantilla(page, nombre)
    await expect(tarjeta.getByText('Inicial', { exact: true })).toBeVisible()
  })

  test('c. ítem libre no referencial en plantilla: error claro y el modal no se cierra', async ({ page }) => {
    const nombre = `Plantilla C ${sufijo()}`
    await irAPlantillasCatalogo(page)
    const dialogo = await crearCabecera(page, nombre)

    await dialogo.getByRole('button', { name: 'Opciones adicionales para agregar ítems' }).click()
    await dialogo.getByRole('button', { name: 'Ítem Libre', exact: true }).click()
    const libre = page.getByRole('dialog', { name: 'Agregar Ítem a Medida (Sin Catálogo)' })
    await expect(libre).toBeVisible()
    await libre.getByPlaceholder('Ej: Módulo especial a medida').fill('Mueble libre no referencial')
    await expect(libre.getByRole('checkbox', { name: /Es referencial/ })).not.toBeChecked()
    await libre.getByRole('button', { name: '+ Agregar a Cotización', exact: true }).click()

    await expect(libre.getByRole('alert')).toContainText('debe ser referencial')
    await expect(libre).toBeVisible()
    // Con el ítem libre encima, el editor queda aria-hidden: se localiza incluyendo ocultos (sigue visible).
    await expect(page.getByRole('dialog', { name: /plantilla de espacio/, includeHidden: true })).toBeVisible()
    await expect(dialogo.getByLabel('Ítem Mueble libre no referencial', { exact: true })).toHaveCount(0)
  })

  test('d. nombre duplicado: error y no se crea', async ({ page }) => {
    const nombre = `Plantilla D ${sufijo()}`
    await irAPlantillasCatalogo(page)
    await crearCabecera(page, nombre)
    await cerrarEditor(page)
    await expect(tarjetaPlantilla(page, nombre)).toBeVisible()

    // Intento duplicado (en mayúsculas): la creación debe fallar con alerta, no llegar a 'Guardar cabecera'.
    await page.getByRole('button', { name: '+ Nueva plantilla', exact: true }).click()
    const dialogo = formulario(page)
    await dialogo.getByLabel('Nombre de la plantilla').fill(nombre.toUpperCase())
    await dialogo.getByLabel('Tipo de espacio').selectOption('cocina')
    await dialogo.getByRole('button', { name: 'Crear plantilla', exact: true }).click()
    await expect(dialogo.getByRole('alert')).toContainText('Ya existe otra plantilla')
    await cerrarEditor(page)

    await expect(page.getByRole('heading', { name: nombre, exact: true })).toHaveCount(1)
  })

  test('e. guardar como plantilla desde el cotizador del proyecto sembrado; verificar en catálogo', async ({ page }) => {
    const nombre = `Plantilla E ${sufijo()}`
    await page.goto(`/erp/cotizador/${PROYECTO_ID}`)
    await expect(page.getByText('Cargando cotización')).toHaveCount(0, { timeout: 20_000 })
    // El control aparece dos veces en el DOM (una copia oculta); se usa la visible.
    await page.locator(`[aria-label="Guardar ${ESPACIO_SEMBRADO} como plantilla"]:visible`).click()
    const dialogo = page.getByRole('dialog', { name: 'Guardar como plantilla' })
    await expect(dialogo).toBeVisible()
    await dialogo.getByLabel('Nombre de la plantilla').fill(nombre)
    await dialogo.getByRole('button', { name: 'Guardar plantilla', exact: true }).click()
    await expect(dialogo).toHaveCount(0)

    await irAPlantillasCatalogo(page)
    await expect(tarjetaPlantilla(page, nombre)).toBeVisible()
  })

  test('f. desde Catálogo en el cotizador: crea espacio con los ítems de la plantilla; la plantilla no cambia', async ({ page }) => {
    const nombre = `Plantilla F ${sufijo()}`
    await crearPlantillaConProducto(page, nombre)

    await materializarEnProyecto(page, nombre)

    // El espacio nuevo trae el mismo ítem de catálogo que la plantilla. La aserción se acota a la tarjeta
    // de ese grupo (no a todo el proyecto, que acumula espacios de corridas anteriores).
    const encabezado = encabezadoGrupo(page, nombre)
    await expect(encabezado).toBeVisible({ timeout: 20_000 })

    // Diagnóstico en dos capas, medido ANTES de cualquier clic (un clic oculta el defecto):
    //  - capa servidor: ¿existe la fila del espacio en la base para este proyecto y nombre?
    //  - capa UI: ¿el grupo materializado llega expandido y con su ítem en el DOM?
    const filasEnBase = await contarEspaciosEnBase(nombre)
    const expandidoSinClic = await encabezado.getAttribute('aria-expanded')
    const tarjeta = encabezado.locator('xpath=..')
    const etiquetasSinClic = await tarjeta.getByLabel(`Precio ${PRODUCTO}`).count()
    test.info().annotations.push({
      type: 'diagnostico-f',
      description: JSON.stringify({ filasEnBase, expandidoSinClic, etiquetasSinClic }),
    })
    expect(filasEnBase, 'capa servidor: fila del espacio materializado en la base').toBe(1)
    expect(expandidoSinClic, 'capa UI: grupo materializado expandido sin clic').toBe('true')
    expect(etiquetasSinClic, 'capa UI: ítem del catálogo dentro del grupo materializado').toBe(1)

    // La plantilla conserva su grupo e ítem.
    await irAPlantillasCatalogo(page)
    await tarjetaPlantilla(page, nombre).getByRole('button', { name: 'Editar', exact: true }).click()
    const dialogo = formulario(page)
    await expect(dialogo.getByText('Módulos bajos', { exact: true })).toBeVisible()
    await expect(dialogo.getByLabel(`Ítem ${PRODUCTO}`, { exact: true })).toHaveCount(1)
    await cerrarEditor(page)
  })

  test('g. snapshot: cambiar precio en catálogo no cambia el espacio ya insertado', async ({ page }) => {
    const nombre = `Plantilla G ${sufijo()}`
    await fijarPrecioProducto(page, PRECIO_INICIAL)
    await crearPlantillaConProducto(page, nombre)
    await materializarEnProyecto(page, nombre)

    await fijarPrecioProducto(page, PRECIO_NUEVO)

    await page.goto(`/erp/cotizador/${PROYECTO_ID}`)
    await expect(page.getByText(nombre, { exact: true }).first()).toBeVisible({ timeout: 20_000 })
    // La base de prueba acumula espacios de corridas anteriores (algunos con el precio nuevo): la aserción
    // se acota al contenedor del espacio recién insertado, identificado por su nombre único.
    const espacio = page.getByText(nombre, { exact: true }).first().locator('xpath=ancestor::div[.//input[starts-with(@aria-label, "Precio ")]][1]')
    const precios = await espacio.getByLabel(`Precio ${PRODUCTO}`).evaluateAll((els) =>
      els.map((el) => (el as HTMLInputElement).value.replace(/\D/g, '')),
    )
    expect(precios.length).toBeGreaterThan(0)
    expect(precios).toContain(PRECIO_INICIAL)
    expect(precios).not.toContain(PRECIO_NUEVO)
  })

  test('h. lectura viva: cambiar precio sí cambia lo que muestra la plantilla', async ({ page }) => {
    const nombre = `Plantilla H ${sufijo()}`
    await crearPlantillaConProducto(page, nombre)

    await fijarPrecioProducto(page, PRECIO_NUEVO)

    await irAPlantillasCatalogo(page)
    await tarjetaPlantilla(page, nombre).getByRole('button', { name: 'Editar', exact: true }).click()
    const dialogo = formulario(page)
    await expect(dialogo.getByLabel(`Ítem ${PRODUCTO}`, { exact: true })).toContainText('250.000')
    await cerrarEditor(page)

    // Se deja el precio del producto de prueba como estaba en la semilla.
    await fijarPrecioProducto(page, PRECIO_INICIAL)
  })
})
