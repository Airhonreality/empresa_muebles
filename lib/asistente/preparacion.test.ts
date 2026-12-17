// Ejecutar: npx tsx lib/asistente/preparacion.test.ts
import assert from 'node:assert/strict'
import type { SesionEmpleado } from '../auth/session'
import { diagnosticarPreparacion, preparacionHttp, type ConfiguracionLeidaPreparacion } from './preparacion'

const COMPLETA: ConfiguracionLeidaPreparacion = {
  modelo: { proveedor: 'openrouter', modelo: 'modelo/prueba' },
  temperatura: 0.2,
  maxTokensRespuesta: 1024,
  pasosMaximos: 8,
  topes: { usuarioDiaUsd: 5, globalDiaUsd: 50, alertaFraccion: 0.8 },
  topesMovimientos: { movimientoPesos: 1000000, lotePesos: 5000000 },
  precios: { entradaPorMillon: 1, salidaPorMillon: 2 },
  claves: [{ proveedor: 'openrouter', estado: 'activa' }],
}

const sinNada: ConfiguracionLeidaPreparacion = {
  modelo: null,
  temperatura: null,
  maxTokensRespuesta: null,
  pasosMaximos: null,
  topes: null,
  topesMovimientos: null,
  precios: null,
  claves: [],
}

const codigos = (items: Array<{ codigo: string }>) => items.map((i) => i.codigo)

// Configuración completa: listo, sin bloqueos ni avisos.
{
  const d = diagnosticarPreparacion(COMPLETA)
  assert.equal(d.listo, true)
  assert.deepEqual(d.bloqueos, [])
  assert.deepEqual(d.avisos, [])
}

// Sin nada configurado: todos los bloqueos, y el tope de movimientos solo como aviso.
{
  const d = diagnosticarPreparacion(sinNada)
  assert.equal(d.listo, false)
  assert.deepEqual(codigos(d.bloqueos), ['sin_clave', 'sin_modelo', 'sin_parametros', 'sin_topes'])
  assert.deepEqual(codigos(d.avisos), ['sin_topes_movimientos'])
}

// Sin tope de movimientos NO bloquea el chat.
{
  const d = diagnosticarPreparacion({ ...COMPLETA, topesMovimientos: null })
  assert.equal(d.listo, true)
  assert.deepEqual(codigos(d.avisos), ['sin_topes_movimientos'])
}

// Claves: 'enfriada' cuenta como disponible; 'invalida' y 'desactivada' no.
{
  assert.equal(diagnosticarPreparacion({ ...COMPLETA, claves: [{ proveedor: 'openrouter', estado: 'enfriada' }] }).listo, true)
  const soloInvalidas = diagnosticarPreparacion({ ...COMPLETA, claves: [{ proveedor: 'openrouter', estado: 'invalida' }, { proveedor: 'openrouter', estado: 'desactivada' }] })
  assert.equal(soloInvalidas.listo, false)
  assert.deepEqual(codigos(soloInvalidas.bloqueos), ['sin_clave'])
}

// Modelo sin precios cuenta como modelo sin configurar (el turno exige precios).
{
  const d = diagnosticarPreparacion({ ...COMPLETA, precios: null })
  assert.deepEqual(codigos(d.bloqueos), ['sin_modelo'])
}

// Un parámetro faltante bloquea.
{
  const d = diagnosticarPreparacion({ ...COMPLETA, pasosMaximos: null })
  assert.deepEqual(codigos(d.bloqueos), ['sin_parametros'])
}

// Los textos no contienen valores de configuración ni secretos.
{
  const d = diagnosticarPreparacion(sinNada)
  const texto = JSON.stringify(d)
  assert.ok(!texto.includes('modelo/prueba'))
  assert.ok(!texto.includes('1000000'))
}

// Cada bloqueo indica el paso que lo resuelve.
{
  const d = diagnosticarPreparacion(sinNada)
  assert.deepEqual(d.bloqueos.map((b) => [b.codigo, b.paso]), [
    ['sin_clave', 'proveedor'],
    ['sin_modelo', 'modelo'],
    ['sin_parametros', 'limites'],
    ['sin_topes', 'limites'],
  ])
}

// Hay clave, pero de otro proveedor que el del modelo: bloquea y apunta al paso de proveedor.
{
  const d = diagnosticarPreparacion({ ...COMPLETA, claves: [{ proveedor: 'anthropic', estado: 'activa' }] })
  assert.equal(d.listo, false)
  assert.deepEqual(d.bloqueos.map((b) => [b.codigo, b.paso]), [['clave_otro_proveedor', 'proveedor']])
}

// Sin claves y con modelo: se reporta la clave primero, no duplicada.
{
  const d = diagnosticarPreparacion({ ...COMPLETA, claves: [] })
  assert.deepEqual(d.bloqueos.map((b) => b.codigo), ['sin_clave'])
}

const ADMIN: SesionEmpleado = { usuarioId: 'u-1', personaId: null, nombre: 'A', email: 'a@prueba.test', rol: 'admin' }
const COMERCIAL: SesionEmpleado = { ...ADMIN, usuarioId: 'u-2', rol: 'comercial' }

async function main() {
  // Sin sesión: 401.
  const sinSesion = await preparacionHttp(null, async () => COMPLETA)
  assert.equal(sinSesion.status, 401)

  // No-admin puede leer la preparación, sin ver valores; puedeConfigurar refleja el rol.
  const comercial = await preparacionHttp(COMERCIAL, async () => sinNada)
  assert.equal(comercial.status, 200)
  assert.equal(comercial.body.listo, false)
  assert.equal(comercial.body.puedeConfigurar, false)
  assert.ok(!JSON.stringify(comercial.body).includes('modelo/prueba'))

  const admin = await preparacionHttp(ADMIN, async () => COMPLETA)
  assert.equal(admin.status, 200)
  assert.equal(admin.body.listo, true)
  assert.equal(admin.body.puedeConfigurar, true)

  // Fallo de lectura: 503 genérico, sin detalle interno.
  const fallo = await preparacionHttp(ADMIN, async () => {
    throw new Error('relation "configuracion_asistente" does not exist')
  })
  assert.equal(fallo.status, 503)
  assert.ok(!JSON.stringify(fallo.body).includes('relation'))

  console.log('preparacion.test.ts: OK')
}

void main()
