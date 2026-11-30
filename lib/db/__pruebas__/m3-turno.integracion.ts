// Turno del chat por la ruta HTTP (plan M3, paso 3) contra base efímera con las migraciones reales.
// Recorrido: turnoHttp (manejador HTTP real de lib/asistente/ruta.ts) -> atenderMensaje -> bucleChat (lib/ops)
// -> núcleo lib/ops contra la base. El modelo es SIMULADO: pide finanzas.cuentas, usa el id devuelto y propone un
// movimiento. Después se confirma con el adaptador de interfaz y se verifica por id en base.
// Fuera de la prueba (se sustituye por la misma forma): la clave del proveedor y el modelo real (red), la
// configuración (valores fijos) y el registro de uso (memoria). El resto del camino es el real.
// La app lee DATABASE_URL al cargarse: la base efímera se fija ANTES de importar los módulos.
import assert from 'node:assert/strict'
import postgres from 'postgres'
import { MockLanguageModelV4 } from 'ai/test'
import { crearBaseEfimera, verificarUrlSegura } from './base-efimera'
import { SEMBRADO, sembrar } from './m2-datos'
import type { SesionEmpleado } from '../../auth/session'
import { VARIABLE_TOPE_MOVIMIENTO } from '../../ops/entidades/finanzas'

const SESION: SesionEmpleado = { usuarioId: SEMBRADO.usuario, personaId: null, nombre: 'Prueba M3', email: 'm2-admin@prueba.test', rol: 'admin' }

const usage = () => ({
  inputTokens: { total: 10, noCache: 10, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 5, text: 5, reasoning: undefined },
})
const texto = (t: string) => ({ content: [{ type: 'text' as const, text: t }], finishReason: { unified: 'stop' as const, raw: undefined }, usage: usage(), warnings: [] })
const herramienta = (nombre: string, entrada: unknown) => ({
  content: [{ type: 'tool-call' as const, toolCallId: `call-${nombre}-${Math.random()}`, toolName: nombre, input: JSON.stringify(entrada) }],
  finishReason: { unified: 'tool-calls' as const, raw: undefined },
  usage: usage(),
  warnings: [],
})

function salidasPrevias(prompt: Array<{ role: string; content?: unknown }>): string[] {
  const salidas: string[] = []
  for (const m of prompt) {
    if (m.role !== 'tool' || !Array.isArray(m.content)) continue
    for (const c of m.content as Array<{ type: string; output?: { value?: unknown } }>) {
      if (c.type === 'tool-result' && typeof c.output?.value === 'string') salidas.push(c.output.value)
    }
  }
  return salidas
}

/** Modelo simulado: 1) busca cuentas; 2) usa el id de la búsqueda para proponer; 3) responde. */
function modeloSimulado() {
  return new MockLanguageModelV4({
    doGenerate: async (opciones) => {
      const previas = salidasPrevias(opciones.prompt as unknown as Array<{ role: string; content?: unknown }>)
      if (previas.length === 0) return herramienta('ejecutar', { dominio: 'finanzas', operacion: 'cuentas', argumentos: {} })
      if (previas.length === 1) {
        const cuentas = (JSON.parse(previas[0]) as { cuentas: Array<{ id: string; etiqueta: string }> }).cuentas
        const caja = cuentas.find((c) => c.id === SEMBRADO.cuentaCaja)
        assert.ok(caja, 'la búsqueda devuelve la caja sembrada')
        return herramienta('ejecutar', {
          dominio: 'finanzas',
          operacion: 'movimiento_registrar',
          argumentos: { cuentaId: caja.id, tipo: 'entrada', monto: '25000', fecha: '2026-11-20', descripcion: 'Anticipo por turno' },
        })
      }
      return texto('Dejé el movimiento propuesto; confírmalo para aplicarlo.')
    },
  })
}

