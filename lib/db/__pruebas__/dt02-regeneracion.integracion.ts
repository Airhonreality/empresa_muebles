// Prueba de integración DT-02 (2026-11-30): regeneración de versiones publicadas en el MISMO registro.
// Casos: dos versiones con campos internos y tarifas (se regeneran), una sin filtro posible (se bloquea),
// una ya limpia (no se toca). Confirmación de número exigida; enlace (proyecto_id) y número de versión intactos.
// Base efímera; correr: npm run test:integracion (lo orquesta scripts/test-integracion.ts).
import assert from 'node:assert/strict'
import postgres from 'postgres'
import { crearBaseEfimera, verificarUrlSegura } from './base-efimera'
import { SEMBRADO, sembrar } from './m2-datos'
import { componerPropuestaPublica } from '../../propuesta/componer-propuesta-publica'
import { aplicarRegeneracion, hallazgosInternos, leerVersiones, planificarRegeneracion } from '../../propuesta/regeneracion-dt02'

const TARIFAS = { tarifaDev: 100003, tarifaAssembly: 77771, tarifaInstall: 55557 }
const TOTAL_MO_ESPERADO = 522219 // 2×100003 + 2×77771 + 3×55557 (jornadas sembradas abajo)
const SESION = { usuarioId: SEMBRADO.usuario, personaId: null, nombre: 'Prueba DT02', email: 'm2-admin@prueba.test', rol: 'admin' }

