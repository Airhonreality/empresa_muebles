// Prueba de integración DT-01 (2026-11-30, decisión aprobada del Supervisor): la respuesta pública de la
// propuesta NO lleva tarifas por hora; la mano de obra que muestra es la que calcula el servidor con la misma
// fórmula que el cotizador (lib/propuesta/mano-obra). Cubre también los snapshots antiguos con `tarifas`.
// Base efímera; correr: npm run test:integracion (lo orquesta scripts/test-integracion.ts).
import assert from 'node:assert/strict'
import postgres from 'postgres'
import { crearBaseEfimera, verificarUrlSegura } from './base-efimera'
import { SEMBRADO, sembrar } from './m2-datos'
import { componerPropuestaPublica } from '../../propuesta/componer-propuesta-publica'
import { montosManoObra, sumarMontosManoObra } from '../../propuesta/mano-obra'

// Marca de los datos creados por esta prueba (se borran por id al final).
const MARCA = 'PRUEBA-DT01-20261130-1'
// Tarifas primas: ningún monto de mano de obra del caso coincide con ellas, así la búsqueda de valores es inequívoca.
const TARIFAS = { tarifaDev: 100003, tarifaAssembly: 77771, tarifaInstall: 55557 }
// Espacio activo sembrado: 2 dev, 2 ens, 3 inst. Variante alternativa (no contractual) y espacio oculto: no cuentan en el total.
const JORNADAS_ACTIVA = { dev: '2', ens: '2', inst: '3' }
const ID_VARIANTE_ALT = 'ffffffff-0000-4000-8000-0000000000a1'
const ID_ESPACIO_OCULTO = 'ffffffff-0000-4000-8000-0000000000a2'

const SESION = { usuarioId: SEMBRADO.usuario, personaId: null, nombre: 'Prueba DT01', email: 'm2-admin@prueba.test', rol: 'admin' }

// Todos los números hoja de un objeto (para comprobar que ninguna tarifa sale en la respuesta).
function numerosHoja(valor: unknown, salida: number[] = []): number[] {
  if (typeof valor === 'number') salida.push(valor)
  else if (Array.isArray(valor)) valor.forEach((v) => numerosHoja(v, salida))
  else if (valor && typeof valor === 'object') Object.values(valor).forEach((v) => numerosHoja(v, salida))
  return salida
}

