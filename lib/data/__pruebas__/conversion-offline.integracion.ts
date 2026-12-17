// Prueba de integración de la conversión offline de contrato firmado (t-188/t-189, WS6 / D8).
// Cubre lib/data/conversion-offline.ts contra Postgres efímero real:
//  - cotizado con clic de Google -> contrato_firmado: encola el evento y mueve la etapa;
//  - re-ejecutar la misma conversión es idempotente (no duplica el evento, no mueve nada más);
//  - descartado -> contrato_firmado: la etapa NO se mueve (matriz D8b). El evento SÍ queda encolado:
//    es el diseño actual (un contrato firmado es un hecho aunque la etapa no avance) y lo fija también
//    lib/data/__pruebas__/leads-cliente.integracion.ts. Ver nota en el caso.
//  - lead sin identificador de clic: no encola nada.
// Base efímera: npm run test:integracion (lo orquesta scripts/test-integracion.ts), o PRUEBA_INT_DATABASE_URL.
import assert from 'node:assert/strict'
import postgres from 'postgres'
import { crearBaseEfimera, verificarUrlSegura } from '../../db/__pruebas__/base-efimera'
import { SEMBRADO, sembrar } from '../../db/__pruebas__/m2-datos'
import { prepararAcciones } from '../../db/__pruebas__/acciones-prueba'

const VALOR = '1500000'

async function main() {
  const base = await crearBaseEfimera('convoffline')
  const raw = postgres(verificarUrlSegura(base.url), { prepare: false, max: 2 })
  let acciones: Awaited<ReturnType<typeof prepararAcciones>> | null = null
  try {
    await sembrar(raw)
    // prepararAcciones apunta DATABASE_URL a la base efímera: conversion-offline usa el cliente `db` de lib/db/client.
    acciones = await prepararAcciones(base.url)
    const conversion = await import('../conversion-offline')

    let contador = 0
    const lead = async (nombre: string, etapa: string, gclid: string | null) => {
      contador++
      const [r] = await raw<{ id: string }[]>`INSERT INTO leads (nombre, telefono_whatsapp, etapa, gclid, proyecto_id)
        VALUES (${nombre}, ${'57310000' + String(contador).padStart(4, '0')}, ${etapa}::estado_lead, ${gclid}, ${SEMBRADO.proyecto})
        RETURNING id`
      return r.id
    }
    const contrato = async (codigo: string) => {
      const [r] = await raw<{ id: string }[]>`INSERT INTO contratos (proyecto_id, codigo_contrato, valor_total)
        VALUES (${SEMBRADO.proyecto}, ${codigo}, ${VALOR}) RETURNING id`
      return r.id
    }
    const etapaDe = async (leadId: string) =>
      (await raw<{ etapa: string }[]>`SELECT etapa::text AS etapa FROM leads WHERE id = ${leadId}`)[0].etapa
    const eventosDe = async (leadId: string) =>
      (await raw<{ n: number }[]>`SELECT count(*)::int AS n FROM eventos_conversion_offline WHERE lead_id = ${leadId}`)[0].n
    const llamar = (contratoId: string, leadId: string) =>
      conversion.registrarConversionOfflineDeContrato({ id: contratoId, proyectoId: SEMBRADO.proyecto, valorTotal: VALOR }, leadId)

    // ── Etapa válida: cotizado -> contrato_firmado ──
    const ctr1 = await contrato('PRUEBA-CONV-1')
    const cotizado = await lead('Ana cotizada', 'cotizado', 'gclid-conv-1')

    assert.equal(await llamar(ctr1, cotizado), true, 'cotizado con clic encola la conversión')
    assert.equal(await etapaDe(cotizado), 'contrato_firmado', 'cotizado -> contrato_firmado avanza la etapa')
    const [evento] = await raw<{ nombre_evento_google: string; estado_envio: string; valor_conversion: string; gclid_usado: string; contrato_id: string }[]>`
      SELECT nombre_evento_google, estado_envio::text AS estado_envio, valor_conversion::text AS valor_conversion, gclid_usado, contrato_id
      FROM eventos_conversion_offline WHERE lead_id = ${cotizado}`
    assert.equal(evento.nombre_evento_google, 'contrato_firmado')
    assert.equal(evento.estado_envio, 'pendiente')
    assert.equal(Number(evento.valor_conversion), Number(VALOR), 'el valor del evento es el del contrato')
    assert.equal(evento.gclid_usado, 'gclid-conv-1')
    assert.equal(evento.contrato_id, ctr1)

    // ── Idempotencia: repetir no duplica el evento ni vuelve a mover la etapa ──
    assert.equal(await llamar(ctr1, cotizado), false, 'la segunda llamada no encola de nuevo')
    assert.equal(await eventosDe(cotizado), 1, 'queda un solo evento para (lead, contrato)')
    assert.equal(await etapaDe(cotizado), 'contrato_firmado')

    // ── Descartado: la etapa no sale de descartado (D8b) ──
    // Nota: el evento sí se encola (diseño actual, ver cabecera). Lo que este caso garantiza es que la etapa no cambia.
    const ctr2 = await contrato('PRUEBA-CONV-2')
    const descartado = await lead('Beto descartado', 'descartado', 'gclid-conv-2')
    assert.equal(await llamar(ctr2, descartado), true, 'el evento se encola aunque la etapa no se mueva')
    assert.equal(await etapaDe(descartado), 'descartado', 'descartado -> contrato_firmado no ocurre')
    assert.equal(await eventosDe(descartado), 1)

    // ── Sin identificador de clic: nada que subir a Ads ──
    const ctr3 = await contrato('PRUEBA-CONV-3')
    const organico = await lead('Carla orgánica', 'cotizado', null)
    assert.equal(await llamar(ctr3, organico), false, 'lead orgánico no encola')
    assert.equal(await eventosDe(organico), 0)
    assert.equal(await etapaDe(organico), 'cotizado', 'lead orgánico no cambia de etapa')

    console.log('ok   conversion-offline: cotizado avanza, idempotente, descartado no mueve etapa, orgánico no encola')
  } finally {
    if (acciones) await acciones.cerrar()
    await raw.end()
    await base.destruir()
    console.log(`base ${base.nombre} destruida`)
  }
}

main().catch((e) => {
  console.error('FAIL conversion-offline\n', e instanceof Error ? e.message : e)
  process.exit(1)
})
