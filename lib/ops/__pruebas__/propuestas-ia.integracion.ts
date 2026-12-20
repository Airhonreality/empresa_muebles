// Propuesta pública y comercial desde el MCP real (orden del Supervisor, 2026-12-19: la IA gestiona de inicio a fin).
// HTTP de verdad (servidor Node local), cliente oficial del SDK, base efímera con las migraciones reales.
// Recorrido:
//   A) Propuesta: versiones vacías → vista previa sin escribir → publicar v1 (propuesta + confirmación) → lo que ve el
//      cliente sin campos internos ni tarifas por hora → publicar v2 → comparar versiones.
//   B) Revalidación: se pide publicar, cambia el total ANTES de confirmar → no se publica, la propuesta vuelve a
//      pendiente con el total nuevo → confirmar publica v3 con ese total.
//   C) Retirar versiones: la vigente nunca; una anterior sí; una inexistente → no encontrada.
//   D) Variantes: se agrega un espacio, se publica v4 y se comparan dos espacios de esa versión.
//   E) Leads: de proyecto → cambiar etapa (y regla de contrato_firmado) → convertir en cliente → asociar cliente →
//      vincular proyecto (y regla de cliente distinto) → tablero.
// La app lee DATABASE_URL al cargarse: la base efímera se fija ANTES de importar los módulos que tocan la base.
// Nunca producción: crearBaseEfimera y verificarUrlSegura rechazan el host de producción.
import assert from 'node:assert/strict'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import postgres from 'postgres'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { crearBaseEfimera, verificarUrlSegura } from '../../db/__pruebas__/base-efimera'
import { SEMBRADO, sembrar } from '../../db/__pruebas__/m2-datos'

type Texto = { content: Array<{ type: string; text: string }>; isError?: boolean }
type Registro = Record<string, unknown>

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
  const cliente = new Client({ name: 'prueba-propuestas-ia', version: '1.0.0' })
  const transporte = new StreamableHTTPClientTransport(url, { requestInit: { headers: { Authorization: `Bearer ${token}` } } })
  await cliente.connect(transporte)
  return cliente
}

const SIN_EXISTIR = '00000000-0000-4000-8000-00000000dead'

