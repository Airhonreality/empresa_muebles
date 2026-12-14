// Prueba de integración G2 / D-N1-2 / decisión del director: el cliente de la propuesta pública se lee SIEMPRE
// del proyecto en base de datos. El llamador no elige de qué cliente se leen datos (fuga por clienteId ajeno).
// Base efímera; correr: npm run test:integracion (lo orquesta scripts/test-integracion.ts).
import assert from 'node:assert/strict'
import postgres from 'postgres'
import { crearBaseEfimera, verificarUrlSegura } from './base-efimera'
import { SEMBRADO, sembrar } from './m2-datos'
import { componerPropuestaPublica } from '../../propuesta/componer-propuesta-publica'

const SESION = { usuarioId: SEMBRADO.usuario, personaId: null, nombre: 'Prueba G2', email: 'm2-admin@prueba.test', rol: 'admin' }

// Clientes con datos distintos: A es dueño del proyecto (Garcia), B es el cliente "ajeno" (Lopez).
const DATOS_A = { nombre: 'Garcia Prueba', documento: '1001', telefono: '300-111-1111', email: 'garcia@prueba.test', domicilio: 'Calle A 1-11' }
const DATOS_B = { nombre: 'Lopez Prueba', documento: '2002', telefono: '300-222-2222', email: 'lopez@prueba.test', domicilio: 'Calle B 2-22' }

// Forma de primer nivel que la propuesta pública consume. DT-01: `tarifas` se sustituyó por los montos de mano de obra.
// 'condiciones': garantía, plazo y medios de pago, hidratados en vivo desde el contrato (fc7e6515).
const CLAVES_NIVEL_1 = ['acabadosPorEspacio', 'catalogoPorId', 'cliente', 'condiciones', 'contrato', 'espacios', 'gruposItem', 'hitos', 'items', 'manoObra', 'manoObraPorVariante', 'proyecto'].sort()
// Campos de presentación del cliente (contratante). Ningún otro campo de clientes debe salir.
const CLAVES_CLIENTE = ['documento', 'domicilio', 'email', 'nombre', 'telefono'].sort()
// Ids internos y de personal que la respuesta pública no debe llevar (D-N1-2 y G2).
const INTERNOS_PROYECTO = ['clienteId', 'comercialId', 'comercialVendedorId', 'verificadorId']

