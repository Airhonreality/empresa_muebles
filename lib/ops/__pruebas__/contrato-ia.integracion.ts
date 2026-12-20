// Contrato por el MCP (área CONTRATOS, orden del Supervisor 2026-12-19). Cada operación corre por HTTP real con el cliente
// oficial del SDK, sobre una base efímera con las migraciones reales. Recorrido:
//   A) lectura: el borrador trae el total de la cotización (con mano de obra), el plan 50/25/25 y el código.
//   B) alta: un plan incompleto se rechaza al proponer (un hito, suma distinta de 100 %, montos fijos que no cuadran);
//      el alta con el borrador se confirma; una segunda alta para la misma cotización se rechaza.
//   C) edición: plazo y garantía; un plan incompleto se rechaza; un plan válido reemplaza al anterior.
//   D) firma (simulada en SQL: el ERP no tiene acción que la registre): plazo, cláusula SEXTA e IVA quedan bloqueados;
//      la garantía sigue permitida.
//   E) cambios de contrato: se registran, se listan, y una descripción corta se rechaza.
//   F) retoma: las fotos que no son URL http(s) se descartan y la anomalía abre un cambio de contrato UNA sola vez.
//   G) condiciones del proyecto (abonos, plazo y garantía del borrador) y revalidación: si la cotización cambia entre la
//      propuesta y la confirmación no se escribe nada, y la propuesta reabre con el valor nuevo.
//   H) procedencia (cotización no buscada) y lectura de una cotización inexistente.
// Ejecutar: PRUEBA_INT_DATABASE_URL=postgres://... npx tsx lib/ops/__pruebas__/contrato-ia.integracion.ts
import assert from 'node:assert/strict'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { randomUUID } from 'node:crypto'
import type { AddressInfo } from 'node:net'
import postgres from 'postgres'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { crearBaseEfimera, verificarUrlSegura } from '../../db/__pruebas__/base-efimera'
import { SEMBRADO, sembrar } from '../../db/__pruebas__/m2-datos'

type Texto = { content: Array<{ type: string; text: string }>; isError?: boolean }
type Respuesta = { ok: boolean; texto: string; json: Record<string, unknown> | null }
type Hito = { tipo: string; monto: string; razon: string }
interface Borrador {
  codigoContrato: string
  fechaContrato: string
  valorTotal: string
  plazoSemanas: number
  garantiaAnios: number
  hitos: Hito[]
}
interface Consulta {
  encontrado: boolean
  contrato: Record<string, unknown> | null
  firmado?: boolean
  borradorSugerido?: Borrador
  tarifasErrores: string[]
  requisitosPendientes: Array<{ campo: string; mensaje: string }>
  listoParaGuardar: boolean
}
interface FilaHito {
  orden: number
  tipo: string
  monto_o_porcentaje: string
  razon: string
}

/** Los importes llegan como texto con decimales ("104000.00"): se comparan como número. */
const numero = (v: unknown): number => Number(v)

function leerCuerpo(req: IncomingMessage): Promise<Buffer> {
  return new Promise((resolver, rechazar) => {
    const trozos: Buffer[] = []
    req.on('data', (t: Buffer) => trozos.push(t))
    req.on('end', () => resolver(Buffer.concat(trozos)))
    req.on('error', rechazar)
  })
}

/** Puente HTTP -> Request de Web para el manejador real. */
async function puente(manejador: (r: Request) => Promise<Response>, req: IncomingMessage, res: ServerResponse) {
  const cuerpo = req.method === 'GET' || req.method === 'DELETE' ? undefined : await leerCuerpo(req)
  const cabeceras = new Headers()
  for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') cabeceras.set(k, v)
  const r = await manejador(new Request(`http://127.0.0.1${req.url ?? '/'}`, { method: req.method, headers: cabeceras, body: cuerpo ? new Uint8Array(cuerpo) : undefined }))
  res.statusCode = r.status
  r.headers.forEach((v, k) => res.setHeader(k, v))
  res.end(Buffer.from(await r.arrayBuffer()))
}

