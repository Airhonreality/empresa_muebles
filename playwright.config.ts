// Pruebas de diseño de pantallas con datos de prueba (DATA_IMPL=mock por defecto).
// Sin base de datos: el store vive en memoria con lib/data/fixtures.ts.
// Sesión: un usuario demo (admin@dev.local) que inicia sesión una vez en el proyecto `setup`.
// Correr: npx playwright test
//
// Proyecto `plantillas`: corre contra Drizzle y la base local desechable. El servidor web toma
// DATA_IMPL del entorno del runner; por eso el script `npm run test:e2e:plantillas` fuerza
// DATA_IMPL=drizzle desde .env.test.local. El guard (`plantillas-guard.setup.ts`) falla con mensaje
// claro si DATA_IMPL no es drizzle o si DATABASE_URL no apunta a localhost:55432/muebles_test.
import { defineConfig, devices } from '@playwright/test'

const PUERTO = 3100
const URL_BASE = `http://localhost:${PUERTO}`

export default defineConfig({
  testDir: './tests/e2e',
  outputDir: './test-results',
  fullyParallel: false,
  workers: 1,
  reporter: [['list'], ['html', { outputFolder: './playwright-report', open: 'never' }]],
  timeout: 60_000,
  use: {
    baseURL: URL_BASE,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'setup',
      testMatch: /auth\.setup\.ts/,
    },
    {
      // Guard de la base local: corre antes que cualquier prueba que toque Drizzle.
      name: 'plantillas-guard',
      testMatch: /plantillas-guard\.setup\.ts/,
    },
    {
      // Pruebas e2e contra la base local desechable (DATA_IMPL=drizzle, ver .env.test.local).
      name: 'plantillas',
      testMatch: /plantillas\.spec\.ts/,
      dependencies: ['plantillas-guard', 'setup'],
      use: {
        ...devices['Desktop Chrome'],
        storageState: '.playwright/sesion.json',
      },
    },
    {
      // Suite de humo de navegador (Riesgo 6): rutas públicas y del ERP, sin excepciones ni errores de React.
      // Corre contra la misma base local desechable que `plantillas` (DATA_IMPL=drizzle).
      name: 'humo',
      testMatch: /humo\.spec\.ts/,
      dependencies: ['plantillas-guard', 'setup'],
      use: {
        ...devices['Desktop Chrome'],
        storageState: '.playwright/sesion.json',
      },
    },
    {
      // Flujo del asistente (configuración guiada y chat). Mock de /api/asistente/** en page.route; sin base.
      name: 'asistente',
      testMatch: /asistente\.spec\.ts/,
      dependencies: ['setup'],
      use: {
        ...devices['Desktop Chrome'],
        storageState: '.playwright/sesion.json',
      },
    },
    {
      name: 'diseno',
      testMatch: /.*\.diseno\.spec\.ts/,
      dependencies: ['setup'],
      use: {
        ...devices['Desktop Chrome'],
        storageState: '.playwright/sesion.json',
      },
    },
  ],
  webServer: {
    // Por defecto `next dev`. La suite de humo (`test:e2e:humo`) define E2E_SERVIDOR=produccion y usa
    // `next start` sobre el build: `next dev` acumula memoria entre compilaciones y el proceso fue
    // matado por el kernel (OOM) a mitad de la suite (ver arnes/planes/evidencia/DT-E2E.md).
    command: process.env.E2E_SERVIDOR === 'produccion' ? `npx next start -p ${PUERTO}` : `npx next dev -p ${PUERTO}`,
    url: `${URL_BASE}/erp/login`,
    // Con drizzle no se reutiliza un servidor ya levantado (podría ser mock): se arranca uno nuevo.
    reuseExistingServer: process.env.DATA_IMPL !== 'drizzle',
    timeout: 180_000,
    env: {
      DATA_IMPL: process.env.DATA_IMPL === 'drizzle' ? 'drizzle' : 'mock',
    },
  },
})