async function main() {
  const base = await crearBaseEfimera('dt01manoobra')
  verificarUrlSegura(base.url)
  const raw = postgres(base.url, { prepare: false, max: 1 })
  let cerrarCliente: (() => Promise<void>) | null = null
  const creados: { espacios: string[]; parametros: string[] } = { espacios: [], parametros: [] }
  try {
    await sembrar(raw)
    await raw`UPDATE espacio_variantes SET jornadas_desarrollo_tecnico = 2, jornadas_ensamblaje_taller = 2, jornadas_instalacion_obra = 3
      WHERE id = ${SEMBRADO.espacio}`
    const parametros = await raw`INSERT INTO parametros (clave, tipo, valor_numeric) VALUES
      ('valor_hora_desarrollador', 'numerico', ${TARIFAS.tarifaDev}),
      ('valor_hora_carpintero', 'numerico', ${TARIFAS.tarifaAssembly}),
      ('valor_hora_auxiliar', 'numerico', ${TARIFAS.tarifaInstall})
      RETURNING id`
    creados.parametros = parametros.map((p) => String(p.id))
    const espacios = await raw`INSERT INTO espacio_variantes (id, proyecto_id, nombre_espacio, nombre_variante, tipo_espacio, activa, orden, visible_en_propuesta_publica, jornadas_desarrollo_tecnico, jornadas_ensamblaje_taller, jornadas_instalacion_obra) VALUES
      (${ID_VARIANTE_ALT}, ${SEMBRADO.proyecto}, 'Cocina principal', ${MARCA}, 'cocina', false, 2, true, 3, 0, 0),
      (${ID_ESPACIO_OCULTO}, ${SEMBRADO.proyecto}, 'Baño oculto', ${MARCA}, 'bano', true, 3, false, 0, 0, 5)
      RETURNING id`
    creados.espacios = espacios.map((e) => String(e.id))
    console.log(`datos creados (marca ${MARCA}): espacios=${creados.espacios.join(',')} parametros=${creados.parametros.length}`)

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

    // Lo que calcula el cotizador: solo la variante activa, con la misma fórmula (lib/propuesta/mano-obra).
    const cotizador = sumarMontosManoObra([montosManoObra(JORNADAS_ACTIVA, TARIFAS)])
    assert.equal(cotizador.total, 522219, 'referencia del cotizador: 2×100003 + 2×77771 + 3×55557')

    const snapshot = await acciones.previsualizarPropuestaPublicaAction(SEMBRADO.proyecto)
    assert.ok(snapshot, 'el snapshot del proyecto existe')
    assert.equal(snapshot.manoObra.total, cotizador.total, 'el total de mano de obra del snapshot == el del cotizador')
    assert.equal(snapshot.manoObra.dev, cotizador.dev)
    assert.equal(snapshot.manoObra.ens, cotizador.ens)
    assert.equal(snapshot.manoObra.inst, cotizador.inst)
    assert.ok(!('tarifas' in snapshot), 'el snapshot nuevo no guarda tarifas')

    // Respuesta pública (hidratación): mismo total, sin tarifas ni valores de tarifa.
    const respuesta = componerPropuestaPublica(snapshot, await hidratarClientePropuestaPorId({ proyectoId: snapshot.proyecto.id }))
    assert.ok(respuesta, 'la respuesta existe')
    assert.ok(!('tarifas' in respuesta), 'la respuesta pública NO contiene la clave tarifas')
    const valoresTarifa = new Set([TARIFAS.tarifaDev, TARIFAS.tarifaAssembly, TARIFAS.tarifaInstall])
    const coincidencias = numerosHoja(respuesta).filter((n) => valoresTarifa.has(n))
    assert.deepEqual(coincidencias, [], 'la respuesta pública no contiene ningún valor de tarifa')
    assert.equal(respuesta.manoObra.total, cotizador.total, 'la respuesta pública == el cotizador')
    assert.equal(respuesta.manoObraPorVariante[SEMBRADO.espacio]?.total, cotizador.total, 'la variante activa suma lo mismo')
    assert.equal(respuesta.manoObraPorVariante[ID_VARIANTE_ALT]?.total, montosManoObra({ dev: '3', ens: '0', inst: '0' }, TARIFAS).total, 'la alternativa se calcula aparte')
    assert.equal(respuesta.manoObraPorVariante[ID_ESPACIO_OCULTO]?.total, 5 * TARIFAS.tarifaInstall, 'el oculto se calcula, pero no entra al total contractual')

    // Versión congelada antes de DT-01: trae `tarifas`. La respuesta debe mostrar el mismo monto y no traerlas.
    const legado: Record<string, unknown> = { ...snapshot, tarifas: { tarifaDev: TARIFAS.tarifaDev, tarifaAssembly: TARIFAS.tarifaAssembly, tarifaInstall: TARIFAS.tarifaInstall } }
    delete legado.manoObra
    delete legado.manoObraPorVariante
    await raw`INSERT INTO propuestas_versiones (proyecto_id, version, nombre, snapshot_json)
      VALUES (${SEMBRADO.proyecto}, 1, 'dt01-legado', ${raw.json(legado as unknown as postgres.JSONValue)})`
    const versionLegada = await acciones.obtenerVersionPropuestaPorNumeroAction(SEMBRADO.proyecto, 1)
    assert.ok(versionLegada, 'la versión legada existe')
    const enLegado = versionLegada.snapshotJson as unknown as Record<string, unknown>
    assert.ok(!('tarifas' in enLegado), 'la versión legada no devuelve tarifas')
    assert.equal((enLegado.manoObra as { total: number }).total, cotizador.total, 'la versión legada muestra el mismo monto')
    const publicaLegada = await acciones.obtenerPropuestaPublicaAction(SEMBRADO.proyecto)
    assert.ok(publicaLegada && !('tarifas' in publicaLegada), 'obtenerPropuestaPublicaAction no devuelve tarifas')
    assert.equal(publicaLegada?.manoObra.total, cotizador.total)

    console.log(`cotizador (referencia) total=${cotizador.total} | respuesta pública total=${respuesta.manoObra.total} | tarifas en respuesta: no`)
    console.log('ok   dt01: la respuesta pública no trae tarifas; mano de obra == cotizador; versión legada convertida')

    // Limpieza por id (la base efímera se destruye al final de todas formas).
    for (const id of creados.espacios) await raw`DELETE FROM espacio_variantes WHERE id = ${id}`
    for (const id of creados.parametros) await raw`DELETE FROM parametros WHERE id = ${id}`
    console.log(`limpieza por id: espacios=${creados.espacios.join(',')} parametros=${creados.parametros.join(',')}`)
  } finally {
    await cerrarCliente?.()
    await raw.end()
    await base.destruir()
  }
}

main().catch((e) => {
  console.error('FAIL dt01-manoobra\n', e instanceof Error ? e.message : e)
  process.exit(1)
})
