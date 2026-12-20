// Seguimiento de punta a punta por el MCP real (área seguimiento, orden del Supervisor, 2026-12-19).
// HTTP de verdad (servidor Node local), cliente oficial del SDK, base efímera con las migraciones reales.
// Usa cuatro proyectos sembrados por SQL con estados conocidos. Recorrido:
//   E) procedencia: no se puede cambiar el estado de una cotización que no vino de una búsqueda reciente.
//   A) pipeline: lista por defecto el pipeline; con "estado" filtra; sin versión publicada, ultimaVersion es null.
//   B) consultar: destinos permitidos desde Lead (matriz del ERP por defecto), historial vacío.
//   C) estado_cambiar: una transición inválida se rechaza al proponer (nada cambia); una válida se confirma,
//      cambia el estado y deja historial (con razón); la ficha lo muestra.
//   D) estado obsoleto: si el estado cambia entre proponer y confirmar, la confirmación se rechaza y no escribe.
//   F) permisos: un empleado de finanzas (sin proyectos:escribir) no puede proponer cambios de estado.
//   G) notas de reunión: nota de un espacio ajeno se rechaza; nota vacía se rechaza; nota válida se confirma y
//      notas_listar la devuelve, con y sin filtro de espacio.
// La app lee DATABASE_URL al cargarse: la base efímera se fija ANTES de importarla.
import assert from 'node:assert/strict'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import postgres from 'postgres'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { crearBaseEfimera, verificarUrlSegura } from '../../db/__pruebas__/base-efimera'
import { SEMBRADO, sembrar } from '../../db/__pruebas__/m2-datos'

type Texto = { content: Array<{ type: string; text: string }>; isError?: boolean }

const P = {
  cocina: 'f1f1f1f1-0000-4000-8000-000000000001', // activa, con espacio E.cocina
  closet: 'f1f1f1f1-0000-4000-8000-000000000002', // activa, con espacio E.closet
  entregado: 'f1f1f1f1-0000-4000-8000-000000000003', // fuera del pipeline por defecto
  sinBuscar: 'f1f1f1f1-0000-4000-8000-000000000004', // activa, nunca buscada: prueba de procedencia
}
const E = {
  cocina: 'f1f1f1f1-0000-4000-8000-0000000000e1',
  closet: 'f1f1f1f1-0000-4000-8000-0000000000e2',
}
const FINANZAS = 'aaaaaaaa-0000-4000-8000-0000000000f1'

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
  const r = await manejador(
    new Request(`http://127.0.0.1${req.url ?? '/'}`, { method: req.method, headers: cabeceras, body: cuerpo ? new Uint8Array(cuerpo) : undefined }),
  )
  res.statusCode = r.status
  r.headers.forEach((v, k) => res.setHeader(k, v))
  res.end(Buffer.from(await r.arrayBuffer()))
}

async function conectar(url: URL, token: string): Promise<Client> {
  const cliente = new Client({ name: 'prueba-seguimiento', version: '1.0.0' })
  const transporte = new StreamableHTTPClientTransport(url, { requestInit: { headers: { Authorization: `Bearer ${token}` } } })
  await cliente.connect(transporte)
  return cliente
}

/** Llamada con tiempo límite: si el MCP no responde, la prueba falla con el nombre de la operación. */
function llamarCon(cliente: Client) {
  return async (dominio: string, operacion: string, argumentos: Record<string, unknown> = {}) => {
    const pendiente = cliente.callTool({ name: 'ejecutar', arguments: { dominio, operacion, argumentos } }) as Promise<Texto>
    const tope = new Promise<never>((_, rechazar) =>
      setTimeout(() => rechazar(new Error(`sin respuesta a ${dominio}.${operacion} en 20 s`)), 20_000),
    )
    const r = await Promise.race([pendiente, tope])
    // La respuesta MCP es JSON libre: cada aserción de la prueba comprueba la forma que espera.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const json: any = r.isError ? null : JSON.parse(r.content[0].text)
    return { ok: !r.isError, texto: r.content[0].text, json }
  }
}