async function main() {
  const base = await crearBaseEfimera('propuestas')
  process.env.DATABASE_URL = verificarUrlSegura(base.url)
  const raw = postgres(base.url, { prepare: false, max: 2 })
  const servidor = createServer()
  let cliente: Client | null = null
  let fallos = 0

  const ok = (texto: string) => console.log(`ok   ${texto}`)

  try {
    await sembrar(raw)

    // Datos propios de esta prueba: un segundo proyecto y leads de cada caso (SQL directo, solo en la base efímera).
    const [{ id: proyecto2 }] = await raw`INSERT INTO proyectos (codigo, nombre_proyecto, estado) VALUES ('COT-PRUEBA-P2', 'Proyecto lead C', 'borrador') RETURNING id`
    const [{ id: proyecto3 }] = await raw`INSERT INTO proyectos (codigo, nombre_proyecto, estado) VALUES ('COT-PRUEBA-P3', 'Proyecto lead D', 'borrador') RETURNING id`
    const [{ id: leadA }] = await raw`INSERT INTO leads (nombre, telefono_whatsapp, etapa, proyecto_id) VALUES ('Lead Prueba A', '3001112233', 'nuevo_lead', ${SEMBRADO.proyecto}) RETURNING id`
    const [{ id: leadC }] = await raw`INSERT INTO leads (nombre, telefono_whatsapp, etapa, proyecto_id) VALUES ('Lead Prueba C', '3004445566', 'nuevo_lead', ${proyecto2}) RETURNING id`
    const [{ id: leadD }] = await raw`INSERT INTO leads (nombre, telefono_whatsapp, etapa, proyecto_id) VALUES ('Lead Prueba D', '3007778899', 'contrato_firmado', ${proyecto3}) RETURNING id`

    const { manejarMcpOps } = await import('../adaptadores/mcp')
    const { depsMcpOpsProduccion, depsOpsProduccion } = await import('../composicion')
    const { OPERACIONES } = await import('../registro')
    const { OPERACIONES_PROPUESTAS_IA } = await import('../entidades/propuestas-ia')
    const { crearTokenMcp } = await import('../../mcp/tokens')
    const { repositorioTokensMcp } = await import('../../mcp/repositorio-tokens')

    // Mismo adaptador y mismo núcleo de producción; solo se añade la lista de operaciones de esta entrega.
    const operaciones = [...OPERACIONES, ...OPERACIONES_PROPUESTAS_IA]
    const deps = { ...depsMcpOpsProduccion, nucleo: { ...depsOpsProduccion, operaciones } }
    const depsTokens = { repo: repositorioTokensMcp, ahora: () => new Date() }
    const { token } = await crearTokenMcp(SEMBRADO.usuario, 'prueba propuestas-ia', depsTokens)

    servidor.on('request', (req, res) => {
      puente((r) => manejarMcpOps(r, deps), req, res).catch((e) => {
        res.statusCode = 500
        res.end(String(e))
      })
    })
    await new Promise<void>((resolver) => servidor.listen(0, '127.0.0.1', resolver))
    const url = new URL(`http://127.0.0.1:${(servidor.address() as AddressInfo).port}/api/mcp`)
    cliente = await conectar(url, token)

    const llamar = async (dominio: string, operacion: string, argumentos: Registro = {}) => {
      let timer: ReturnType<typeof setTimeout> | undefined
      const pendiente = cliente!.callTool({ name: 'ejecutar', arguments: { dominio, operacion, argumentos } }) as Promise<Texto>
      const tope = new Promise<never>((_, rechazar) => {
        timer = setTimeout(() => rechazar(new Error(`sin respuesta a ${dominio}.${operacion} en 20 s`)), 20_000)
      })
      try {
        const r = await Promise.race([pendiente, tope])
        return { ok: !r.isError, texto: r.content[0].text, json: r.isError ? null : (JSON.parse(r.content[0].text) as Registro) }
      } finally {
        clearTimeout(timer)
      }
    }

    // Escritura con propuesta: se pide, y la confirmación la aplica (propuestas.confirmar).
    const proponer = async (dominio: string, operacion: string, argumentos: Registro) => {
      const p = await llamar(dominio, operacion, argumentos)
      assert.ok(p.ok, `proponer ${dominio}.${operacion}: ${p.texto}`)
      return { propuestaId: p.json!.propuestaId as string, resumen: p.json!.resumen as string }
    }
    const confirmar = (propuestaId: string) => llamar('propuestas', 'confirmar', { id: propuestaId })
    const proponerYConfirmar = async (dominio: string, operacion: string, argumentos: Registro) => {
      const p = await proponer(dominio, operacion, argumentos)
      const c = await confirmar(p.propuestaId)
      assert.ok(c.ok, `confirmar ${dominio}.${operacion}: ${c.texto}`)
      return { ...p, resultado: (c.json!.resultado ?? {}) as Registro }
    }
    const versionesDe = async (cotizacionId: string) =>
      (await raw`SELECT version FROM propuestas_versiones WHERE proyecto_id = ${cotizacionId} ORDER BY version`).map((f) => f.version as number)

    // ── A) Propuesta pública: versiones, vista previa y publicación ─────────────────────────
    const versiones0 = await llamar('propuesta_publica', 'versiones', { cotizacionId: SEMBRADO.proyecto })
    assert.ok(versiones0.ok, versiones0.texto)
    assert.equal(versiones0.json!.encontrado, true)
    assert.equal(versiones0.json!.tieneVersionPublicada, false)
    assert.deepEqual(versiones0.json!.versiones, [])
    ok('versiones: cotización sin versiones publicadas')

    const sinCotizacion = await llamar('propuesta_publica', 'versiones', { cotizacionId: SIN_EXISTIR })
    assert.equal(sinCotizacion.json!.encontrado, false)
    ok('versiones: cotización inexistente → no encontrada')

    const previa = await llamar('propuesta_publica', 'vista_previa', { cotizacionId: SEMBRADO.proyecto })
    assert.ok(previa.ok, previa.texto)
    assert.equal(previa.json!.encontrado, true)
    const firma0 = previa.json!.firma as { total: number; espacios: number; items: number }
    // Dos ítems (90.000 + 14.000) y sin jornadas cargadas: la mano de obra es 0 y no hay IVA ni costos.
    assert.equal(firma0.total, 104000)
    assert.equal(firma0.espacios, 1)
    assert.equal(firma0.items, 2)
    ok('vista previa: total 104.000 (materiales, sin mano de obra cargada), 1 espacio, 2 ítems')

    assert.deepEqual(await versionesDe(SEMBRADO.proyecto), [], 'la vista previa no escribe versiones')
    ok('vista previa: no escribe ninguna versión')

    const v1 = await proponerYConfirmar('propuesta_publica', 'publicar', { cotizacionId: SEMBRADO.proyecto, nombre: 'Primera' })
    assert.equal(v1.resultado.version, 1)
    assert.match(v1.resumen, /versión 1/)
    const versiones1 = await llamar('propuesta_publica', 'versiones', { cotizacionId: SEMBRADO.proyecto })
    assert.equal(versiones1.json!.tieneVersionPublicada, true)
    assert.equal(versiones1.json!.ultimaVersion, 1)
    assert.equal(versiones1.json!.ultimoNombre, 'Primera')
    ok('publicar: versión 1 propuesta y confirmada; queda como vigente')

    const verCliente1 = await llamar('propuesta_publica', 'ver_como_cliente', { cotizacionId: SEMBRADO.proyecto })
    assert.equal(verCliente1.json!.origen, 'version')
    assert.equal(verCliente1.json!.version, 1)
    const propuesta1 = verCliente1.json!.propuesta as Registro
    const proyecto1 = propuesta1.proyecto as Registro
    for (const campo of ['clienteId', 'comercialId', 'verificadorId', 'condicionesComerciales']) {
      assert.ok(!(campo in proyecto1), `campo interno "${campo}" no debe llegar al cliente`)
    }
    const texto1 = JSON.stringify(propuesta1)
    for (const clave of ['"valor_hora', '"tarifaDev"', '"tarifaAssembly"', '"tarifaInstall"', '"tarifas"']) {
      assert.ok(!texto1.includes(clave), `tarifa por hora filtrada en la vista del cliente: ${clave}`)
    }
    assert.equal((propuesta1.espacios as unknown[]).length, 1)
    ok('ver como cliente: versión 1, sin campos internos ni tarifas por hora')

    const v2 = await proponerYConfirmar('propuesta_publica', 'publicar', { cotizacionId: SEMBRADO.proyecto, nombre: 'Segunda' })
    assert.equal(v2.resultado.version, 2)
    const cmp12 = await llamar('propuesta_publica', 'comparar_versiones', { cotizacionId: SEMBRADO.proyecto, versionAntes: 1, versionDespues: 2 })
    assert.equal(cmp12.json!.encontrado, true)
    assert.equal((cmp12.json!.diff as { total: { delta: number } }).total.delta, 0)
    ok('comparar versiones: v1 y v2 con el mismo total (delta 0)')

    const cmpMal = await llamar('propuesta_publica', 'comparar_versiones', { cotizacionId: SEMBRADO.proyecto, versionAntes: 1, versionDespues: 40 })
    assert.equal(cmpMal.json!.encontrado, false)
    ok('comparar versiones: una versión inexistente → no encontrada')

    // ── B) Revalidación: el total cambia antes de confirmar ───────────────────────────────
    const pendiente = await proponer('propuesta_publica', 'publicar', { cotizacionId: SEMBRADO.proyecto, nombre: 'Tercera' })
    await raw`UPDATE items_variante SET cantidad = 4, total_linea = 180000 WHERE variante_id = ${SEMBRADO.espacio} AND catalogo_id = ${SEMBRADO.productoTablero}`
    const rechazada = await confirmar(pendiente.propuestaId)
    assert.equal(rechazada.ok, false, 'no se publica una propuesta cuyo total cambió')
    assert.match(rechazada.texto, /cambió/)
    const estadoTras = await raw`SELECT estado FROM propuestas_asistente WHERE id = ${pendiente.propuestaId}`
    assert.equal(estadoTras[0].estado, 'pendiente', 'la propuesta vuelve a pendiente con los datos nuevos')
    assert.deepEqual(await versionesDe(SEMBRADO.proyecto), [1, 2], 'no se creó versión al rechazar')
    ok('revalidación: total cambiado → no publica y la propuesta vuelve a pendiente')

    const reconfirmada = await confirmar(pendiente.propuestaId)
    assert.ok(reconfirmada.ok, reconfirmada.texto)
    assert.equal((reconfirmada.json!.resultado as { version: number }).version, 3)
    const cmp23 = await llamar('propuesta_publica', 'comparar_versiones', { cotizacionId: SEMBRADO.proyecto, versionAntes: 2, versionDespues: 3 })
    assert.ok((cmp23.json!.diff as { total: { delta: number } }).total.delta > 0, 'v3 recoge el total nuevo')
    ok('revalidación: confirmar después publica v3 con el total nuevo')

    // ── C) Retirar versiones ──────────────────────────────────────────────────────────────
    const retirarVigente = await llamar('propuesta_publica', 'version_eliminar', { cotizacionId: SEMBRADO.proyecto, version: 3 })
    assert.equal(retirarVigente.ok, false)
    assert.match(retirarVigente.texto, /vigente/)
    ok('retirar: la versión vigente no se puede retirar')

    const retirarInexistente = await llamar('propuesta_publica', 'version_eliminar', { cotizacionId: SEMBRADO.proyecto, version: 99 })
    assert.equal(retirarInexistente.ok, false)
    assert.match(retirarInexistente.texto, /no tiene una versión 99/)
    ok('retirar: una versión inexistente se rechaza')

    const retirada = await proponerYConfirmar('propuesta_publica', 'version_eliminar', { cotizacionId: SEMBRADO.proyecto, version: 2 })
    assert.equal(retirada.resultado.eliminada, true)
    assert.deepEqual(await versionesDe(SEMBRADO.proyecto), [1, 3])
    ok('retirar: la versión 2 (no vigente) se retira; quedan 1 y 3')

    // ── D) Variantes ──────────────────────────────────────────────────────────────────────
    const [{ id: espacioB }] = await raw`INSERT INTO espacio_variantes (id, proyecto_id, nombre_espacio, tipo_espacio, activa, orden) VALUES (gen_random_uuid(), ${SEMBRADO.proyecto}, 'Cocina alterna', 'cocina', false, 2) RETURNING id`
    await raw`INSERT INTO items_variante (variante_id, catalogo_id, cantidad, precio_unitario, total_linea) VALUES (${espacioB}, ${SEMBRADO.productoBisagra}, 2, 3500, 7000)`
    const v4 = await proponerYConfirmar('propuesta_publica', 'publicar', { cotizacionId: SEMBRADO.proyecto, nombre: 'Con variante' })
    assert.equal(v4.resultado.version, 4)
    const variantes = await llamar('propuesta_publica', 'comparar_variantes', { cotizacionId: SEMBRADO.proyecto, varianteA: SEMBRADO.espacio, varianteB: espacioB })
    assert.equal(variantes.json!.encontrado, true)
    assert.ok(variantes.json!.diff, 'hay diferencias calculadas entre las dos variantes')
    ok('comparar variantes: dos espacios de la versión 4')

    const variantesMal = await llamar('propuesta_publica', 'comparar_variantes', { cotizacionId: SEMBRADO.proyecto, varianteA: SEMBRADO.espacio, varianteB: SIN_EXISTIR })
    assert.equal(variantesMal.json!.encontrado, false)
    ok('comparar variantes: una variante inexistente → no encontrada')

    // ── E) Leads ──────────────────────────────────────────────────────────────────────────
    const buscados = await llamar('comercial', 'leads_buscar', { texto: 'Lead Prueba' })
    assert.ok(buscados.ok, buscados.texto)
    assert.equal(buscados.json!.total, 3)
    const idsBuscados = (buscados.json!.resultados as Array<{ id: string }>).map((l) => l.id)
    assert.ok(idsBuscados.includes(leadA) && idsBuscados.includes(leadC) && idsBuscados.includes(leadD))
    // Sin escapar, % coincidiría con todo y _ con cualquier carácter: con escape, ninguno de los dos encuentra nada.
    const porcentaje = await llamar('comercial', 'leads_buscar', { texto: '%' })
    const guionBajo = await llamar('comercial', 'leads_buscar', { texto: '_' })
    assert.equal(porcentaje.json!.total, 0, 'el % del texto se busca tal cual, no como comodín')
    assert.equal(guionBajo.json!.total, 0, 'el _ del texto se busca tal cual, no como comodín')
    ok('buscar leads: por nombre (3 coincidencias); % y _ se buscan tal cual')

    const deProyecto = await llamar('comercial', 'lead_de_proyecto', { cotizacionId: SEMBRADO.proyecto })
    assert.equal(deProyecto.json!.encontrado, true)
    assert.equal((deProyecto.json!.lead as { id: string }).id, leadA)
    ok('lead de proyecto: devuelve el lead ligado a la cotización')

    const etapa = await proponerYConfirmar('comercial', 'lead_cambiar_etapa', { leadId: leadA, etapa: 'contactado' })
    assert.equal(etapa.resultado.etapa, 'contactado')
    assert.equal((await raw`SELECT etapa FROM leads WHERE id = ${leadA}`)[0].etapa, 'contactado')
    const etapaIgual = await llamar('comercial', 'lead_cambiar_etapa', { leadId: leadA, etapa: 'contactado' })
    assert.equal(etapaIgual.ok, false)
    assert.match(etapaIgual.texto, /ya está en la etapa/)
    const etapaInvalida = await llamar('comercial', 'lead_cambiar_etapa', { leadId: leadA, etapa: 'inventada' })
    assert.equal(etapaInvalida.ok, false)
    ok('cambiar etapa: aplica, rechaza la misma etapa y una etapa inexistente')

    const deD = await llamar('comercial', 'lead_de_proyecto', { cotizacionId: proyecto3 })
    assert.equal((deD.json!.lead as { id: string }).id, leadD)
    const bajarFirmado = await llamar('comercial', 'lead_cambiar_etapa', { leadId: leadD, etapa: 'cotizado' })
    assert.equal(bajarFirmado.ok, false, 'un lead con contrato firmado no se baja a mano')
    ok('cambiar etapa: contrato_firmado no se baja (regla R-contrato)')

    const convertido = await proponerYConfirmar('comercial', 'lead_convertir_cliente', { leadId: leadA })
    const clienteA = convertido.resultado.clienteId as string
    assert.ok(clienteA)
    assert.equal((await raw`SELECT cliente_id FROM leads WHERE id = ${leadA}`)[0].cliente_id, clienteA)
    assert.equal((await raw`SELECT count(*)::int AS n FROM clientes WHERE id = ${clienteA}`)[0].n, 1)
    ok('convertir en cliente: crea el cliente y enlaza el lead')

    const deC = await llamar('comercial', 'lead_de_proyecto', { cotizacionId: proyecto2 })
    assert.equal((deC.json!.lead as { id: string }).id, leadC)
    const busquedaLopez = await llamar('clientes', 'buscar', { texto: 'Lopez', limite: 5 })
    assert.ok(busquedaLopez.ok, busquedaLopez.texto)
    const idsLopez = (busquedaLopez.json!.resultados as Array<{ id: string }>).map((c) => c.id)
    assert.ok(idsLopez.includes(SEMBRADO.clienteLopez), 'la búsqueda de clientes devuelve al cliente de prueba')
    const asociado = await proponerYConfirmar('comercial', 'lead_asociar_cliente', { leadId: leadC, clienteId: SEMBRADO.clienteLopez })
    assert.equal(asociado.resultado.clienteId, SEMBRADO.clienteLopez)
    assert.equal((await raw`SELECT cliente_id FROM leads WHERE id = ${leadC}`)[0].cliente_id, SEMBRADO.clienteLopez)
    ok('asociar cliente: el lead queda enlazado al cliente')

    await llamar('propuesta_publica', 'versiones', { cotizacionId: proyecto2 })
    const vinculoAjeno = await llamar('comercial', 'lead_vincular_proyecto', { leadId: leadC, clienteId: SEMBRADO.clienteLopez, cotizacionId: SEMBRADO.proyecto })
    assert.equal(vinculoAjeno.ok, false)
    assert.match(vinculoAjeno.texto, /no pertenece a ese cliente/)
    ok('vincular proyecto: un proyecto de otro cliente se rechaza')

    const vinculado = await proponerYConfirmar('comercial', 'lead_vincular_proyecto', { leadId: leadC, clienteId: SEMBRADO.clienteLopez, cotizacionId: proyecto2 })
    assert.equal(vinculado.resultado.cotizacionId, proyecto2)
    const filaC = await raw`SELECT proyecto_id, etapa FROM leads WHERE id = ${leadC}`
    assert.equal(filaC[0].proyecto_id, proyecto2)
    assert.equal(filaC[0].etapa, 'cotizado', 'con proyecto y sin contrato, el lead pasa a cotizado')
    ok('vincular proyecto: el lead queda ligado al proyecto y en cotizado')

    const tablero = await llamar('comercial', 'tablero', {})
    assert.ok(tablero.ok, tablero.texto)
    const porEstado = tablero.json!.proyectosPorEstado as Record<string, number>
    assert.ok((porEstado['cotizado'] ?? 0) >= 1, 'el tablero cuenta el proyecto cotizado')
    const porEtapa = tablero.json!.leadsPorEtapa as Record<string, number>
    assert.ok(Object.values(porEtapa).reduce((a, b) => a + b, 0) >= 3, 'el tablero cuenta los leads')
    assert.ok(!JSON.stringify(tablero.json).includes('Lead Prueba'), 'el tablero no devuelve datos personales')
    ok('tablero: conteos por estado y etapa, sin datos personales')

    console.log('propuestas-ia: completo')
  } catch (error) {
    fallos += 1
    console.error('FALLA', error)
  } finally {
    await cliente?.close().catch(() => undefined)
    servidor.closeAllConnections()
    await new Promise<void>((resolver) => servidor.close(() => resolver()))
    await raw.end({ timeout: 5 })
    await base.destruir()
  }
  if (fallos > 0) process.exit(1)
}

main().catch((error) => {
  console.error('FALLA', error)
  process.exit(1)
})