async function main() {
  const base = await crearBaseEfimera('g2propuesta')
  verificarUrlSegura(base.url)
  const raw = postgres(base.url, { prepare: false, max: 1 })
  let cerrarCliente: (() => Promise<void>) | null = null
  try {
    await sembrar(raw)
    await raw`UPDATE clientes SET telefono = ${DATOS_A.telefono}, email = ${DATOS_A.email}, domicilio = ${DATOS_A.domicilio}, documento = ${DATOS_A.documento}
      WHERE id = ${SEMBRADO.clienteGarcia}`
    await raw`UPDATE clientes SET nombre = ${DATOS_B.nombre}, telefono = ${DATOS_B.telefono}, email = ${DATOS_B.email}, domicilio = ${DATOS_B.domicilio}, documento = ${DATOS_B.documento}
      WHERE id = ${SEMBRADO.clienteLopez}`

    process.env.DATA_IMPL = 'drizzle'
    process.env.DATABASE_URL = base.url
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    process.env.SESSION_SECRET ??= require('node:crypto').randomBytes(32).toString('hex')
    const rutaSesion = require.resolve('../../auth/session')
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const sesionReal = require(rutaSesion) as Record<string, unknown>
    require.cache[rutaSesion]!.exports = { ...sesionReal, requireSesionEmpleado: async () => SESION }

    const acciones = await import('../../data/actions/public')
    const dbClient = await import('../client')
    const { hidratarClientePropuestaPorId } = await import('../../propuesta/hidratacion-cliente')
    cerrarCliente = () => dbClient.client.end()

    const snapshot = await acciones.previsualizarPropuestaPublicaAction(SEMBRADO.proyecto)
    assert.ok(snapshot, 'el snapshot del proyecto existe')
    assert.equal(snapshot.proyecto.clienteId, SEMBRADO.clienteGarcia, 'el proyecto pertenece al cliente A')

    // Caso 0 (referencia): llamada sin cliente. Solo datos del cliente A, obtenidos del proyecto.
    const sinCliente = componerPropuestaPublica({ ...snapshot, cliente: undefined }, await hidratarClientePropuestaPorId({ proyectoId: snapshot.proyecto.id }))
    assert.ok(sinCliente, 'la respuesta existe')
    console.log('sin cliente -> cliente:', JSON.stringify(sinCliente.cliente))
    assert.deepEqual(Object.keys(sinCliente.cliente ?? {}).sort(), CLAVES_CLIENTE, 'el cliente trae solo sus campos de presentación')
    assert.deepEqual(sinCliente.cliente, DATOS_A, 'sin cliente se muestran los datos del cliente A (del proyecto)')

    // Caso 1 (fuga): el llamador pasa el clienteId de B en el proyecto. La respuesta debe ser igual a la de referencia.
    const conIdB = componerPropuestaPublica({ ...snapshot, proyecto: { ...snapshot.proyecto, clienteId: SEMBRADO.clienteLopez } } as typeof snapshot, await hidratarClientePropuestaPorId({ proyectoId: snapshot.proyecto.id }))
    const jsonConIdB = JSON.stringify(conIdB)
    console.log('con clienteId de B -> cliente:', JSON.stringify(conIdB?.cliente))
    assert.deepEqual(conIdB?.cliente, sinCliente.cliente, 'el clienteId del llamador no cambia el cliente mostrado')
    for (const v of Object.values(DATOS_B)) assert.ok(!jsonConIdB.includes(v), `la respuesta no contiene el dato de B: ${v}`)

    // Caso 2 (fuga): el llamador inyecta el objeto cliente de B. Debe descartarse.
    const conObjetoB = componerPropuestaPublica({ ...snapshot, cliente: DATOS_B } as typeof snapshot, await hidratarClientePropuestaPorId({ proyectoId: snapshot.proyecto.id }))
    console.log('con objeto cliente de B inyectado -> cliente:', JSON.stringify(conObjetoB?.cliente))
    assert.deepEqual(conObjetoB?.cliente, sinCliente.cliente, 'el objeto cliente inyectado se descarta')
    assert.ok(!JSON.stringify(conObjetoB).includes(DATOS_B.nombre), 'no aparece el nombre de B al inyectar su objeto')

    // Caso 3: el proyecto no tiene cliente -> la propuesta se muestra sin datos de cliente.
    await raw`UPDATE proyectos SET cliente_id = NULL WHERE id = ${SEMBRADO.proyecto}`
    const sinClienteEnProyecto = componerPropuestaPublica({ ...snapshot, proyecto: { ...snapshot.proyecto, clienteId: SEMBRADO.clienteLopez } } as typeof snapshot, await hidratarClientePropuestaPorId({ proyectoId: snapshot.proyecto.id }))
    assert.equal(sinClienteEnProyecto?.cliente, null, 'proyecto sin cliente -> cliente null, aunque el llamador mande un id')
    await raw`UPDATE proyectos SET cliente_id = ${SEMBRADO.clienteGarcia} WHERE id = ${SEMBRADO.proyecto}`

    // Forma y campos internos.
    const respuesta = sinCliente as unknown as Record<string, Record<string, unknown>> & { espacios: Record<string, unknown>[] }
    assert.deepEqual(Object.keys(respuesta).sort(), CLAVES_NIVEL_1, 'la forma de primer nivel no cambia')
    for (const c of INTERNOS_PROYECTO) assert.ok(!(c in respuesta.proyecto), `la respuesta no lleva proyecto.${c}`)
    assert.equal(respuesta.proyecto.id, SEMBRADO.proyecto, 'proyecto.id se conserva (la página lo usa para hidratar)')
    assert.equal(respuesta.espacios.length, snapshot.espacios.length, 'se conservan los espacios')

    // Las otras funciones públicas que devuelven el snapshot no deben traer clienteId.
    const publica = await acciones.obtenerPropuestaPublicaAction(SEMBRADO.proyecto)
    assert.ok(publica, 'obtenerPropuestaPublicaAction devuelve la propuesta')
    for (const c of INTERNOS_PROYECTO) assert.ok(!(c in publica.proyecto), `obtenerPropuestaPublicaAction no lleva proyecto.${c}`)
    assert.ok(!JSON.stringify(publica).includes(SEMBRADO.clienteGarcia), 'obtenerPropuestaPublicaAction no expone el UUID del cliente')

    // Versión puntual: el snapshot congelado también sale sin ids internos.
    // Versión congelada "legada": el snapshot guardado trae los ids internos (como los de las propuestas ya publicadas).
    await raw`INSERT INTO propuestas_versiones (proyecto_id, version, nombre, snapshot_json)
      VALUES (${SEMBRADO.proyecto}, 1, 'g2', ${raw.json(snapshot as unknown as postgres.JSONValue)})`
    const version = await acciones.obtenerVersionPropuestaPorNumeroAction(SEMBRADO.proyecto, 1)
    assert.ok(version, 'la versión 1 existe')
    const snapVersion = version.snapshotJson as unknown as { proyecto: Record<string, unknown> }
    for (const c of INTERNOS_PROYECTO) assert.ok(!(c in snapVersion.proyecto), `la versión pública no lleva proyecto.${c}`)

    console.log('ok   g2: el cliente sale solo del proyecto; ids del llamador ignorados; sin cliente -> null; forma conservada')
  } finally {
    await cerrarCliente?.()
    await raw.end()
    await base.destruir()
  }
}

main().catch((e) => {
  console.error('FAIL g2-cliente-propuesta\n', e instanceof Error ? e.message : e)
  process.exit(1)
})