async function main() {
  const base = await crearBaseEfimera('m3turno')
  process.env.DATABASE_URL = verificarUrlSegura(base.url)
  const previoTope = process.env[VARIABLE_TOPE_MOVIMIENTO]
  process.env[VARIABLE_TOPE_MOVIMIENTO] = '5000000'
  const raw = postgres(base.url, { prepare: false, max: 2 })
  try {
    await sembrar(raw)
    const { turnoHttp } = await import('../../asistente/ruta')
    const { atenderMensaje } = await import('../../asistente/servicio')
    const { depsProduccion } = await import('../../asistente/repositorio')
    const { resolverPropuestaUi } = await import('../../ops/adaptadores/ui')
    const { depsOpsProduccion } = await import('../../ops/composicion')

    const modelo = modeloSimulado()
    const usos: unknown[] = []
    const { conversaciones } = await import('../../asistente/repositorio')
    const base0 = depsProduccion(undefined)
    // Dependencias del turno: reales salvo modelo, clave del proveedor, configuración y registro de uso.
    const turno = {
      ...base0,
      construirModelo: () => modelo,
      claves: {
        listarClaves: async () => [{ id: '00000000-0000-4000-8000-000000000001', proveedor: 'openrouter' as const, etiqueta: 'prueba', claveCifrada: 'x', orden: 1, estado: 'activa' as const, enfriadaHasta: null }],
        enfriar: async () => {},
        invalidar: async () => {},
        registrarRotacion: async () => {},
      },
      descifrar: () => 'clave-prueba',
      uso: { gastoDelDia: async () => 0, registrarLlamada: async (l: unknown) => { usos.push(l) } },
    }
    const atender = (p: { usuario: SesionEmpleado; conversacionId?: string; mensaje: string }) =>
      atenderMensaje(p, {
        conversaciones,
        cargarConfiguracion: async () => ({
          modelo: { proveedor: 'openrouter', modelo: 'modelo/prueba' },
          temperatura: 0.2,
          maxTokensRespuesta: 1024,
          pasosMaximos: 6,
          herramientasHabilitadas: ['finanzas.cuentas', 'finanzas.movimiento_registrar'],
          topes: { usuarioDiaUsd: 10, globalDiaUsd: 100, alertaFraccion: 0.8 },
          precios: { entradaPorMillon: 1, salidaPorMillon: 1 },
        }),
        turno,
      })

    // 1) Turno por HTTP: el modelo busca y propone.
    const respuesta = await turnoHttp(SESION, { mensaje: 'registra un anticipo de 25.000 en caja' }, atender)
    assert.equal(respuesta.status, 200, JSON.stringify(respuesta.body))
    const cuerpo = respuesta.body as { respuesta: string; conversacionId: string; propuestas?: Array<{ id: string; herramienta: string }> }
    assert.match(cuerpo.respuesta, /Dejé el movimiento propuesto/)
    assert.equal(cuerpo.propuestas?.length, 1, 'el turno devuelve una propuesta')
    const propuestaId = cuerpo.propuestas![0].id
    assert.equal(cuerpo.propuestas![0].herramienta, 'finanzas.movimiento_registrar')
    console.log('ok   turno HTTP: el modelo buscó cuentas, usó el id y dejó una propuesta')

    // 2) En base: la propuesta existe por id, pendiente, en la conversación del turno; ninguna fila de negocio escrita.
    const [prop] = await raw`SELECT id, conversacion_id, estado, herramienta FROM propuestas_asistente WHERE id = ${propuestaId}`
    assert.ok(prop, 'la propuesta existe por id')
    assert.equal(prop.estado, 'pendiente')
    assert.equal(prop.conversacion_id, cuerpo.conversacionId)
    const [{ n: movs }] = await raw<{ n: number }[]>`SELECT count(*)::int AS n FROM movimientos_financieros`
    assert.equal(movs, 0, 'el turno no escribe el movimiento')
    const [{ saldoAntes }] = await raw<{ saldoAntes: string }[]>`SELECT saldo_actual::text AS "saldoAntes" FROM cuentas_financieras WHERE id = ${SEMBRADO.cuentaCaja}`
    assert.equal(Number(saldoAntes), 1000000)
    console.log('ok   propuesta pendiente por id en base; ninguna fila de negocio escrita')

    // 3) Confirmar por el adaptador de interfaz: fila por id y saldo ajustado.
    const sesionConfirma = SESION
    const conf = await resolverPropuestaUi('confirmar', propuestaId, sesionConfirma, depsOpsProduccion)
    assert.equal(conf.estado, 'ejecutada')
    const movimientoId = (conf.resultado as { movimientoId: string }).movimientoId
    const [mov] = await raw`SELECT id, tipo, monto::text AS monto, cuenta_destino_id FROM movimientos_financieros WHERE id = ${movimientoId}`
    assert.ok(mov, 'el movimiento existe por id')
    assert.equal(mov.tipo, 'credito')
    assert.equal(Number(mov.monto), 25000)
    assert.equal(mov.cuenta_destino_id, SEMBRADO.cuentaCaja)
    const [{ saldoDespues }] = await raw<{ saldoDespues: string }[]>`SELECT saldo_actual::text AS "saldoDespues" FROM cuentas_financieras WHERE id = ${SEMBRADO.cuentaCaja}`
    assert.equal(Number(saldoDespues), 1025000)
    const again = await resolverPropuestaUi('confirmar', propuestaId, sesionConfirma, depsOpsProduccion)
    assert.equal(again.sinCambios, true, 'confirmar dos veces no escribe')
    console.log('ok   confirmar por la interfaz: movimiento por id y saldo 1.025.000; segunda confirmación no escribe')

    // 4) Sin sesión, el turno HTTP responde 401 y no llama al modelo.
    const llamadasAntes = modelo.doGenerateCalls.length
    const sinSesion = await turnoHttp(null, { mensaje: 'hola' }, atender)
    assert.equal(sinSesion.status, 401)
    assert.equal(modelo.doGenerateCalls.length, llamadasAntes)
    console.log('ok   sin sesión: 401 y el modelo no se llama')

    assert.ok(usos.some((u) => (u as { herramienta?: string }).herramienta === 'finanzas.cuentas'), 'el registro de uso anota la búsqueda')
    console.log('m3-turno: completo')
  } finally {
    if (previoTope === undefined) delete process.env[VARIABLE_TOPE_MOVIMIENTO]
    else process.env[VARIABLE_TOPE_MOVIMIENTO] = previoTope
    await raw.end({ timeout: 5 })
    await base.destruir()
  }
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
