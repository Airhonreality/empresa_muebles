// Guard del proyecto `plantillas`: el spec de plantillas necesita Drizzle contra la base local
// desechable. Si el modo es mock (o la base no es la local), las pruebas pasarían sin probar nada
// real, así que este setup falla de forma explícita. No imprime la URL (lleva credenciales).
import { test, expect } from '@playwright/test'

const HOST_LOCAL = ['localhost', '127.0.0.1']
const PUERTO_LOCAL = process.env.TEST_DB_PORT ?? '55432'
const BASE_LOCAL = '/muebles_test'

test('plantillas corre con DATA_IMPL=drizzle contra la base local', () => {
  expect(
    process.env.DATA_IMPL,
    'plantillas requiere DATA_IMPL=drizzle (usar `npm run test:e2e:plantillas`)',
  ).toBe('drizzle')

  const crudo = process.env.DATABASE_URL
  expect(crudo, 'plantillas requiere DATABASE_URL apuntando a localhost:55432/muebles_test').toBeTruthy()
  const url = new URL(crudo ?? '')
  const esLocal =
    HOST_LOCAL.includes(url.hostname) && url.port === PUERTO_LOCAL && url.pathname === BASE_LOCAL
  expect(esLocal, 'DATABASE_URL no es la base de prueba local (localhost:55432/muebles_test)').toBe(true)
})
