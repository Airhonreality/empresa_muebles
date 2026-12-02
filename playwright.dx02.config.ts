// DX-02: pruebas de navegador contra `next dev` apuntando a la base efímera M0. No levanta servidor:
// lo hace tests/dx02/run.sh (que también crea y destruye la base). Correr: bash tests/dx02/run.sh
import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: './tests/dx02',
  testMatch: /.*\.dx02\.spec\.ts/,
  outputDir: './test-results-dx02',
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  timeout: 90_000,
  use: {
    baseURL: process.env.DX02_BASE_URL ?? 'http://localhost:3101',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'dx02', use: { ...devices['Desktop Chrome'] } }],
})
