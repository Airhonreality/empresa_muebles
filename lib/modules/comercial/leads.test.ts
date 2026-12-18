import assert from 'node:assert/strict'
import {
  LEAD_ETAPAS,
  UMBRALES_RIESGO_LEAD,
  esLeadEtapa,
  etapaTrasAsociar,
  evaluarRiesgoLead,
  motivoBloqueoCambioEtapa,
  type LeadParaEvaluar,
} from './leads'

const AHORA = '2026-10-01T12:00:00.000Z'

function horasAtras(horas: number): string {
  return new Date(Date.parse(AHORA) - horas * 3_600_000).toISOString()
}

function lead(over: Partial<LeadParaEvaluar> = {}): LeadParaEvaluar {
  const base: LeadParaEvaluar = {
    etapa: 'cotizado',
    createdAt: horasAtras(100),
    updatedAt: AHORA,
    proyectoId: 'proj-1',
  }
  return { ...base, ...over }
}

function run(): void {
  // --- esLeadEtapa: espejo del enum de BD -------------------------------------
  assert.equal(LEAD_ETAPAS.length, 6, 'el enum tiene 6 etapas')
  assert.equal(esLeadEtapa('cotizado'), true, 'etapa válida')
  assert.equal(esLeadEtapa('descartado'), true, 'descartado es una etapa válida')
  assert.equal(esLeadEtapa('en_revision'), false, 'estado de proyecto no es de lead')
  assert.equal(esLeadEtapa(null), false, 'null no es etapa')

  // --- etapaTrasAsociar: sin matriz, movimientos libres ----------------------
  // Asociar solo con proyecto: nuevo_lead pasa directo a cotizado (no hay que pasar por contactado).
  assert.equal(etapaTrasAsociar('nuevo_lead', { conContrato: false, conProyecto: true }), 'cotizado', 'nuevo_lead -> cotizado directo')
  assert.equal(etapaTrasAsociar('contactado', { conContrato: false, conProyecto: true }), 'cotizado', 'contactado -> cotizado')
  assert.equal(etapaTrasAsociar('asesoria_agendada', { conContrato: false, conProyecto: true }), 'cotizado', 'asesoría -> cotizado')
  assert.equal(etapaTrasAsociar('cotizado', { conContrato: false, conProyecto: true }), 'cotizado', 'ya cotizado no cambia')
  // Una cotización hecha para un lead descartado lo reactiva a cotizado; un contrato firmado no se degrada.
  assert.equal(etapaTrasAsociar('descartado', { conContrato: false, conProyecto: true }), 'cotizado', 'descartado con cotización vuelve a cotizado')
  assert.equal(etapaTrasAsociar('contrato_firmado', { conContrato: false, conProyecto: true }), 'contrato_firmado', 'contrato firmado no se degrada')
  assert.equal(etapaTrasAsociar('nuevo_lead', { conContrato: false, conProyecto: false }), 'nuevo_lead', 'sin proyecto no cambia')

  // Contrato firmado manda desde cualquier etapa, incluida descartado.
  for (const etapa of LEAD_ETAPAS) {
    assert.equal(
      etapaTrasAsociar(etapa, { conContrato: true, conProyecto: true }),
      'contrato_firmado',
      `${etapa} + contrato -> contrato_firmado`,
    )
  }

  // --- motivoBloqueoCambioEtapa: control manual libre, R-contrato ------------
  assert.equal(motivoBloqueoCambioEtapa('nuevo_lead', 'descartado'), null, 'movimiento libre entre etapas')
  assert.equal(motivoBloqueoCambioEtapa('descartado', 'cotizado'), null, 'reactivar un descartado es libre')
  assert.equal(motivoBloqueoCambioEtapa('cotizado', 'contrato_firmado'), null, 'marcar firmado a mano se permite')
  assert.equal(motivoBloqueoCambioEtapa('contrato_firmado', 'contrato_firmado'), null, 'sin cambio no bloquea')
  for (const destino of LEAD_ETAPAS.filter((e) => e !== 'contrato_firmado')) {
    assert.notEqual(motivoBloqueoCambioEtapa('contrato_firmado', destino), null, `contrato_firmado no baja a ${destino}`)
  }

  // --- evaluarRiesgoLead: regla 1, la del incidente ---------------------------
  const enSilencio = evaluarRiesgoLead(
    lead({ etapa: 'cotizado', updatedAt: horasAtras(49) }),
    AHORA,
  )
  assert.equal(enSilencio?.nivel, 'critico', '49 h cotizado es crítico')
  assert.equal(enSilencio?.regla, 'lead_cotizado_silencio_horas', 'dispara la regla 1')
  assert.equal(enSilencio?.horasTranscurridas, 49, 'horas redondeadas hacia abajo')

  // Exactamente en el umbral ya es crítico (límite inclusivo).
  assert.equal(evaluarRiesgoLead(lead({ etapa: 'cotizado', updatedAt: horasAtras(48) }), AHORA)?.nivel, 'critico', 'en el umbral ya es crítico')
  assert.equal(evaluarRiesgoLead(lead({ etapa: 'cotizado', updatedAt: horasAtras(47) }), AHORA), null, '47 h todavía no')

  // El reloj es el último toque, no la creación: un lead cotizado hace 200 h que se tocó
  // hace 2 h NO es riesgo de abandono.
  assert.equal(
    evaluarRiesgoLead(lead({ etapa: 'cotizado', createdAt: horasAtras(200), updatedAt: horasAtras(2) }), AHORA),
    null,
    'silencio se cuenta desde updatedAt',
  )

  // --- descartado fuera del detector, y vuelve a entrar al cotizarse ----------
  assert.equal(
    evaluarRiesgoLead(lead({ etapa: 'descartado', updatedAt: horasAtras(500) }), AHORA),
    null,
    'descartado no entra al detector aunque lleve 500 h sin tocarse',
  )
  assert.equal(
    evaluarRiesgoLead(lead({ etapa: 'descartado', createdAt: horasAtras(500), updatedAt: horasAtras(500) }), AHORA),
    null,
    'descartado tampoco cae en la regla de nuevo sin contacto',
  )
  assert.equal(
    evaluarRiesgoLead(lead({ etapa: 'cotizado', updatedAt: horasAtras(60) }), AHORA)?.regla,
    'lead_cotizado_silencio_horas',
    'un descartado que vuelve a cotizado sí entra al detector',
  )

  // --- evaluarRiesgoLead: regla 2, contrato sin proyecto ----------------------
  const firmado = evaluarRiesgoLead(lead({ etapa: 'contrato_firmado', proyectoId: null }), AHORA)
  assert.equal(firmado?.nivel, 'critico', 'firma sin proyecto es crítico')
  assert.equal(firmado?.regla, 'lead_contrato_sin_proyecto', 'dispara la regla 2')
  assert.equal(
    evaluarRiesgoLead(lead({ etapa: 'contrato_firmado', proyectoId: 'proj-1' }), AHORA),
    null,
    'firma con proyecto no es riesgo',
  )

  // --- evaluarRiesgoLead: regla 3, nuevo sin contacto ------------------------
  const nuevo = evaluarRiesgoLead(
    lead({ etapa: 'nuevo_lead', createdAt: horasAtras(24), updatedAt: horasAtras(24) }),
    AHORA,
  )
  assert.equal(nuevo?.nivel, 'atencion', '24 h sin contacto es atención, no crítico')
  assert.equal(nuevo?.regla, 'lead_nuevo_sin_contacto_horas', 'dispara la regla 3')

  // --- no falsos positivos en etapas sanas ------------------------------------
  assert.equal(evaluarRiesgoLead(lead({ etapa: 'contactado' }), AHORA), null, 'contactado no es riesgo')
  assert.equal(evaluarRiesgoLead(lead({ etapa: 'asesoria_agendada' }), AHORA), null, 'asesoría agendada no es riesgo')

  // --- datos sucios no rompen -----------------------------------------------
  assert.equal(evaluarRiesgoLead(lead({ etapa: 'cotizado', updatedAt: 'no-fecha' }), AHORA), null, 'fecha inválida no inventa riesgo')
  assert.equal(evaluarRiesgoLead(lead({ etapa: 'inventada' }), AHORA), null, 'etapa desconocida se ignora')
  // Marca en el futuro → 0 h, nunca negativo ni NaN.
  assert.equal(evaluarRiesgoLead(lead({ etapa: 'cotizado', updatedAt: horasAtras(-50) }), AHORA), null, 'marca futura no dispara')

  // --- umbrales configurables -------------------------------------------------
  const holgado = evaluarRiesgoLead(lead({ etapa: 'cotizado', updatedAt: horasAtras(49) }), AHORA, {
    ...UMBRALES_RIESGO_LEAD,
    cotizadoSilencioHoras: 72,
  })
  assert.equal(holgado, null, 'subir el umbral silencia la regla')

  console.log('OK lib/modules/comercial/leads.test.ts')
}

run()