async function main() {
  const base = await crearBaseEfimera('seguimiento')
  process.env.DATABASE_URL = verificarUrlSegura(base.url)
  const raw = postgres(base.url, { prepare: false, max: 2 })
  const servidor = createServer()
  const clientes: Client[] = []
  try {
    await sembrar(raw)
    await raw`INSERT INTO usuarios (id, email, tipo, rol_empleado, nombre) VALUES
      (${FINANZAS}, 'seg-finanzas@prueba.test', 'empleado', 'finanzas', 'Prueba Finanzas')`
    await raw`INSERT INTO proyectos (id, cliente_id, nombre_proyecto, codigo, estado) VALUES
      (${P.cocina}, ${SEMBRADO.clienteGarcia}, 'Seguimiento Cocina', 'SEG-TEST-0001', 'activa'),
      (${P.closet}, ${SEMBRADO.clienteLopez}, 'Seguimiento Closet', 'SEG-TEST-0002', 'activa'),
      (${P.entregado}, ${SEMBRADO.clienteGarcia}, 'Seguimiento Entregado', 'SEG-TEST-0003', 'entregado'),
      (${P.sinBuscar}, ${SEMBRADO.clienteGarcia}, 'Seguimiento Sin Buscar', 'SEG-TEST-0004', 'activa')`
    await raw`INSERT INTO espacio_variantes (id, proyecto_id, nombre_espacio, tipo_espacio, activa, orden) VALUES
      (${E.cocina}, ${P.cocina}, 'Cocina principal', 'cocina', true, 1),
      (${E.closet}, ${P.closet}, 'Closet principal', 'cocina', true, 1)`

    const { manejarMcpOps } = await import('../adaptadores/mcp')
    const { depsMcpOpsProduccion } = await import('../composicion')
    const { OPERACIONES } = await import('../registro')
    const { OPERACIONES_SEGUIMIENTO } = await import('../entidades/seguimiento')
    const { crearTokenMcp } = await import('../../mcp/tokens')
    const { repositorioTokensMcp } = await import('../../mcp/repositorio-tokens')
    const depsTokens = { repo: repositorioTokensMcp, ahora: () => new Date() }

    // El registro de producción (lib/ops/registro.ts) lo integra el orquestador. Aquí se añaden las operaciones
    // del área sin duplicar las que ya estén registradas.
    const todas = [...OPERACIONES, ...OPERACIONES_SEGUIMIENTO].filter(
      (op, i, arr) => arr.findIndex((o) => o.nombre === op.nombre) === i,
    )
    const deps = { ...depsMcpOpsProduccion, nucleo: { ...depsMcpOpsProduccion.nucleo, operaciones: todas } }

    servidor.on('request', (req, res) => {
      puente((r) => manejarMcpOps(r, deps), req, res).catch((e) => {
        res.statusCode = 500
        res.end(String(e))
      })
    })
    await new Promise<void>((ok) => servidor.listen(0, '127.0.0.1', ok))
    const url = new URL(`http://127.0.0.1:${(servidor.address() as AddressInfo).port}/api/mcp`)

    const { token: tokenAdmin } = await crearTokenMcp(SEMBRADO.usuario, 'seguimiento admin', depsTokens)
    const { token: tokenFinanzas } = await crearTokenMcp(FINANZAS, 'seguimiento finanzas', depsTokens)
    const clienteAdmin = await conectar(url, tokenAdmin)
    const clienteFinanzas = await conectar(url, tokenFinanzas)
    clientes.push(clienteAdmin, clienteFinanzas)
    const admin = llamarCon(clienteAdmin)
    const finanzas = llamarCon(clienteFinanzas)
    const confirmar = (propuestaId: string) => admin('propuestas', 'confirmar', { id: propuestaId })
    const estadoEn = async (id: string) => (await raw`SELECT estado FROM proyectos WHERE id = ${id}`)[0].estado as string
    const historialEn = async (id: string) =>
      // Las columnas de estado del historial se llaman "estadoAnterior"/"estadoNuevo" (camelCase, ver la migración 0000).
      raw`SELECT "estadoAnterior" AS estado_anterior, "estadoNuevo" AS estado_nuevo, cambiado_por, razon FROM proyectos_estados_historial WHERE proyecto_id = ${id} ORDER BY created_at`

    // ── E) Procedencia: la cotización debe venir de una búsqueda reciente del mismo usuario ─────────
    const sinProcedencia = await admin('seguimiento', 'estado_cambiar', { cotizacionId: P.sinBuscar, estado: 'enviada' })
    assert.equal(sinProcedencia.ok, false, 'sin búsqueda previa, no se propone el cambio')
    assert.equal(await estadoEn(P.sinBuscar), 'activa', 'la cotización no buscada sigue igual')
    console.log('ok   procedencia: cambio de estado sin búsqueda previa se rechaza')

    // ── A) Pipeline ───────────────────────────────────────────────────────────────────────────────
    const pipeline = await admin('seguimiento', 'pipeline', {})
    assert.ok(pipeline.ok, pipeline.texto)
    const idsPipeline = (pipeline.json.proyectos as Array<{ id: string }>).map((p) => p.id)
    assert.ok(idsPipeline.includes(P.cocina) && idsPipeline.includes(P.closet) && idsPipeline.includes(P.sinBuscar), 'el pipeline incluye las activas')
    assert.ok(!idsPipeline.includes(P.entregado), 'el pipeline por defecto no incluye Entregado')
    const cocinaEnLista = (pipeline.json.proyectos as Array<{ id: string; etiquetaEstado: string; ultimaVersion: unknown }>).find((p) => p.id === P.cocina)!
    assert.equal(cocinaEnLista.etiquetaEstado, 'Lead', 'la etiqueta del estado es la del ERP')
    assert.equal(cocinaEnLista.ultimaVersion, null, 'sin versión publicada, ultimaVersion es null')
    console.log('ok   pipeline: lista el pipeline por defecto con etiqueta del ERP y sin versión publicada')

    const entregados = await admin('seguimiento', 'pipeline', { estado: 'entregado' })
    assert.ok(entregados.ok, entregados.texto)
    assert.deepEqual((entregados.json.proyectos as Array<{ id: string }>).map((p) => p.id), [P.entregado], 'el filtro por estado muestra solo ese estado')
    console.log('ok   pipeline: filtro por estado incluye los cerrados')

    // ── B) Ficha ──────────────────────────────────────────────────────────────────────────────────
    const ficha = await admin('seguimiento', 'consultar', { cotizacionId: P.cocina })
    assert.ok(ficha.ok, ficha.texto)
    assert.equal(ficha.json.encontrado, true)
    assert.deepEqual(
      (ficha.json.destinosPermitidos as Array<{ estado: string }>).map((d) => d.estado),
      ['enviada', 'perdida', 'cancelada'],
      'desde Lead solo se puede pasar a los destinos de la matriz por defecto',
    )
    assert.equal(ficha.json.historial.length, 0, 'sin cambios, historial vacío')
    const noExiste = await admin('seguimiento', 'consultar', { cotizacionId: '00000000-0000-4000-8000-000000000000' })
    assert.equal(noExiste.json.encontrado, false)
    console.log('ok   ficha: destinos desde Lead, historial vacío, cotización inexistente no se encuentra')

    // ── C) Cambio de estado ───────────────────────────────────────────────────────────────────────
    const invalida = await admin('seguimiento', 'estado_cambiar', { cotizacionId: P.cocina, estado: 'entregado' })
    assert.equal(invalida.ok, false, 'Lead → Entregado no es una transición permitida')
    assert.match(invalida.texto, /No se puede pasar de Lead a Entregado/)
    assert.equal(await estadoEn(P.cocina), 'activa', 'la transición inválida no cambia nada')
    console.log('ok   estado_cambiar: transición inválida se rechaza al proponer')

    const propuesta = await admin('seguimiento', 'estado_cambiar', { cotizacionId: P.cocina, estado: 'enviada', razon: 'Cliente pidió propuesta' })
    assert.ok(propuesta.ok, propuesta.texto)
    const confirmada = await confirmar(propuesta.json.propuestaId)
    assert.ok(confirmada.ok, confirmada.texto)
    assert.equal(confirmada.json.resultado.estadoAnterior, 'activa')
    assert.equal(confirmada.json.resultado.estadoNuevo, 'enviada')
    assert.equal(await estadoEn(P.cocina), 'enviada', 'el estado cambió en la base')
    const hist = await historialEn(P.cocina)
    assert.equal(hist.length, 1, 'un cambio, una fila de historial')
    assert.equal(hist[0].estado_anterior, 'activa')
    assert.equal(hist[0].estado_nuevo, 'enviada')
    assert.equal(hist[0].razon, 'Cliente pidió propuesta', 'el historial guarda la razón')
    assert.equal(hist[0].cambiado_por, null, 'sin persona asociada al usuario de prueba, cambiado_por queda null')
    console.log('ok   estado_cambiar: transición válida confirmada, estado e historial escritos')

    const ficha2 = await admin('seguimiento', 'consultar', { cotizacionId: P.cocina })
    assert.deepEqual(
      (ficha2.json.destinosPermitidos as Array<{ estado: string }>).map((d) => d.estado),
      ['activa', 'negociacion', 'en_contrato', 'perdida', 'cancelada'],
      'desde Propuesta, los destinos son los de la matriz',
    )
    assert.equal(ficha2.json.historial.length, 1)
    assert.equal(ficha2.json.historial[0].etiquetaDe, 'Lead')
    assert.equal(ficha2.json.historial[0].etiquetaA, 'Propuesta')
    console.log('ok   ficha: refleja el nuevo estado, sus destinos y el historial')

    // ── D) Estado obsoleto: cambia entre proponer y confirmar ────────────────────────────────────
    const obsoleta = await admin('seguimiento', 'estado_cambiar', { cotizacionId: P.closet, estado: 'enviada' })
    assert.ok(obsoleta.ok, obsoleta.texto)
    await raw`UPDATE proyectos SET estado = 'perdida' WHERE id = ${P.closet}`
    const rechazada = await confirmar(obsoleta.json.propuestaId)
    assert.equal(rechazada.ok, false, 'confirmar un cambio con el estado ya movido se rechaza')
    assert.match(rechazada.texto, /No se puede pasar de Perdida a Propuesta/)
    assert.equal(await estadoEn(P.closet), 'perdida', 'el estado no se toca al rechazar')
    assert.equal((await historialEn(P.closet)).length, 0, 'no queda historial de un cambio rechazado')
    console.log('ok   estado obsoleto: la confirmación se rechaza y no escribe')

    // ── F) Permisos: finanzas no cambia estados de proyecto ──────────────────────────────────────
    const sinPermiso = await finanzas('seguimiento', 'estado_cambiar', { cotizacionId: P.cocina, estado: 'negociacion' })
    assert.equal(sinPermiso.ok, false, 'finanzas no tiene proyectos:escribir')
    assert.equal(await estadoEn(P.cocina), 'enviada', 'el estado no cambia sin permiso')
    console.log('ok   permisos: un empleado de finanzas no puede proponer cambios de estado')

    // ── G) Notas de reunión ───────────────────────────────────────────────────────────────────────
    const ajena = await admin('seguimiento', 'nota_crear', {
      cotizacionId: P.cocina,
      espacioVarianteId: E.closet,
      categoria: 'requisito_cliente',
      contenido: 'Esta nota no debería guardarse',
    })
    assert.equal(ajena.ok, false, 'un espacio de otra cotización no se acepta')
    assert.match(ajena.texto, /no pertenece a esta cotización/)
    console.log('ok   nota: espacio de otra cotización se rechaza')

    const vacia = await admin('seguimiento', 'nota_crear', { cotizacionId: P.cocina, categoria: 'libre', contenido: '   ' })
    assert.equal(vacia.ok, false, 'una nota vacía no se propone')
    console.log('ok   nota: contenido vacío se rechaza')

    const notaEspacio = await admin('seguimiento', 'nota_crear', {
      cotizacionId: P.cocina,
      espacioVarianteId: E.cocina,
      categoria: 'requisito_cliente',
      contenido: 'Cliente quiere cajones con cierre suave',
    })
    assert.ok(notaEspacio.ok, notaEspacio.texto)
    assert.ok((await confirmar(notaEspacio.json.propuestaId)).ok, 'la nota de espacio se confirma')

    const notaGeneral = await admin('seguimiento', 'nota_crear', {
      cotizacionId: P.cocina,
      categoria: 'acuerdo',
      contenido: 'Entrega acordada antes del 15 de enero',
    })
    assert.ok(notaGeneral.ok, notaGeneral.texto)
    assert.ok((await confirmar(notaGeneral.json.propuestaId)).ok, 'la nota general se confirma')

    const todasNotas = await admin('seguimiento', 'notas_listar', { cotizacionId: P.cocina })
    assert.equal(todasNotas.json.total, 2, 'sin filtro, aparecen las dos notas')
    const delEspacio = await admin('seguimiento', 'notas_listar', { cotizacionId: P.cocina, espacioVarianteId: E.cocina })
    assert.equal(delEspacio.json.total, 1, 'con filtro de espacio, solo la del espacio')
    assert.equal(delEspacio.json.notas[0].contenido, 'Cliente quiere cajones con cierre suave')
    assert.equal(delEspacio.json.notas[0].categoria, 'requisito_cliente')
    const fichaNotas = await admin('seguimiento', 'consultar', { cotizacionId: P.cocina })
    assert.equal(fichaNotas.json.notas, 2, 'la ficha cuenta las notas')
    console.log('ok   notas: confirmadas, listadas con y sin filtro de espacio, y contadas en la ficha')

    console.log('seguimiento-ia: completo')
  } finally {
    for (const c of clientes) await c.close().catch(() => {})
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
