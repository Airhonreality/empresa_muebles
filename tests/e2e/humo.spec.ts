// Suite de humo de navegador (Riesgo 6): cada ruta pública y del ERP se abre en Chromium y se verifica:
//   - respuesta HTTP < 400;
//   - ninguna excepción de página no capturada (evento `pageerror`);
//   - ningún error de consola de React (hidratación, "Minified React error", "Warning:").
// Corre contra la base local desechable (DATA_IMPL=drizzle, localhost:55433/muebles_test en este clon).
// Las rutas del ERP usan la sesión del proyecto `setup` (admin@dev.local, sembrado por seed-test-local.ts).
// Las rutas con id usan los ids fijos de la semilla. Las rutas que la semilla no puede abrir (sin dato sembrado)
// quedan fuera y se documentan con su motivo en arnes/planes/evidencia/DT-E2E.md.
import { test, expect, type Page } from '@playwright/test'

const CLIENTE_SEMBRADO = '00000000-0000-4000-8000-000000000101'
const PROYECTO_SEMBRADO = '00000000-0000-4000-8000-000000000201'

const RUTAS_PUBLICAS = ['/', '/colecciones', '/portafolio', '/politica-de-privacidad'] as const

const RUTAS_ERP = [
  '/erp/login',
  '/erp/catalogo',
  '/erp/catalogo/acabados',
  '/erp/catalogos/espacios-arquitectonicos',
  '/erp/clientes',
  `/erp/clientes/${CLIENTE_SEMBRADO}`,
  '/erp/comercial',
  '/erp/compras',
  '/erp/cotizador',
  '/erp/cotizador/new',
  `/erp/cotizador/${PROYECTO_SEMBRADO}`,
  `/erp/cotizador/${PROYECTO_SEMBRADO}/contrato`,
  `/erp/cotizador/${PROYECTO_SEMBRADO}/cuenta-cobro`,
  '/erp/equipo',
  '/erp/finanzas',
  '/erp/finanzas/cuentas-cobro',
  '/erp/finanzas/obligaciones',
  '/erp/finanzas/parametros',
  '/erp/garantia',
  '/erp/herramientas',
  '/erp/pedidos-web',
  '/erp/portafolio',
  '/erp/portafolio/atributos-tecnicos',
  '/erp/portafolio/galeria',
  '/erp/portafolio/nuevo',
  '/erp/portafolio/testimonios',
  '/erp/proveedores',
  '/erp/taller',
  `/erp/proyectos/${PROYECTO_SEMBRADO}/calidad`,
  `/erp/proyectos/${PROYECTO_SEMBRADO}/cronograma`,
  `/erp/proyectos/${PROYECTO_SEMBRADO}/desarrollo`,
  `/erp/proyectos/${PROYECTO_SEMBRADO}/documentos`,
  `/erp/proyectos/${PROYECTO_SEMBRADO}/entrega`,
  `/erp/proyectos/${PROYECTO_SEMBRADO}/instalacion`,
  `/erp/proyectos/${PROYECTO_SEMBRADO}/portafolio`,
  `/erp/proyectos/${PROYECTO_SEMBRADO}`,
  `/erp/vista-previa-propuesta/${PROYECTO_SEMBRADO}`,
] as const

/** Patrón de errores de consola que son de React (hidratación, error minificado, warnings). */
const PATRON_REACT = /hydrat|minified react error|warning:|\breact\b/i

type Hallazgos = { excepciones: string[]; consolaReact: string[] }

/** Registra excepciones y errores de consola de React durante la carga de la página. */
function vigilar(page: Page): Hallazgos {
  const hallazgos: Hallazgos = { excepciones: [], consolaReact: [] }
  page.on('pageerror', (error) => hallazgos.excepciones.push(error.message))
  page.on('console', (mensaje) => {
    if (mensaje.type() === 'error' && PATRON_REACT.test(mensaje.text())) {
      hallazgos.consolaReact.push(mensaje.text())
    }
  })
  return hallazgos
}

async function verificarRuta(page: Page, ruta: string) {
  const hallazgos = vigilar(page)
  const respuesta = await page.goto(ruta, { waitUntil: 'load', timeout: 60_000 })
  expect(respuesta?.status(), `respuesta HTTP de ${ruta}`).toBeLessThan(400)
  // Pantalla de error de Next o de la aplicación: no debe aparecer.
  await expect(page.getByText('Application error')).toHaveCount(0)
  // Se da margen a la hidratación y a las primeras lecturas antes de juzgar los errores.
  await page.waitForTimeout(1_500)
  expect(hallazgos.excepciones, `excepciones no capturadas en ${ruta}`).toEqual([])
  expect(hallazgos.consolaReact, `errores de consola de React en ${ruta}`).toEqual([])
}

test.describe('humo: rutas públicas', () => {
  for (const ruta of RUTAS_PUBLICAS) {
    test(`abre ${ruta} sin errores`, async ({ page }) => {
      await verificarRuta(page, ruta)
    })
  }
})

test.describe('humo: rutas del ERP (sesión de administrador)', () => {
  for (const ruta of RUTAS_ERP) {
    test(`abre ${ruta} sin errores`, async ({ page }) => {
      await verificarRuta(page, ruta)
    })
  }
})
