// Prueba de integración H-4 (decisión del director, opción 1): la hidratación recibe solo { proyectoId }.
//   1) Entrada estricta: claves extra o id no uuid fallan con error de validación, antes de cualquier consulta.
//   2) hidratarClientePropuesta({ proyectoId }) devuelve la hidratación por id (cliente desde la base).
//   3) La propuesta compuesta (leerVersionPublica + componerPropuestaPublica) conserva la forma de primer nivel.
//   4) Propuestas antiguas con claves heredadas siguen mostrándose: la lectura de versión no las rechaza.
// Base efímera; no toca producción. Correr: npm run test:integracion (lo orquesta scripts/test-integracion.ts).
import assert from 'node:assert/strict'
import postgres from 'postgres'
import { crearBaseEfimera, verificarUrlSegura } from './base-efimera'
import { SEMBRADO, sembrar } from './m2-datos'
import { componerPropuestaPublica } from '../../propuesta/componer-propuesta-publica'

// Misma forma de primer nivel que consume la propuesta pública (ver n1-propuesta-publica).
const CLAVES_NIVEL_1 = ['acabadosPorEspacio', 'catalogoPorId', 'cliente', 'condiciones', 'contrato', 'espacios', 'gruposItem', 'hitos', 'items', 'manoObra', 'manoObraPorVariante', 'proyecto'].sort()
const CLAVE_HEREDADA = 'claveHeredadaV1'

async function main() {
  const base = await crearBaseEfimera('h4hidrata')
  verificarUrlSegura(base.url)
  const raw = postgres(base.url, { prepare: false, max: 1 })
  let cerrarCliente: (() => Promise<void>) | null = null
  try {
    await sembrar(raw)
    process.env.DATA_IMPL = 'drizzle'
    process.env.DATABASE_URL = base.url
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    process.env.SESSION_SECRET ??= require('node:crypto').randomBytes(32).toString('hex')

    const acciones = await import('../../data/actions/public')
    const dbClient = await import('../client')
    const { hidratarClientePropuestaPorId } = await import('../../propuesta/hidratacion-cliente')
    cerrarCliente = () => dbClient.client.end()

    // 1) Entrada estricta, sin consulta: el error es de validación, no de base de datos.
    await assert.rejects(
      () => hidratarClientePropuestaPorId({ proyectoId: SEMBRADO.proyecto, extra: 1 } as unknown as { proyectoId: string }),
      (e: unknown) => e instanceof Error && (e.name === 'ZodError' || /unrecognized|extra|reconoc/i.test(e.message)),
      'una clave extra debe ser error de validación',
    )
    await assert.rejects(
      () => hidratarClientePropuestaPorId({ proyectoId: 'no-es-uuid' }),
      (e: unknown) => e instanceof Error && (e.name === 'ZodError' || /uuid|invalid/i.test(e.message)),
      'un proyectoId que no es uuid debe fallar la validación',
    )
    console.log('ok   entrada estricta: clave extra y uuid inválido fallan la validación')

    // 2) Hidratación por id: cliente desde la base del proyecto.
    const hid = await hidratarClientePropuestaPorId({ proyectoId: SEMBRADO.proyecto })
    assert.deepEqual(Object.keys(hid).sort(), ['acabadosPorEspacio', 'cliente', 'condiciones', 'contenedoresEspacios', 'contenedoresGrupos'], 'forma de la hidratación por id')
    assert.equal(hid.cliente?.nombre, 'Garcia Prueba', 'el cliente se lee de la base por el proyecto')
    console.log('ok   hidratarClientePropuesta({ proyectoId }) devuelve la hidratación por id')

    // 3) Propuesta compuesta con la misma forma de primer nivel que antes.
    const snapshot = await acciones.leerVersionPublica(SEMBRADO.proyecto)
    assert.ok(snapshot, 'la lectura en vivo devuelve el snapshot')
    const compuesta = componerPropuestaPublica(snapshot, hid)
    assert.ok(compuesta, 'la propuesta compuesta existe')
    assert.deepEqual(Object.keys(compuesta).sort(), CLAVES_NIVEL_1, 'la forma de primer nivel no cambia')
    console.log('ok   propuesta compuesta con la forma de primer nivel conservada')

    // 4) Versión antigua con clave heredada y cliente falso en el snapshot: la lectura no la rechaza,
    // y la composición ignora el cliente del snapshot (G2) y conserva la clave heredada.
    const snapshotAntiguo = { ...snapshot, [CLAVE_HEREDADA]: 'valor heredado', cliente: { nombre: 'FALSO-SNAPSHOT' } }
    await raw`INSERT INTO propuestas_versiones (proyecto_id, version, nombre, snapshot_json)
      VALUES (${SEMBRADO.proyecto}, 1, 'PRUEBA-H4-HEREDADA', ${raw.json(snapshotAntiguo as never)})`
    const leida = await acciones.leerVersionPublica(SEMBRADO.proyecto, 1)
    assert.ok(leida, 'la versión antigua se lee')
    assert.equal((leida as unknown as Record<string, unknown>)[CLAVE_HEREDADA], 'valor heredado', 'la lectura no rechaza la clave heredada')
    const antiguaCompuesta = componerPropuestaPublica(leida, await hidratarClientePropuestaPorId({ proyectoId: SEMBRADO.proyecto }))
    assert.ok(antiguaCompuesta, 'la versión antigua se compone')
    assert.equal((antiguaCompuesta as unknown as Record<string, unknown>)[CLAVE_HEREDADA], 'valor heredado', 'la clave heredada sigue mostrándose')
    assert.equal(antiguaCompuesta.cliente?.nombre, 'Garcia Prueba', 'el cliente sale de la base, no del snapshot antiguo')
    console.log('ok   versión antigua con claves heredadas se lee y se muestra; cliente desde la base')

    // La versión que no existe devuelve null y no se compone.
    assert.equal(await acciones.leerVersionPublica(SEMBRADO.proyecto, 999), null, 'versión inexistente: null')
    assert.equal(componerPropuestaPublica(null, hid), null, 'sin snapshot no hay propuesta')
    console.log('ok   versión inexistente y snapshot nulo no producen propuesta')
  } finally {
    await cerrarCliente?.()
    await raw.end()
    await base.destruir()
  }
}

main().catch((e) => {
  console.error('FAIL h4-hidratacion-propuesta\n', e instanceof Error ? e.message : e)
  process.exit(1)
})
