// Prueba de integración de `cambiarEtapaLeadAction` (control manual de etapa desde la cotización, 2026-12-18).
// Base efímera. Correr: PRUEBA_INT_DATABASE_URL=<postgres efímero> npx tsx lib/data/__pruebas__/cambiar-etapa-lead.integracion.ts
// (o el orquestador `npx tsx scripts/test-integracion.ts`, que levanta el Postgres efímero solo).
// Los módulos de aplicación leen DATABASE_URL al cargarse: se fija la base efímera ANTES de importarlos.
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import postgres from 'postgres'
import { crearBaseEfimera, verificarUrlSegura } from '../../db/__pruebas__/base-efimera'

const SESION = { usuarioId: null, personaId: null, nombre: 'Prueba cambio etapa', email: 'etapa@prueba.test', rol: 'admin' }

async function main() {
  const base = await crearBaseEfimera('cambioetapa')
  verificarUrlSegura(base.url)
  const raw = postgres(base.url, { prepare: false, max: 1 })
  try {
    let contadorTel = 0
    const lead = async (nombre: string, etapa: string) => {
      const tel = `57320000${String(++contadorTel).padStart(4, '0')}`
      const [r] = await raw<{ id: string }[]>`INSERT INTO leads (nombre, telefono_whatsapp, etapa)
        VALUES (${nombre}, ${tel}, ${etapa}::estado_lead) RETURNING id`
      return r.id
    }
    const etapaDe = async (id: string) => {
      const [r] = await raw<{ etapa: string }[]>`SELECT etapa::text AS etapa FROM leads WHERE id = ${id}`
      return r.etapa
    }
    const updatedAtDe = async (id: string) => {
      const [r] = await raw<{ updated_at: string }[]>`SELECT updated_at::text AS updated_at FROM leads WHERE id = ${id}`
      return r.updated_at
    }

    process.env.DATA_IMPL = 'drizzle'
    process.env.DATABASE_URL = base.url
    process.env.SESSION_SECRET ??= randomBytes(32).toString('hex')
    const rutaSesion = require.resolve('../../auth/session')
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const sesionReal = require(rutaSesion) as Record<string, unknown>
    require.cache[rutaSesion]!.exports = { ...sesionReal, requireSesionEmpleado: async () => SESION }

    const acciones = await import('../actions/leads')
    const dbClient = await import('../../db/client')
    assert.equal(process.env.DATABASE_URL, base.url, 'la app apunta a la base efímera')

    try {
      // ── Movimiento libre entre etapas (sin matriz), incluido retroceso fuera de contrato ──
      const l1 = await lead('Libre 1', 'nuevo_lead')
      const a1 = await acciones.cambiarEtapaLeadAction({ leadId: l1, etapa: 'asesoria_agendada' })
      assert.equal(a1.etapa, 'asesoria_agendada', 'nuevo_lead -> asesoria_agendada devuelve el lead actualizado')
      assert.equal(await etapaDe(l1), 'asesoria_agendada', 'la etapa queda escrita en la base')
      await acciones.cambiarEtapaLeadAction({ leadId: l1, etapa: 'descartado' })
      assert.equal(await etapaDe(l1), 'descartado', 'se puede descartar')
      await acciones.cambiarEtapaLeadAction({ leadId: l1, etapa: 'contactado' })
      assert.equal(await etapaDe(l1), 'contactado', 'un descartado vuelve a contactado (movimiento libre)')

      // ── Marcar contrato_firmado a mano desde cualquier etapa ──
      const l2 = await lead('Firma manual', 'cotizado')
      const a2 = await acciones.cambiarEtapaLeadAction({ leadId: l2, etapa: 'contrato_firmado' })
      assert.equal(a2.etapa, 'contrato_firmado', 'cotizado -> contrato_firmado a mano se permite')

      // ── R-contrato: un lead firmado no baja a ninguna otra etapa ──
      for (const destino of ['nuevo_lead', 'contactado', 'asesoria_agendada', 'cotizado', 'descartado']) {
        await assert.rejects(
          () => acciones.cambiarEtapaLeadAction({ leadId: l2, etapa: destino }),
          /contrato firmado/,
          `contrato_firmado no baja a ${destino}`,
        )
      }
      assert.equal(await etapaDe(l2), 'contrato_firmado', 'tras los rechazos la etapa sigue firmada')

      // ── Sin cambio: no escribe y no reinicia el reloj de silencio ──
      const l3 = await lead('Sin cambio', 'cotizado')
      const antes = await updatedAtDe(l3)
      const mismo = await acciones.cambiarEtapaLeadAction({ leadId: l3, etapa: 'cotizado' })
      assert.equal(mismo.etapa, 'cotizado', 'misma etapa devuelve el lead tal cual')
      assert.equal(await updatedAtDe(l3), antes, 'misma etapa no toca updated_at')

      // ── Un cambio real sí mueve updated_at (el lead tuvo un toque real) ──
      await raw`UPDATE leads SET updated_at = now() - interval '3 days' WHERE id = ${l3}`
      const viejo = await updatedAtDe(l3)
      await acciones.cambiarEtapaLeadAction({ leadId: l3, etapa: 'contactado' })
      assert.notEqual(await updatedAtDe(l3), viejo, 'un cambio real sí mueve updated_at')

      // ── Errores claros ──
      await assert.rejects(
        () => acciones.cambiarEtapaLeadAction({ leadId: l3, etapa: 'en_revision' }),
        /Etapa de lead no válida/,
        'una etapa fuera del enum se rechaza',
      )
      await assert.rejects(
        () => acciones.cambiarEtapaLeadAction({ leadId: '00000000-0000-4000-8000-000000000000', etapa: 'contactado' }),
        /El lead no existe/,
        'un lead inexistente da error claro',
      )

      // ── obtenerLeadDeProyectoAction (lectura del desplegable de etapa en la cotización) ──
      const pLigado = '11111111-0000-4000-8000-0000000000c1'
      const pVacio = '11111111-0000-4000-8000-0000000000c2'
      const pDos = '11111111-0000-4000-8000-0000000000c3'
      await raw`INSERT INTO proyectos (id, nombre_proyecto, codigo, estado) VALUES
        (${pLigado}, 'Proyecto con lead', 'COT-PRUEBA-LEAD-1', 'cotizado'),
        (${pVacio}, 'Proyecto sin lead', 'COT-PRUEBA-LEAD-2', 'cotizado'),
        (${pDos}, 'Proyecto con dos leads', 'COT-PRUEBA-LEAD-3', 'cotizado')`
      const ligarLead = async (nombre: string, etapa: string, proyectoId: string, creado: string) => {
        const id = await lead(nombre, etapa)
        await raw`UPDATE leads SET proyecto_id = ${proyectoId}, created_at = ${creado}::timestamptz WHERE id = ${id}`
        return id
      }

      const unico = await ligarLead('Ligado único', 'cotizado', pLigado, '2026-01-10T00:00:00Z')
      const ligado = await acciones.obtenerLeadDeProyectoAction({ proyectoId: pLigado })
      assert.equal(ligado?.id, unico, 'devuelve el lead ligado al proyecto')
      assert.equal(ligado?.proyectoId, pLigado, 'el lead devuelto apunta al proyecto pedido')

      assert.equal(
        await acciones.obtenerLeadDeProyectoAction({ proyectoId: pVacio }),
        null,
        'un proyecto sin lead ligado devuelve null',
      )

      const antiguo = await ligarLead('Viejo', 'nuevo_lead', pDos, '2026-01-01T00:00:00Z')
      const reciente = await ligarLead('Reciente', 'contactado', pDos, '2026-03-01T00:00:00Z')
      const masReciente = await acciones.obtenerLeadDeProyectoAction({ proyectoId: pDos })
      assert.equal(masReciente?.id, reciente, 'con dos leads ligados devuelve el más reciente por created_at')
      assert.notEqual(masReciente?.id, antiguo, 'no devuelve el más antiguo')

      console.log('ok   cambiar-etapa-lead: movimiento libre, R-contrato, sin-cambio no escribe, errores claros')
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
  console.error('FAIL cambiar-etapa-lead\n', e instanceof Error ? e.message : e)
  process.exit(1)
})