async function conectar(url: URL, token: string): Promise<Client> {
  const cliente = new Client({ name: 'prueba-contrato-ia', version: '1.0.0' })
  const transporte = new StreamableHTTPClientTransport(url, { requestInit: { headers: { Authorization: `Bearer ${token}` } } })
  await cliente.connect(transporte)
  return cliente
}

async function main() {
  const base = await crearBaseEfimera('contratoia')
  process.env.DATABASE_URL = verificarUrlSegura(base.url)
  const raw = postgres(base.url, { prepare: false, max: 2 })
  const servidor = createServer()
  let comprobaciones = 0
  const comprobar = (mensaje: string) => {
    comprobaciones += 1
    console.log(`ok   ${mensaje}`)
  }
  try {
    await sembrar(raw)
    // Mano de obra: 10 jornadas de desarrollo en el espacio sembrado. Sin ellas el contrato valdría solo materiales y la
    // prueba no vería la mano de obra que la pantalla sí incluye.
    await raw`UPDATE espacio_variantes SET jornadas_desarrollo_tecnico = 10 WHERE id = ${SEMBRADO.espacio}`
    // Tarifa de desarrollo: el valor por defecto es 0, así que sin tarifa la mano de obra es cero. Se guarda como el panel
    // de finanzas: texto con pesos enteros (lib/ops/entidades/catalogo-ia.ts, regla pesosEnteros).
    await raw`INSERT INTO parametros (clave, grupo, tipo, valor_texto, unidad, descripcion) VALUES
      ('valor_hora_desarrollador', 'finanzas', 'texto', '50000', 'COP/hora', 'Tarifa de desarrollo (prueba)')`

    // Cotización 2: sin contrato, otro cliente, condiciones comerciales (abonos 60/40, 35 días, garantía de 3 años).
    const cot2 = randomUUID()
    const espacio2 = randomUUID()
    await raw`INSERT INTO proyectos (id, cliente_id, nombre_proyecto, codigo, estado, created_at) VALUES
      (${cot2}, ${SEMBRADO.clienteLopez}, 'Cocina Lopez', 'COT-2026-11-01-02', 'cotizado', '2026-11-02T10:00:00Z')`
    await raw`INSERT INTO espacio_variantes (id, proyecto_id, nombre_espacio, tipo_espacio, activa, orden) VALUES
      (${espacio2}, ${cot2}, 'Cocina secundaria', 'cocina', true, 1)`
    await raw`INSERT INTO items_variante (variante_id, catalogo_id, cantidad, precio_unitario, total_linea) VALUES
      (${espacio2}, ${SEMBRADO.productoBisagra}, 5, 3500, 17500)`
    await raw`UPDATE proyectos SET condiciones_comerciales = ${JSON.stringify({
      abonos: [{ razon: 'Anticipo', porcentaje: 60 }, { razon: 'Entrega', porcentaje: 40 }],
      diasEntrega: 35,
      garantiaAnios: 3,
    })}::jsonb WHERE id = ${cot2}`

    const { manejarMcpOps } = await import('../adaptadores/mcp')
    const { depsMcpOpsProduccion } = await import('../composicion')
    const { cotizacionBuscar } = await import('../entidades/cotizacion')
    const { propuestasConfirmar } = await import('../entidades/propuestas')
    const { OPERACIONES_CONTRATO } = await import('../entidades/contrato')
    const { crearTokenMcp } = await import('../../mcp/tokens')
    const { repositorioTokensMcp } = await import('../../mcp/repositorio-tokens')

    // Operaciones de esta prueba: las de contrato, la búsqueda que alimenta la procedencia y la confirmación. El registro
    // global lo integra el orquestador, no esta prueba.
    const operaciones = [cotizacionBuscar, propuestasConfirmar, ...OPERACIONES_CONTRATO]
    const deps = {
      ...depsMcpOpsProduccion,
      // Sin límite de peticiones en esta prueba: el límite real tiene su propia prueba.
      limite: { incrementar: async () => 1 },
      nucleo: { ...depsMcpOpsProduccion.nucleo, operaciones },
    }
    const depsTokens = { repo: repositorioTokensMcp, ahora: () => new Date() }

    servidor.on('request', (req, res) => {
      puente((r) => manejarMcpOps(r, deps), req, res).catch((e) => {
        res.statusCode = 500
        res.end(String(e))
      })
    })
    await new Promise<void>((ok) => servidor.listen(0, '127.0.0.1', ok))
    const url = new URL(`http://127.0.0.1:${(servidor.address() as AddressInfo).port}/api/mcp`)
    const { token } = await crearTokenMcp(SEMBRADO.usuario, 'prueba contrato-ia', depsTokens)
    const cliente = await conectar(url, token)

    /** Una llamada con tope de 20 s: si el MCP no responde, la prueba falla con el nombre de la operación. */
    const llamar = async (dominio: string, operacion: string, argumentos: Record<string, unknown> = {}): Promise<Respuesta> => {
      let temporizador: ReturnType<typeof setTimeout> | undefined
      const tope = new Promise<never>((_, rechazar) => {
        temporizador = setTimeout(() => rechazar(new Error(`sin respuesta a ${dominio}.${operacion} en 20 s`)), 20_000)
      })
      try {
        const pendiente = cliente.callTool({ name: 'ejecutar', arguments: { dominio, operacion, argumentos } }) as Promise<Texto>
        const r = await Promise.race([pendiente, tope])
        return { ok: !r.isError, texto: r.content[0].text, json: r.isError ? null : (JSON.parse(r.content[0].text) as Record<string, unknown>) }
      } finally {
        clearTimeout(temporizador)
      }
    }

    /** Lectura que debe funcionar; devuelve su resultado. */
    const buscar = async (dominio: string, operacion: string, argumentos: Record<string, unknown> = {}): Promise<Record<string, unknown>> => {
      const r = await llamar(dominio, operacion, argumentos)
      assert.ok(r.ok, `${dominio}.${operacion} debía responder: ${r.texto}`)
      return r.json as Record<string, unknown>
    }

    const consultar = async (cotizacionId: string): Promise<Consulta> =>
      (await buscar('contrato', 'consultar', { cotizacionId })) as unknown as Consulta

    /** Escritura completa por el MCP: propone, confirma y devuelve lo que devolvió aplicar. */
    const escribir = async (dominio: string, operacion: string, argumentos: Record<string, unknown>): Promise<Record<string, unknown>> => {
      const p = await llamar(dominio, operacion, argumentos)
      assert.ok(p.ok, `${dominio}.${operacion} no propuso: ${p.texto}`)
      const c = await llamar('propuestas', 'confirmar', { id: (p.json as { propuestaId: string }).propuestaId })
      assert.ok(c.ok, `${dominio}.${operacion} no confirmó: ${c.texto}`)
      return (c.json as { resultado: Record<string, unknown> }).resultado
    }

    /** La propuesta debe rechazarse al proponer, y el mensaje debe contener el fragmento. */
    const rechaza = async (dominio: string, operacion: string, argumentos: Record<string, unknown>, fragmento: string) => {
      const p = await llamar(dominio, operacion, argumentos)
      assert.equal(p.ok, false, `${dominio}.${operacion} debía rechazarse y se propuso`)
      assert.ok(p.texto.includes(fragmento), `${dominio}.${operacion}: "${p.texto}" no contiene "${fragmento}"`)
    }

    const propuestaDe = (p: Respuesta): string => (p.json as { propuestaId: string }).propuestaId

    const contarContratos = async (proyectoId: string): Promise<number> =>
      Number((await raw`SELECT count(*)::int AS n FROM contratos WHERE proyecto_id = ${proyectoId}`)[0].n)
    const contarAnomalias = async (): Promise<number> =>
      Number((await raw`SELECT count(*)::int AS n FROM cambios_contrato WHERE proyecto_id = ${SEMBRADO.proyecto} AND descripcion = 'Anomalía detectada en retoma de medidas'`)[0].n)
    const filaContrato = async (proyectoId: string): Promise<Record<string, unknown>> =>
      (await raw`SELECT * FROM contratos WHERE proyecto_id = ${proyectoId}`)[0] as Record<string, unknown>
    const hitosEnBase = async (proyectoId: string): Promise<FilaHito[]> =>
      (await raw`SELECT h.orden, h.tipo, h.monto_o_porcentaje, h.razon FROM hitos_pago h JOIN contratos c ON c.id = h.contrato_id WHERE c.proyecto_id = ${proyectoId} ORDER BY h.orden`) as unknown as FilaHito[]

    // A) Lectura: el borrador de la cotización, antes de cualquier alta.
    const busq1 = await buscar('cotizacion', 'buscar', { texto: 'COT-2026-11-01-01' })
    const res1 = (busq1.resultados as Array<{ id: string; totales: { total: string; manoObra: { desarrollo: string; total: string } } }>)[0]
    assert.equal(res1.id, SEMBRADO.proyecto, 'la búsqueda devuelve la cotización sembrada')
    assert.equal(numero(res1.totales.manoObra.desarrollo), 500000, '10 jornadas × 50.000 COP/hora = 500.000 COP de desarrollo')
    assert.ok(numero(res1.totales.manoObra.total) > 0, 'la mano de obra entra al total')

    const c1 = await consultar(SEMBRADO.proyecto)
    assert.equal(c1.encontrado, true)
    assert.deepEqual(c1.tarifasErrores, [], 'las tarifas se derivan sin errores')
    assert.equal(c1.contrato, null, 'sin contrato todavía')
    const b1 = c1.borradorSugerido
    assert.ok(b1, 'la cotización sin contrato trae borrador')
    assert.equal(numero(b1.valorTotal), numero(res1.totales.total), 'el valor del borrador es el total de la cotización')
    assert.deepEqual(b1.hitos, [
      { tipo: 'percentage', monto: '50', razon: 'Anticipo al firmar contrato' },
      { tipo: 'percentage', monto: '25', razon: 'Al iniciar instalación' },
      { tipo: 'percentage', monto: '25', razon: 'Contra entrega y acta de satisfacción' },
    ], 'plan de pagos por defecto 50/25/25')
    assert.equal(b1.plazoSemanas, 7, 'sin días de entrega en la cotización, el plazo por defecto es 7 semanas')
    assert.equal(b1.garantiaAnios, 2, 'garantía por defecto del proyecto')
    assert.equal(b1.codigoContrato, `CTR-${b1.fechaContrato.slice(0, 4)}-00A1`, 'código CTR-año con los 4 últimos caracteres del proyecto')
    assert.equal(c1.listoParaGuardar, true, 'el borrador de la cotización sembrada cumple todos los requisitos')
    assert.deepEqual(c1.requisitosPendientes, [])
    comprobar('lectura: borrador con el total (con mano de obra), plan 50/25/25, código y requisitos')

    // B) Alta. Un plan incompleto se rechaza al proponer; nada se escribe.
    const argsCrear = { cotizacionId: SEMBRADO.proyecto }
    await rechaza('contrato', 'crear', { ...argsCrear, hitos: [{ tipo: 'percentage', monto: '100', razon: 'Todo' }] }, 'al menos 2 hitos')
    await rechaza('contrato', 'crear', { ...argsCrear, hitos: [{ tipo: 'percentage', monto: '50', razon: 'A' }, { tipo: 'percentage', monto: '30', razon: 'B' }] }, 'tiene que ser 100%')
    await rechaza('contrato', 'crear', { ...argsCrear, hitos: [{ tipo: 'fixed', monto: '50000', razon: 'A' }, { tipo: 'fixed', monto: '50000', razon: 'B' }] }, 'no coincide con el valor total')
    assert.equal(await contarContratos(SEMBRADO.proyecto), 0, 'los planes rechazados no dejan contrato')
    comprobar('alta: un hito, suma distinta de 100 % y montos fijos que no cuadran se rechazan al proponer')

    const alta = await escribir('contrato', 'crear', argsCrear)
    assert.equal(alta.codigoContrato, b1.codigoContrato, 'el alta usa el código del borrador')
    assert.equal(numero(alta.valorTotal), numero(res1.totales.total), 'el alta guarda el total de la cotización')
    assert.equal(alta.hitos, 3)
    assert.equal(await contarContratos(SEMBRADO.proyecto), 1)
    const hitosAlta = await hitosEnBase(SEMBRADO.proyecto)
    assert.deepEqual(
      hitosAlta.map((h) => [h.orden, h.tipo, numero(h.monto_o_porcentaje), h.razon]),
      [
        [1, 'percentage', 50, 'Anticipo al firmar contrato'],
        [2, 'percentage', 25, 'Al iniciar instalación'],
        [3, 'percentage', 25, 'Contra entrega y acta de satisfacción'],
      ],
      'los hitos quedan numerados 1..3 con los montos del borrador',
    )
    comprobar('alta: se confirma con el borrador, un contrato y tres hitos numerados 1..3')

    await rechaza('contrato', 'crear', argsCrear, 'ya tiene contrato')
    comprobar('alta: una segunda alta para la misma cotización se rechaza')

    // C) Edición. El plan de pagos solo se reemplaza cuando se indica.
    const entregaAntes = String((await filaContrato(SEMBRADO.proyecto)).fecha_entrega_maxima)
    await rechaza(
      'contrato',
      'actualizar',
      { cotizacionId: SEMBRADO.proyecto, hitos: [{ tipo: 'percentage', monto: '60', razon: 'A' }, { tipo: 'percentage', monto: '30', razon: 'B' }] },
      'tiene que ser 100%',
    )
    await escribir('contrato', 'actualizar', { cotizacionId: SEMBRADO.proyecto, plazoSemanas: 6, garantiaAnios: 3 })
    const trasPlazo = await filaContrato(SEMBRADO.proyecto)
    assert.equal(trasPlazo.plazo_semanas, 6)
    assert.equal(trasPlazo.garantia_anios, 3)
    assert.notEqual(String(trasPlazo.fecha_entrega_maxima), entregaAntes, 'al cambiar el plazo se sugiere otra fecha de entrega')
    assert.match(String(trasPlazo.fecha_entrega_maxima), /^\d{4}-\d{2}-\d{2}$/)
    assert.equal((await hitosEnBase(SEMBRADO.proyecto)).length, 3, 'sin hitos en la entrada, el plan de pagos no se toca')
    comprobar('edición: plazo y garantía; la fecha de entrega se recalcula y el plan de pagos no cambia')

    await escribir('contrato', 'actualizar', {
      cotizacionId: SEMBRADO.proyecto,
      hitos: [{ tipo: 'percentage', monto: '40', razon: 'Anticipo' }, { tipo: 'percentage', monto: '60', razon: 'Entrega' }],
    })
    const hitosNuevos = await hitosEnBase(SEMBRADO.proyecto)
    assert.deepEqual(hitosNuevos.map((h) => [h.orden, numero(h.monto_o_porcentaje), h.razon]), [[1, 40, 'Anticipo'], [2, 60, 'Entrega']])
    comprobar('edición: un plan válido reemplaza los hitos (orden 1..2, sin restos del plan anterior)')

    // D) Firma. El ERP no tiene acción que la registre; se simula en la base para probar el candado.
    await raw`UPDATE contratos SET estado = 'firmado' WHERE proyecto_id = ${SEMBRADO.proyecto}`
    assert.equal((await consultar(SEMBRADO.proyecto)).firmado, true)
    await rechaza('contrato', 'actualizar', { cotizacionId: SEMBRADO.proyecto, plazoSemanas: 9 }, 'está firmado')
    await rechaza('contrato', 'actualizar', { cotizacionId: SEMBRADO.proyecto, aplicaClausulaPenalidad: false }, 'la cláusula SEXTA')
    await rechaza('contrato', 'actualizar', { cotizacionId: SEMBRADO.proyecto, incluyeIVA: true }, 'el IVA')
    await escribir('contrato', 'actualizar', { cotizacionId: SEMBRADO.proyecto, garantiaAnios: 4 })
    const trasFirma = await filaContrato(SEMBRADO.proyecto)
    assert.equal(trasFirma.garantia_anios, 4, 'la garantía firmada sí se puede cambiar')
    assert.equal(trasFirma.plazo_semanas, 6, 'el plazo firmado no cambió')
    comprobar('firma: plazo, cláusula SEXTA e IVA bloqueados; la garantía sigue permitida')

    // E) Cambios de contrato.
    const cambio = await escribir('contrato', 'cambio_registrar', {
      cotizacionId: SEMBRADO.proyecto,
      tipoCambio: 'adicional',
      descripcion: 'Mesón adicional en lavandería',
      disparaDesfase: true,
    })
    assert.match(String(cambio.cambioId), /^[0-9a-f-]{36}$/)
    await rechaza('contrato', 'cambio_registrar', { cotizacionId: SEMBRADO.proyecto, tipoCambio: 'cambio', descripcion: 'ok' }, 'Describe el cambio')
    const lista = await buscar('contrato', 'cambios_listar', { cotizacionId: SEMBRADO.proyecto })
    const cambios = lista.cambios as Array<{ descripcion: string; tipoCambio: string; disparaDesfase: boolean }>
    const registrado = cambios.find((c) => c.descripcion === 'Mesón adicional en lavandería')
    assert.ok(registrado, 'el cambio aparece en la lista')
    assert.equal(registrado.tipoCambio, 'adicional')
    assert.equal(registrado.disparaDesfase, true)
    comprobar('cambios: se registra y se lista con su desfase; una descripción corta se rechaza')

    // F) Retoma de medidas. Las fotos que no son URL http(s) se descartan; la anomalía abre un cambio una sola vez.
    const fotos = ['https://cdn.ejemplo.test/foto1.jpg', 'javascript:alert(1)', '/api/assets/privada.jpg']
    const propRetoma = await llamar('contrato', 'retoma_guardar', {
      cotizacionId: SEMBRADO.proyecto,
      medidas: { ancho: 120, alto: 90 },
      fotos,
      anomaliaDetectada: true,
    })
    assert.ok(propRetoma.ok, propRetoma.texto)
    assert.match(String((propRetoma.json as { resumen: string }).resumen), /2 descartada/, 'el resumen dice cuántas fotos se descartan')
    const confRetoma = await llamar('propuestas', 'confirmar', { id: propuestaDe(propRetoma) })
    assert.ok(confRetoma.ok, confRetoma.texto)
    const retomas = await raw`SELECT jsonb_array_length(fotos) AS n, anomalia_detectada FROM retomas WHERE proyecto_id = ${SEMBRADO.proyecto}`
    assert.equal(retomas.length, 1)
    assert.equal(Number(retomas[0].n), 1, 'solo la URL http(s) queda guardada')
    assert.equal(retomas[0].anomalia_detectada, true)
    assert.equal(await contarAnomalias(), 1, 'la anomalía abre un cambio de contrato')
    // Segundo guardado con anomalía: se actualiza la retoma y no se duplica el cambio.
    await escribir('contrato', 'retoma_guardar', { cotizacionId: SEMBRADO.proyecto, anomaliaDetectada: true })
    assert.equal(await contarAnomalias(), 1, 'un segundo guardado con anomalía no duplica el cambio')
    const retomaLeida = await buscar('contrato', 'retoma_consultar', { cotizacionId: SEMBRADO.proyecto })
    assert.equal((retomaLeida.retoma as { anomaliaDetectada: boolean }).anomaliaDetectada, true)
    comprobar('retoma: fotos no válidas descartadas; la anomalía abre un solo cambio de contrato')

    // G) Condiciones del proyecto y revalidación, con la cotización 2 (sin contrato).
    const busq2 = await buscar('cotizacion', 'buscar', { texto: 'COT-2026-11-01-02' })
    const res2 = (busq2.resultados as Array<{ id: string; totales: { total: string } }>)[0]
    assert.equal(res2.id, cot2)
    await rechaza('contrato', 'actualizar', { cotizacionId: cot2, garantiaAnios: 5 }, 'no tiene contrato')
    const c2 = await consultar(cot2)
    assert.equal(c2.contrato, null)
    const b2 = c2.borradorSugerido
    assert.ok(b2, 'la cotización 2 trae borrador')
    assert.equal(numero(b2.valorTotal), numero(res2.totales.total), 'el borrador toma el total de la cotización 2')
    assert.deepEqual(
      b2.hitos.map((h) => [h.monto, h.razon]),
      [['60', 'Anticipo'], ['40', 'Entrega']],
      'los abonos del proyecto son el plan de pagos',
    )
    assert.equal(b2.plazoSemanas, 5, '35 días de entrega son 5 semanas')
    assert.equal(b2.garantiaAnios, 3, 'la garantía sale de las condiciones del proyecto')
    comprobar('condiciones: el borrador usa abonos, plazo y garantía del proyecto')

    const valorAntes = numero(b2.valorTotal)
    const propCrear2 = await llamar('contrato', 'crear', { cotizacionId: cot2 })
    assert.ok(propCrear2.ok, propCrear2.texto)
    const propuesta2 = propuestaDe(propCrear2)
    // La cotización cambia después de proponer: el precio de la bisagra sube y el total de la cotización cambia.
    await raw`UPDATE items_variante SET precio_unitario = 4000, total_linea = 20000 WHERE variante_id = ${espacio2}`
    const valorDespues = numero((await consultar(cot2)).borradorSugerido?.valorTotal)
    assert.notEqual(valorDespues, valorAntes, 'precondición: la cotización cambió después de la propuesta')
    const primera = await llamar('propuestas', 'confirmar', { id: propuesta2 })
    assert.equal(primera.ok, false, 'la confirmación rechaza porque la cotización cambió')
    assert.match(primera.texto, /cambió después de la propuesta/)
    assert.equal(await contarContratos(cot2), 0, 'la revalidación no deja ninguna fila')
    const segunda = await llamar('propuestas', 'confirmar', { id: propuesta2 })
    assert.ok(segunda.ok, `la propuesta reabierta se confirma: ${segunda.texto}`)
    const resultadoRev = (segunda.json as { resultado: Record<string, unknown> }).resultado
    assert.equal(numero(resultadoRev.valorTotal), valorDespues, 'se confirma con el valor nuevo de la cotización')
    assert.equal(await contarContratos(cot2), 1)
    assert.equal((await hitosEnBase(cot2)).length, 2, 'el contrato lleva los dos abonos del proyecto')
    comprobar('revalidación: si la cotización cambia no se escribe nada; la propuesta reabre y se confirma con el valor nuevo')

    // H) Procedencia y lectura de algo inexistente.
    const sinBusqueda = await llamar('contrato', 'crear', { cotizacionId: randomUUID() })
    assert.equal(sinBusqueda.ok, false)
    assert.match(sinBusqueda.texto, /búsqueda reciente/, 'una cotización no buscada no se puede usar')
    const inexistente = await consultar(randomUUID())
    assert.equal(inexistente.encontrado, false)
    comprobar('procedencia: una cotización no buscada se rechaza; una inexistente se lee como no encontrada')

    await cliente.close().catch(() => {})
    console.log(`contrato-ia: completo, ${comprobaciones} comprobaciones`)
  } finally {
    // Cerrar conexiones keep-alive antes de cerrar el servidor: si no, server.close() espera para siempre.
    servidor.closeAllConnections()
    await new Promise<void>((ok) => servidor.close(() => ok()))
    await raw.end({ timeout: 5 })
    await base.destruir()
  }
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
