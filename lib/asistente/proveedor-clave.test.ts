// Ejecutar: npx tsx lib/asistente/proveedor-clave.test.ts
import assert from 'node:assert/strict'
import { probarClave, type FetchPrueba } from './proveedor-clave'

const conStatus = (status: number): FetchPrueba => async () => ({ status })
const fallo: FetchPrueba = async () => {
  throw new Error('red caída')
}

async function main() {
  assert.equal(await probarClave('openrouter', 'sk-or-valida-123456789012', conStatus(200)), 'valida')
  assert.equal(await probarClave('openrouter', 'sk-or-mala-123456789012', conStatus(401)), 'invalida')
  assert.equal(await probarClave('openrouter', 'sk-or-mala-123456789012', conStatus(403)), 'invalida')
  // Un 500 o un corte de red no prueban que la clave esté mal: no se afirma que sea inválida.
  assert.equal(await probarClave('openrouter', 'sk-or-x-123456789012345', conStatus(500)), 'no_concluyente')
  assert.equal(await probarClave('openrouter', 'sk-or-x-123456789012345', fallo), 'no_concluyente')
  // Proveedor sin verificación de clave: no se afirma nada.
  assert.equal(await probarClave('anthropic', 'sk-ant-x-123456789012345', conStatus(200)), 'no_concluyente')

  // La clave viaja en la cabecera de autorización y no en la URL.
  let vistos: { url: string; auth: string | undefined } | null = null
  await probarClave('openrouter', 'sk-or-secreta-123456789012', async (url, init) => {
    vistos = { url, auth: init.headers.Authorization }
    return { status: 200 }
  })
  assert.ok(vistos)
  const v = vistos as { url: string; auth: string | undefined }
  assert.equal(v.auth, 'Bearer sk-or-secreta-123456789012')
  assert.ok(!v.url.includes('sk-or-secreta'))

  console.log('proveedor-clave.test.ts: OK')
}

void main()