async function main() {
  const base = await crearBaseEfimera('dt02regen')
  verificarUrlSegura(base.url)
  const raw = postgres(base.url, { prepare: false, max: 1 })
  let cerrarCliente: (() => Promise<void>) | null = null
  try {
    await sembrar(raw)
    await raw`UPDATE espacio_variantes SET jornadas_desarrollo_tecnico = 2, jornadas_ensamblaje_taller = 2, jornadas_instalacion_obra = 3
      WHERE id = ${SEMBRADO.espacio}`
    await raw`INSERT INTO parametros (clave, tipo, valor_numeric) VALUES
      ('valor_hora_desarrollador', 'numerico', ${TARIFAS.tarifaDev}),
      ('valor_hora_carpintero', 'numerico', ${TARIFAS.tarifaAssembly}),
      ('valor_hora_auxiliar', 'numerico', ${TARIFAS.tarifaInstall})`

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

    // Snapshot "legado": la forma que tenían las versiones antes de DT-01 (con tarifas) y con campos internos.
    const base0 = await acciones.previsualizarPropuestaPublicaAction(SEMBRADO.proyecto)
    assert.ok(base0, 'el proyecto existe')
    const sinMontos: Record<string, unknown> = { ...base0 }
    delete sinMontos.manoObra
    delete sinMontos.manoObraPorVariante
    const legado = { ...sinMontos, tarifas: { ...TARIFAS } }
    const legadoConContrato = { ...legado, contrato: { id: '11111111-0000-4000-8000-000000000001', proyectoId: SEMBRADO.proyecto, emailAsunto: 'Asunto interno', emailCuerpo: 'Cuerpo interno', holguraDias: 3, codigoContrato: 'C-1' } }
    // Sin tarifas ni montos y con campos internos: el filtro no puede reconstruir la presentación -> se bloquea.
    const sinMontoNiTarifa = { proyecto: { id: SEMBRADO.proyecto, clienteId: SEMBRADO.clienteGarcia }, espacios: [], items: [], contrato: null }
    // Ya limpia (regenerada con anterioridad): no debe aparecer como cambio.
    const limpia = componerPropuestaPublica(base0, await hidratarClientePropuestaPorId({ proyectoId: base0.proyecto.id }))

    const insertar = (version: number, snap: unknown) => raw`INSERT INTO propuestas_versiones (proyecto_id, version, nombre, snapshot_json)
      VALUES (${SEMBRADO.proyecto}, ${version}, ${`dt02-${version}`}, ${raw.json(snap as unknown as postgres.JSONValue)}) RETURNING id`
    const [v1] = await insertar(1, legado)
    const [v2] = await insertar(2, legadoConContrato)
    const [v3] = await insertar(3, sinMontoNiTarifa)
    const [v4] = await insertar(4, limpia)
    const idsAntes = [v1.id, v2.id, v3.id, v4.id].map(String)

    // Inventario inicial.
    const antes = await leerVersiones(raw)
    const planA = planificarRegeneracion(antes)
    console.log(`inventario inicial: filas=${antes.length} con_campos_internos=${planA.conInternos} cambiarian=${planA.cambios.length} bloqueadas=${planA.bloqueadas.length}`)
    console.log(`ids a regenerar: ${planA.cambios.map((c) => c.id).join(',')} | bloqueada: ${planA.bloqueadas.map((b) => `${b.id} (${b.motivo})`).join('; ')}`)
    assert.equal(antes.length, 4, 'cuatro filas')
    assert.equal(planA.conInternos, 3, 'tres filas con campos internos (v1, v2, v3)')
    assert.deepEqual(planA.cambios.map((c) => c.id).sort(), [v1.id, v2.id].map(String).sort(), 'v1 y v2 se regeneran')
    assert.equal(planA.bloqueadas.length, 1, 'v3 se bloquea')
    assert.equal(planA.bloqueadas[0]?.id, String(v3.id))
    assert.deepEqual(hallazgosInternos(limpia as unknown as Record<string, unknown>), [], 'la fila limpia no tiene hallazgos')

    // Confirmación con número distinto: no escribe nada.
    await assert.rejects(() => aplicarRegeneracion(raw, planA, 3), /no coincide/)
    assert.equal((await leerVersiones(raw)).filter((f) => hallazgosInternos(f.snapshot_json).length > 0).length, 3, 'sin escritura tras confirmación errónea')

    // Escritura con la confirmación correcta.
    const escritas = await aplicarRegeneracion(raw, planA, planA.cambios.length)
    assert.equal(escritas, 2, 'dos filas escritas')

    // Verificación posterior (solo lectura).
    const despues = await leerVersiones(raw)
    assert.equal(despues.length, antes.length, 'el conteo de filas no cambia')
    assert.deepEqual(despues.map((f) => String(f.id)), antes.map((f) => String(f.id)), 'ids iguales')
    assert.deepEqual(despues.map((f) => [f.proyecto_id, f.version]), antes.map((f) => [f.proyecto_id, f.version]), 'proyecto_id y versión iguales')
    const conInternosDespues = despues.filter((f) => hallazgosInternos(f.snapshot_json).length > 0).map((f) => f.version)
    assert.deepEqual(conInternosDespues, [3], 'solo queda con campos internos la fila bloqueada (v3)')
    for (const f of despues.filter((x) => x.version === 1 || x.version === 2)) {
      const s = f.snapshot_json as unknown as { proyecto: { id: string }; manoObra: { total: number }; tarifas?: unknown }
      assert.equal(s.proyecto.id, f.proyecto_id, `v${f.version}: la URL pública (proyecto) resuelve al mismo proyecto`)
      assert.equal(s.manoObra.total, TOTAL_MO_ESPERADO, `v${f.version}: la mano de obra mostrada no cambia`)
      assert.ok(!('tarifas' in s), `v${f.version}: sin tarifas`)
    }
    const enLinea = await acciones.obtenerVersionPropuestaPorNumeroAction(SEMBRADO.proyecto, 1)
    assert.equal((enLinea?.snapshotJson as unknown as { manoObra: { total: number } }).manoObra.total, TOTAL_MO_ESPERADO, 'la lectura pública de v1 muestra el mismo monto')

    console.log(`verificación posterior: filas=${despues.length} ids_y_versiones=iguales con_campos_internos=${conInternosDespues.length} (solo v3 bloqueada)`)
    console.log(`ids insertados en la base efímera: ${idsAntes.join(',')}`)
    console.log('ok   dt02: regenerar en la misma fila, confirmación exigida, enlace y versión intactos, bloqueo sin filtro posible')
  } finally {
    await cerrarCliente?.()
    await raw.end()
    await base.destruir()
  }
}

main().catch((e) => {
  console.error('FAIL dt02-regeneracion\n', e instanceof Error ? e.message : e)
  process.exit(1)
})
