// Prueba de integración de leads -> cliente (D8a) y de las reglas de etapa en asociación y conversión (D8b, decisión 2026-12-17).
// Base efímera. Correr: PRUEBA_INT_DATABASE_URL=<postgres efímero> npx tsx lib/data/__pruebas__/leads-cliente.integracion.ts
// Los módulos de aplicación leen DATABASE_URL al cargarse: se fija la base efímera ANTES de importarlos.
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import postgres from 'postgres'
import { crearBaseEfimera, verificarUrlSegura } from '../../db/__pruebas__/base-efimera'

const TEL_A = '573100000001' // cliente manual preexistente, lead apunta a él por teléfono
const TEL_B = '573100000002' // cliente manual preexistente, lead web nuevo del mismo teléfono
const TEL_C = '573100000003' // sin cliente previo: la primera conversión lo crea y la segunda lo reutiliza
const SESION = { usuarioId: null, personaId: null, nombre: 'Prueba WS6', email: 'ws6@prueba.test', rol: 'admin' }

async function main() {
  const base = await crearBaseEfimera('ws6leads')
  verificarUrlSegura(base.url)
  const raw = postgres(base.url, { prepare: false, max: 1 })
  try {
    const [cA] = await raw<{ id: string }[]>`INSERT INTO clientes (nombre, telefono) VALUES ('Manual A', ${TEL_A}) RETURNING id`
    const [cB] = await raw<{ id: string }[]>`INSERT INTO clientes (nombre, telefono) VALUES ('Manual B', ${TEL_B}) RETURNING id`
    const lead = async (nombre: string, tel: string | null, etapa: string, gclid: string | null = null) => {
      const [r] = await raw<{ id: string }[]>`INSERT INTO leads (nombre, telefono_whatsapp, etapa, gclid)
        VALUES (${nombre}, ${tel}, ${etapa}::estado_lead, ${gclid}) RETURNING id`
      return r.id
    }
    const leadA = await lead('Ana web', TEL_A, 'nuevo_lead')
    const leadB = await lead('Beto web', TEL_B, 'nuevo_lead')
    const leadC1 = await lead('Carla web', TEL_C, 'nuevo_lead')
    const leadC2 = await lead('Carla repetida', TEL_C, 'nuevo_lead')
    const leadSinTel = await lead('Sin teléfono', null, 'nuevo_lead')

    process.env.DATA_IMPL = 'drizzle'
    process.env.DATABASE_URL = base.url
    process.env.SESSION_SECRET ??= randomBytes(32).toString('hex')
    const rutaSesion = require.resolve('../../auth/session')
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const sesionReal = require(rutaSesion) as Record<string, unknown>
    require.cache[rutaSesion]!.exports = { ...sesionReal, requireSesionEmpleado: async () => SESION }

    const acciones = await import('../actions/leads')
    const proyecto = await import('../leads-proyecto')
    const conversion = await import('../conversion-offline')
    const dbClient = await import('../../db/client')
    // Guarda: ningún módulo cargado puede haber sustituido la base efímera por otra (p. ej. .env.local).
    assert.equal(process.env.DATABASE_URL, base.url, 'la app apunta a la base efímera')

    try {
      // ── D8a: el camino de ERP reutiliza el cliente de mismo teléfono (antes creaba uno nuevo) ──
      const clienteA = await acciones.convertirLeadEnClienteAction({ leadId: leadA })
      assert.equal(clienteA?.id, cA.id, 'convertir reutiliza el cliente manual de mismo teléfono')
      const [{ n: nA }] = await raw<{ n: number }[]>`SELECT count(*)::int AS n FROM clientes WHERE telefono = ${TEL_A}`
      assert.equal(nA, 1, 'no se duplica el cliente con ese teléfono')
      const [leadTrasA] = await raw<{ cliente_id: string }[]>`SELECT cliente_id FROM leads WHERE id = ${leadA}`
      assert.equal(leadTrasA.cliente_id, cA.id, 'el lead queda enlazado al cliente reutilizado')

      // ── D8a: el camino web reutiliza el cliente de mismo teléfono (igual que antes) ──
      const webB = await proyecto.crearClienteYPropuestaDesdeLead(leadB)
      assert.equal(webB?.clienteId, cB.id, 'el formulario web reutiliza el cliente de mismo teléfono')
      assert.equal(webB?.creado, true, 'el formulario web sí crea la propuesta')

      // ── D8a: sin cliente previo, la conversión crea uno y la segunda vez no duplica ──
      const primera = await acciones.convertirLeadEnClienteAction({ leadId: leadC1 })
      assert.ok(primera?.id, 'se crea el cliente')
      assert.equal((primera as { origen?: string | null }).origen, 'manual', 'convertir no cambia el origen por defecto')
      const [antes] = await raw<{ updated_at: string }[]>`SELECT updated_at::text AS updated_at FROM leads WHERE id = ${leadC1}`
      const segunda = await acciones.convertirLeadEnClienteAction({ leadId: leadC1 })
      assert.equal(segunda?.id, primera.id, 'repetir la conversión devuelve el mismo cliente')
      const [despues] = await raw<{ updated_at: string }[]>`SELECT updated_at::text AS updated_at FROM leads WHERE id = ${leadC1}`
      assert.equal(despues.updated_at, antes.updated_at, 'repetir no toca updated_at (no reinicia el reloj de silencio)')

      // ── D8a: el formulario web con otro lead del mismo teléfono reutiliza ese cliente creado por conversión ──
      const webC = await proyecto.crearClienteYPropuestaDesdeLead(leadC2)
      assert.equal(webC?.clienteId, primera.id, 'web reutiliza el cliente creado por la conversión de ERP')
      const [{ n: nC }] = await raw<{ n: number }[]>`SELECT count(*)::int AS n FROM clientes WHERE telefono = ${TEL_C}`
      assert.equal(nC, 1, 'los dos caminos dejan un solo cliente para ese teléfono')

      // ── Sin teléfono no hay llave: se crea un cliente con rótulo ──
      const sinTel = await acciones.convertirLeadEnClienteAction({ leadId: leadSinTel })
      assert.equal(sinTel?.nombre, 'Sin teléfono', 'sin teléfono el cliente toma el nombre del lead')

      // ── D8b: asociación. Proyecto de Beto (ya tiene propuesta), cliente B ──
      const proyectoB = webB!.proyectoId
      const leadDescartado = await lead('Dani descartada', '573100000004', 'descartado')
      const leadNuevo = await lead('Nico nuevo', '573100000005', 'nuevo_lead')
      const leadContactado = await lead('Lu contactada', '573100000006', 'contactado')

      // Asociar un proyecto (cotización hecha) reactiva un descartado: ya no es un lead descartado.
      const enDescartado = await acciones.asociarLeadAClienteAction({ leadId: leadDescartado, clienteId: cB.id, proyectoId: proyectoB })
      assert.equal(enDescartado?.etapa, 'cotizado', 'asociar un proyecto a un descartado lo pasa a cotizado')
      assert.equal(enDescartado?.clienteId, cB.id, 'el enlace de cliente sí se guarda')

      // Sin matriz: nuevo_lead -> cotizado directo, sin pasar por contactado.
      const enNuevo = await acciones.asociarLeadAClienteAction({ leadId: leadNuevo, clienteId: cB.id, proyectoId: proyectoB })
      assert.equal(enNuevo?.etapa, 'cotizado', 'nuevo_lead -> cotizado directo es válido (sin matriz)')

      const enContactado = await acciones.asociarLeadAClienteAction({ leadId: leadContactado, clienteId: cB.id, proyectoId: proyectoB })
      assert.equal(enContactado?.etapa, 'cotizado', 'contactado -> cotizado sí es válido')

      // ── D8b: conversión de contrato ──
      // El contrato debe existir: eventos_conversion_offline.contrato_id tiene FK.
      const [ctr] = await raw<{ id: string }[]>`INSERT INTO contratos (proyecto_id, codigo_contrato, valor_total) VALUES (${proyectoB}, 'PRUEBA-WS6-CTR-1', 1000000) RETURNING id`
      const leadDescartadoGclid = await lead('Dani con clic', '573100000007', 'descartado', 'gclid-prueba-1')
      await raw`UPDATE leads SET proyecto_id = ${proyectoB} WHERE id = ${leadDescartadoGclid}`
      // Descartado con clic: un contrato firmado manda desde cualquier etapa. Encola el evento y mueve la etapa.
      const encolado = await conversion.registrarConversionOfflineDeContrato(
        { id: ctr.id, proyectoId: proyectoB, valorTotal: '1000000' },
        leadDescartadoGclid,
      )
      assert.equal(encolado, true, 'la conversión de un descartado con clic se encola')
      const [{ n: eventos }] = await raw<{ n: number }[]>`SELECT count(*)::int AS n FROM eventos_conversion_offline WHERE lead_id = ${leadDescartadoGclid}`
      assert.equal(eventos, 1, 'queda un evento de conversión pendiente')
      const [etapaDescartado] = await raw<{ etapa: string }[]>`SELECT etapa::text AS etapa FROM leads WHERE id = ${leadDescartadoGclid}`
      assert.equal(etapaDescartado.etapa, 'contrato_firmado', 'descartado -> contrato_firmado sí ocurre (el lead firmó)')

      const leadCotizadoGclid = await lead('Eva con clic', '573100000008', 'cotizado', 'gclid-prueba-2')
      await raw`UPDATE leads SET proyecto_id = ${proyectoB} WHERE id = ${leadCotizadoGclid}`
      await conversion.registrarConversionOfflineDeContrato(
        { id: ctr.id, proyectoId: proyectoB, valorTotal: '1000000' },
        leadCotizadoGclid,
      )
      const [etapaCotizado] = await raw<{ etapa: string }[]>`SELECT etapa::text AS etapa FROM leads WHERE id = ${leadCotizadoGclid}`
      assert.equal(etapaCotizado.etapa, 'contrato_firmado', 'cotizado -> contrato_firmado sí ocurre')

      // Asociación con el contrato real del proyecto: desde descartado también pasa a contrato_firmado.
      const leadDescartadoAsoc = await lead('Fer descartado', '573100000009', 'descartado')
      const firmadoAsoc = await acciones.asociarLeadAClienteAction({ leadId: leadDescartadoAsoc, clienteId: cB.id, proyectoId: proyectoB })
      assert.equal(firmadoAsoc?.etapa, 'contrato_firmado', 'descartado + contrato del proyecto -> contrato_firmado')
      assert.equal(firmadoAsoc?.clienteId, cB.id, 'la asociación enlaza el cliente')

      // Repetir la misma asociación en un lead ya firmado no reescribe updated_at (no reinicia el reloj).
      const [antesRepetir] = await raw<{ updated_at: string }[]>`SELECT updated_at::text AS updated_at FROM leads WHERE id = ${leadDescartadoAsoc}`
      await acciones.asociarLeadAClienteAction({ leadId: leadDescartadoAsoc, clienteId: cB.id, proyectoId: proyectoB })
      const [despuesRepetir] = await raw<{ updated_at: string }[]>`SELECT updated_at::text AS updated_at FROM leads WHERE id = ${leadDescartadoAsoc}`
      assert.equal(despuesRepetir.updated_at, antesRepetir.updated_at, 'repetir la asociación no toca updated_at')

      console.log('ok   leads-cliente: D8a (mismo cliente por teléfono en ambos caminos) y D8b (reglas de etapa en asociación y conversión)')
    } finally {
      await dbClient.client.end()
    }
  } finally {
    await raw.end()
    await base.destruir()
    console.log(`base ${base.nombre} destruida`)
  }
}

main().catch((e) => {
  console.error('FAIL leads-cliente\n', e instanceof Error ? e.message : e)
  process.exit(1)
})
