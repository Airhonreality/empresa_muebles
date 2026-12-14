// Prueba de integración N1 / D-N1-2: la respuesta pública de hidratarClientePropuesta no trae campos internos
// (ids de personal, ids internos, notas/correos internos del contrato, plantilla de trazabilidad) y conserva
// la forma y los campos de presentación. Base efímera; el snapshot sale de previsualizarPropuestaPublicaAction.
// Correr: npm run test:integracion (lo orquesta scripts/test-integracion.ts).
import assert from 'node:assert/strict'
import postgres from 'postgres'
import { crearBaseEfimera, verificarUrlSegura } from './base-efimera'
import { SEMBRADO, sembrar } from './m2-datos'
import { componerPropuestaPublica } from '../../propuesta/componer-propuesta-publica'

const SESION = { usuarioId: SEMBRADO.usuario, personaId: null, nombre: 'Prueba N1', email: 'm2-admin@prueba.test', rol: 'admin' }

// Campos que NO deben salir en la respuesta pública (clasificación en evidencia/G1.md).
const INTERNOS_PROYECTO = ['comercialId', 'comercialVendedorId', 'verificadorId', 'clienteId', 'descripcionSemantica', 'fechaEntradaDesarrollo']
const INTERNOS_CONTRATO = ['proyectoId', 'emailAsunto', 'emailCuerpo', 'holguraDias']
const INTERNOS_ESPACIO = ['proyectoId', 'plantillaEspacioId']

// Forma de primer nivel que la propuesta pública consume hoy. DT-01: `tarifas` se sustituyó por los montos de mano de obra.
const CLAVES_NIVEL_1 = ['acabadosPorEspacio', 'catalogoPorId', 'cliente', 'condiciones', 'contrato', 'espacios', 'gruposItem', 'hitos', 'items', 'manoObra', 'manoObraPorVariante', 'proyecto'].sort()
// Campos de presentación que deben seguir estando.
const PRESENTACION_PROYECTO = ['id', 'codigo', 'nombreProyecto', 'direccionObra', 'estado', 'tipoProyecto', 'garantiaAnios', 'aplicaIva', 'porcentajeIva', 'costosOperativos', 'imprevistosInstalacion', 'descuentoComercial', 'ajusteArbitrario']

async function main() {
  const base = await crearBaseEfimera('n1propuesta')
  verificarUrlSegura(base.url)
  const raw = postgres(base.url, { prepare: false, max: 1 })
  let cerrarCliente: (() => Promise<void>) | null = null
  try {
    await sembrar(raw)
    // Datos internos reales en el proyecto y en el contrato, para que la prueba no sea trivial.
    const [persona] = await raw<{ id: string }[]>`INSERT INTO personas (nombre) VALUES ('PRUEBA-INT-n1propuesta-verificador') RETURNING id`
    await raw`UPDATE proyectos SET verificador_id = ${persona.id}, comercial_id = ${persona.id}, comercial_vendedor_id = ${persona.id},
      descripcion_semantica = 'nota semantica interna', fecha_entrada_desarrollo = '2026-11-02' WHERE id = ${SEMBRADO.proyecto}`
    await raw`INSERT INTO contratos (proyecto_id, codigo_contrato, valor_total, email_asunto, email_cuerpo)
      VALUES (${SEMBRADO.proyecto}, 'PRUEBA-N1-CTR-1', 1000000, 'asunto interno', 'cuerpo interno')`

    // Ahora sí se cargan las acciones contra la base efímera (drizzle, no el store de mock).
    process.env.DATA_IMPL = 'drizzle'
    process.env.DATABASE_URL = base.url
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    process.env.SESSION_SECRET ??= require('node:crypto').randomBytes(32).toString('hex')
    const rutaSesion = require.resolve('../../auth/session')
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const sesionReal = require(rutaSesion) as Record<string, unknown>
    require.cache[rutaSesion]!.exports = { ...sesionReal, requireSesionEmpleado: async () => SESION }

    const { previsualizarPropuestaPublicaAction } = await import('../../data/actions/public')
    const dbClient = await import('../client')
    const { hidratarClientePropuestaPorId } = await import('../../propuesta/hidratacion-cliente')
    cerrarCliente = () => dbClient.client.end()

    const snapshot = await previsualizarPropuestaPublicaAction(SEMBRADO.proyecto)
    assert.ok(snapshot, 'el snapshot del proyecto existe')
    const respuesta = (componerPropuestaPublica(snapshot, await hidratarClientePropuestaPorId({ proyectoId: snapshot.proyecto.id }))) as unknown as Record<string, Record<string, unknown>> & {
      espacios: Record<string, unknown>[]
      contrato: Record<string, unknown>
    }
    assert.ok(respuesta, 'la respuesta pública existe')

    console.log('claves de primer nivel:', Object.keys(respuesta).sort().join(', '))
    console.log('claves de proyecto:', Object.keys(respuesta.proyecto).sort().join(', '))
    console.log('claves de contrato:', Object.keys(respuesta.contrato).sort().join(', '))
    console.log('claves de espacio:', Object.keys(respuesta.espacios[0]).sort().join(', '))

    // 1) Forma de primer nivel igual.
    assert.deepEqual(Object.keys(respuesta).sort(), CLAVES_NIVEL_1, 'la forma de primer nivel no cambia')

    // 2) Campos internos retirados.
    const presentes: string[] = []
    for (const c of INTERNOS_PROYECTO) if (c in respuesta.proyecto) presentes.push(`proyecto.${c}`)
    for (const c of INTERNOS_CONTRATO) if (c in respuesta.contrato) presentes.push(`contrato.${c}`)
    for (const e of respuesta.espacios) for (const c of INTERNOS_ESPACIO) if (c in e) presentes.push(`espacios[].${c}`)
    assert.deepEqual(presentes, [], `campos internos que salen en la respuesta pública: ${presentes.join(', ')}`)

    // 3) Presentación conservada y la búsqueda del cliente (que usa clienteId antes de retirarlo) sigue funcionando.
    for (const c of PRESENTACION_PROYECTO) assert.ok(c in respuesta.proyecto, `proyecto.${c} se conserva`)
    assert.equal(respuesta.proyecto.id, SEMBRADO.proyecto)
    const cliente = respuesta.cliente as unknown as { nombre: string } | null
    assert.equal(cliente?.nombre, 'Garcia Prueba', 'el cliente se hidrata desde el clienteId del proyecto')
    assert.equal(respuesta.espacios.length, snapshot.espacios.length, 'se conservan los espacios')
    assert.equal(respuesta.items.length, snapshot.items.length, 'se conservan los ítems')
    console.log('ok   respuesta pública sin campos internos; forma y presentación conservadas')
  } finally {
    await cerrarCliente?.()
    await raw.end()
    await base.destruir()
  }
}

main().catch((e) => {
  console.error('FAIL n1-propuesta-publica\n', e instanceof Error ? e.message : e)
  process.exit(1)
})
