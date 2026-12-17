// Prueba de integración de propuestasPendientes (lib/asistente/repositorio.ts, decisión D9 de docs/mision_fase2.md):
// solo se listan propuestas pendientes NO vencidas (venceEn > ahora). El filtro es de lectura: no modifica la base.
// Base efímera: npm run test:integracion (lo orquesta scripts/test-integracion.ts), o PRUEBA_INT_DATABASE_URL.
import assert from 'node:assert/strict'
import postgres from 'postgres'
import { crearBaseEfimera, verificarUrlSegura } from '../../db/__pruebas__/base-efimera'
import { AHORA, SEMBRADO, sembrar } from '../../db/__pruebas__/m2-datos'
import { prepararAcciones } from '../../db/__pruebas__/acciones-prueba'

const MINUTO = 60_000

async function main() {
  const base = await crearBaseEfimera('propuestaspend')
  const raw = postgres(verificarUrlSegura(base.url), { prepare: false, max: 2 })
  let acciones: Awaited<ReturnType<typeof prepararAcciones>> | null = null
  try {
    await sembrar(raw)
    // prepararAcciones apunta DATABASE_URL a la base efímera: el repositorio usa el cliente `db` de lib/db/client.
    acciones = await prepararAcciones(base.url)
    const { propuestasPendientes } = await import('../../asistente/repositorio')

    const iso = (ms: number) => new Date(ms).toISOString()
    const insertar = async (resumen: string, venceEn: string, estado = 'pendiente') => {
      const [r] = await raw<{ id: string }[]>`INSERT INTO propuestas_asistente
        (conversacion_id, usuario_id, herramienta, entrada, resumen, estado, vence_en)
        VALUES (${SEMBRADO.conversacion}, ${SEMBRADO.usuario}, 'herramienta_prueba', '{}'::jsonb, ${resumen}, ${estado}::estado_propuesta_asistente, ${venceEn})
        RETURNING id`
      return r.id
    }

    const vigente = await insertar('vigente (vence en 1 h)', iso(AHORA.getTime() + 60 * MINUTO))
    const justoAhora = await insertar('vence exactamente ahora', iso(AHORA.getTime()))
    const vencida = await insertar('vencida (venció hace 1 min)', iso(AHORA.getTime() - MINUTO))
    const ejecutada = await insertar('ejecutada (no pendiente)', iso(AHORA.getTime() + 60 * MINUTO), 'ejecutada')

    const listadas = await propuestasPendientes(SEMBRADO.conversacion, SEMBRADO.usuario, AHORA)
    assert.ok(listadas, 'la conversación es del usuario: devuelve lista')
    const ids = listadas.map((p) => p.id)
    assert.deepEqual(ids, [vigente], 'solo la pendiente con venceEn > ahora')
    assert.ok(!ids.includes(vencida), 'una propuesta vencida no se lista')
    assert.ok(!ids.includes(justoAhora), 'venceEn == ahora ya cuenta como vencida')
    assert.ok(!ids.includes(ejecutada), 'una propuesta ya resuelta no se lista')

    // Otro usuario no ve la conversación ajena.
    const ajeno = await propuestasPendientes(SEMBRADO.conversacion, '00000000-0000-4000-8000-00000000ffff', AHORA)
    assert.equal(ajeno, null, 'conversación ajena: null')

    // El filtro no modifica la base: la vencida sigue en estado pendiente.
    const [fila] = await raw<{ estado: string }[]>`SELECT estado::text AS estado FROM propuestas_asistente WHERE id = ${vencida}`
    assert.equal(fila.estado, 'pendiente', 'listar no cambia el estado de la propuesta vencida')

    console.log('ok   propuestas-pendientes: solo se listan pendientes con venceEn > ahora')
  } finally {
    if (acciones) await acciones.cerrar()
    await raw.end()
    await base.destruir()
    console.log(`base ${base.nombre} destruida`)
  }
}

main().catch((e) => {
  console.error('FAIL propuestas-pendientes\n', e instanceof Error ? e.message : e)
  process.exit(1)
})
