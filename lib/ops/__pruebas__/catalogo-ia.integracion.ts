// Operaciones de catálogo, clientes, proveedores y parámetros (lib/ops/entidades/catalogo-ia.ts) por el MCP real:
// HTTP de verdad (servidor Node local), cliente oficial del SDK, base efímera con las migraciones reales.
// Recorrido:
//   A) clientes: buscar → editar (propuesta sin escribir, confirmación) · documento de otro cliente rechazado ·
//      correo inválido · id que no vino de una búsqueda rechazado · vaciar un dato · clientes.proyectos.
//   B) catálogo: buscar y consultar · editar precio (la cotización hecha no cambia, el SKU no cambia) · reglas de
//      precio, precio directo, stock y publicación · crear → anular → no vuelve a salir en la búsqueda · proveedor
//      asignar y quitar · proveedores.editar con reglas.
//   C) parámetros: buscar y consultar · fijar con reglas (pesos enteros, sin cambio, clave no editable, rango) e
//      historial con quién y cuándo.
//   E) cuentas bancarias del proveedor: alta (banco y Nequi), una sola principal, reglas por tipo, listado enmascarado,
//      cambio y borrado. Cada id viene de una búsqueda reciente.
//   D) permisos: un empleado comercial no cambia productos ni ve parámetros, ni crea ni lista cuentas de proveedor.
// El límite del MCP es de 60 peticiones por minuto y token: cada bloque usa su propio token.
// La app lee DATABASE_URL al cargarse: la base efímera se fija ANTES de importarla.
// Correr: lib/... vía /tmp/run_totales.sh lib/ops/__pruebas__/catalogo-ia.integracion.ts
import assert from 'node:assert/strict'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import postgres from 'postgres'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { crearBaseEfimera, verificarUrlSegura } from '../../db/__pruebas__/base-efimera'
import { SEMBRADO, sembrar } from '../../db/__pruebas__/m2-datos'

const COMERCIAL = 'f3f3f3f3-0000-4000-8000-0000000000c1'
const PROVEEDOR = 'f2f2f2f2-0000-4000-8000-0000000000b1'
/** Un id que ninguna búsqueda devolvió: la procedencia debe rechazarlo. */
const UUID_AJENO = '9e9e9e9e-0000-4000-8000-00000000f0f0'
/** Bancos de prueba: uno activo y uno inactivo (una cuenta no puede usar un banco cerrado). */
const BANCO = 'b0b0b0b0-0000-4000-8000-0000000000e1'
const BANCO_INACTIVO = 'b0b0b0b0-0000-4000-8000-0000000000e2'

type Texto = { content: Array<{ type: string; text: string }>; isError?: boolean }
interface Respuesta {
  ok: boolean
  texto: string
  json: unknown
}
type Llamador = (dominio: string, operacion: string, argumentos?: Record<string, unknown>) => Promise<Respuesta>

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
  const cliente = new Client({ name: 'prueba-catalogo-ia', version: '1.0.0' })
  const transporte = new StreamableHTTPClientTransport(url, { requestInit: { headers: { Authorization: `Bearer ${token}` } } })
  await cliente.connect(transporte)
  return cliente
}

/** Cada llamada tiene tiempo límite: si el MCP no responde, la prueba falla con el nombre de la operación. */
function crearLlamador(cliente: Client): Llamador {
  return async (dominio, operacion, argumentos = {}) => {
    let temporizador: NodeJS.Timeout | undefined
    const tope = new Promise<never>((_, rechazar) => {
      temporizador = setTimeout(() => rechazar(new Error(`sin respuesta a ${dominio}.${operacion} en 20 s`)), 20_000)
    })
    try {
      const r = (await Promise.race([
        cliente.callTool({ name: 'ejecutar', arguments: { dominio, operacion, argumentos } }),
        tope,
      ])) as Texto
      const texto = r.content[0].text
      return { ok: !r.isError, texto, json: r.isError ? null : JSON.parse(texto) }
    } finally {
      clearTimeout(temporizador)
    }
  }
}

/** Datos que el recorrido necesita y que sembrar() no trae: un empleado comercial, un proveedor, parámetros. */
async function sembrarExtra(raw: postgres.Sql): Promise<void> {
  await raw`INSERT INTO usuarios (id, email, tipo, rol_empleado, nombre) VALUES
    (${COMERCIAL}, 'catalogo-ia-comercial@prueba.test', 'empleado', 'comercial', 'Prueba Comercial')`
  await raw`INSERT INTO proveedores (id, nombre, nit) VALUES (${PROVEEDOR}, 'Tableros Prueba QA', '900123456')`
  await raw`INSERT INTO parametros (clave, grupo, tipo, valor_texto, unidad, descripcion) VALUES
    ('valor_hora_desarrollador', 'finanzas', 'texto', '150000', 'COP/h', 'Tarifa por hora del desarrollador técnico'),
    ('valor_hora_carpintero', 'finanzas', 'texto', '120000', 'COP/h', 'Tarifa por hora del carpintero'),
    ('valor_hora_auxiliar', 'finanzas', 'texto', '90000', 'COP/h', 'Tarifa por hora del auxiliar'),
    ('tipo_costo_default', 'finanzas', 'texto', 'por_modulos', NULL, 'Tipo de costo por defecto'),
    ('transiciones_proyecto', 'proyectos', 'texto', '{"borrador":["cotizado"]}', NULL, 'Transiciones de estado de proyecto')`
  await raw`INSERT INTO parametros (clave, grupo, tipo, valor_numeric, unidad, descripcion) VALUES
    ('dias_habiles_por_mes', 'finanzas', 'numerico', 22, 'días', 'Días hábiles por mes')`
  await raw`INSERT INTO bancos (id, nombre, activo) VALUES
    (${BANCO}, 'Bancolombia QA', true),
    (${BANCO_INACTIVO}, 'Banco cerrado QA', false)`
}

async function main() {
  const base = await crearBaseEfimera('catalogoia')
  process.env.DATABASE_URL = verificarUrlSegura(base.url)
  const raw = postgres(base.url, { prepare: false, max: 2 })
  const servidor = createServer()
  const clientesMcp: Client[] = []
  try {
    await sembrar(raw)
    await sembrarExtra(raw)
    const { manejarMcpOps } = await import('../adaptadores/mcp')
    const { depsMcpOpsProduccion, depsOpsProduccion } = await import('../composicion')
    const { OPERACIONES } = await import('../registro')
    const { OPERACIONES_CATALOGO_IA } = await import('../entidades/catalogo-ia')
    const { crearTokenMcp } = await import('../../mcp/tokens')
    const { repositorioTokensMcp } = await import('../../mcp/repositorio-tokens')
    const depsTokens = { repo: repositorioTokensMcp, ahora: () => new Date() }
    // El registro de producción aún no incluye estas operaciones: el núcleo de la prueba las añade explícitamente.
    const deps = {
      ...depsMcpOpsProduccion,
      nucleo: { ...depsOpsProduccion, operaciones: [...OPERACIONES, ...OPERACIONES_CATALOGO_IA] },
    }

    servidor.on('request', (req, res) => {
      puente((r) => manejarMcpOps(r, deps), req, res).catch((e) => {
        res.statusCode = 500
        res.end(String(e))
      })
    })
    await new Promise<void>((ok) => servidor.listen(0, '127.0.0.1', ok))
    const url = new URL(`http://127.0.0.1:${(servidor.address() as AddressInfo).port}/api/mcp`)

    const abrir = async (usuarioId: string, etiqueta: string): Promise<Llamador> => {
      const { token } = await crearTokenMcp(usuarioId, etiqueta, depsTokens)
      const cliente = await conectar(url, token)
      clientesMcp.push(cliente)
      return crearLlamador(cliente)
    }
    const proponer = async (llamar: Llamador, dominio: string, operacion: string, argumentos: Record<string, unknown>): Promise<string> => {
      const r = await llamar(dominio, operacion, argumentos)
      assert.ok(r.ok, `${dominio}.${operacion} debe proponerse: ${r.texto}`)
      return (r.json as { propuestaId: string }).propuestaId
    }
    const confirmar = async (llamar: Llamador, id: string): Promise<Record<string, unknown>> => {
      const r = await llamar('propuestas', 'confirmar', { id })
      assert.ok(r.ok, `confirmar debe aplicar la propuesta: ${r.texto}`)
      return (r.json as { resultado: Record<string, unknown> }).resultado
    }
    const rechazada = async (llamar: Llamador, dominio: string, operacion: string, argumentos: Record<string, unknown>, fragmento: string) => {
      const r = await llamar(dominio, operacion, argumentos)
      assert.equal(r.ok, false, `${dominio}.${operacion} debía rechazarse (${fragmento})`)
      assert.ok(r.texto.includes(fragmento), `motivo esperado "${fragmento}", llegó: ${r.texto}`)
    }
    const idPorEtiqueta = (json: unknown, etiqueta: string): string => {
      const r = (json as { resultados: Array<{ id: string; etiqueta: string }> }).resultados.find((x) => x.etiqueta === etiqueta)
      assert.ok(r, `la búsqueda debe devolver "${etiqueta}"`)
      return r.id
    }

    // ── A) Clientes ─────────────────────────────────────────────────────
    const a = await abrir(SEMBRADO.usuario, 'catalogo-ia clientes')
    const busGarcia = await a('clientes', 'buscar', { texto: 'Garcia Prueba' })
    assert.ok(busGarcia.ok, busGarcia.texto)
    assert.ok(
      (busGarcia.json as { resultados: Array<{ id: string }> }).resultados.some((c) => c.id === SEMBRADO.clienteGarcia),
      'clientes.buscar encuentra a Garcia',
    )

    await rechazada(a, 'clientes', 'editar', { clienteId: SEMBRADO.clienteGarcia }, 'Indica al menos un dato')
    console.log('ok   clientes.editar sin campos: rechazado por el esquema')

    await rechazada(a, 'clientes', 'editar', { clienteId: UUID_AJENO, telefono: '1' }, 'no viene de una búsqueda reciente')
    console.log('ok   clientes.editar con un id que no vino de una búsqueda: rechazado')

    await rechazada(a, 'clientes', 'editar', { clienteId: SEMBRADO.clienteGarcia, email: 'no-es-correo' }, 'El correo no es válido')
    console.log('ok   clientes.editar con correo inválido: rechazado')

    await rechazada(a, 'clientes', 'editar', { clienteId: SEMBRADO.clienteGarcia, documento: '2002' }, 'Ya existe un cliente con ese documento')
    const docGarcia = await raw`SELECT documento FROM clientes WHERE id = ${SEMBRADO.clienteGarcia}`
    assert.equal(docGarcia[0].documento, '1001', 'el documento duplicado no se guarda')
    console.log('ok   clientes.editar con el documento de otro cliente: rechazado, sin cambios')

    const pTel = await proponer(a, 'clientes', 'editar', { clienteId: SEMBRADO.clienteGarcia, telefono: '3001112233' })
    const telAntes = await raw`SELECT telefono FROM clientes WHERE id = ${SEMBRADO.clienteGarcia}`
    assert.equal(telAntes[0].telefono, null, 'proponer no escribe')
    const resTel = await confirmar(a, pTel)
    assert.equal(resTel.clienteId, SEMBRADO.clienteGarcia)
    const telDespues = await raw`SELECT telefono FROM clientes WHERE id = ${SEMBRADO.clienteGarcia}`
    assert.equal(telDespues[0].telefono, '3001112233')
    console.log('ok   clientes.editar: la propuesta no escribe; confirmada guarda el teléfono')

    const pCorreo = await proponer(a, 'clientes', 'editar', { clienteId: SEMBRADO.clienteGarcia, email: '' })
    await confirmar(a, pCorreo)
    const correoDb = await raw`SELECT email FROM clientes WHERE id = ${SEMBRADO.clienteGarcia}`
    assert.equal(correoDb[0].email, null, 'un correo vacío borra el dato')
    console.log('ok   clientes.editar: un valor vacío borra el dato')

    const proy = await a('clientes', 'proyectos', { clienteId: SEMBRADO.clienteGarcia })
    assert.ok(proy.ok, proy.texto)
    const pr = proy.json as { total: number; proyectos: Array<{ codigo: string | null }> }
    assert.equal(pr.total, 1)
    assert.equal(pr.proyectos[0].codigo, 'COT-2026-11-01-01')
    console.log('ok   clientes.proyectos: lista la cotización del cliente')

    // ── B) Catálogo y proveedores ───────────────────────────────────────
    const b = await abrir(SEMBRADO.usuario, 'catalogo-ia catalogo')
    const busTab = await b('catalogo', 'productos_buscar', { texto: 'Tablero melamina' })
    assert.ok(busTab.ok && (busTab.json as { resultados: Array<{ id: string }> }).resultados.some((p) => p.id === SEMBRADO.productoTablero), 'productos_buscar encuentra el tablero')

    const cons = await b('catalogo', 'producto_consultar', { id: SEMBRADO.productoTablero })
    assert.ok(cons.ok, cons.texto)
    const cp = cons.json as { sku: string; precioPublico: string; anulado: boolean }
    assert.equal(cp.precioPublico, '45000.00')
    assert.equal(cp.anulado, false)
    const skuTablero = cp.sku
    console.log('ok   catalogo.producto_consultar: precio, SKU y estado del tablero')

    const pPrecio = await proponer(b, 'catalogo', 'producto_editar', { productoId: SEMBRADO.productoTablero, precioPublico: '50000' })
    const totalAntes = await raw`SELECT total_linea FROM items_variante WHERE variante_id = ${SEMBRADO.espacio} AND catalogo_id = ${SEMBRADO.productoTablero}`
    await confirmar(b, pPrecio)
    const prodDb = await raw`SELECT precio_publico, sku FROM productos_catalogo WHERE id = ${SEMBRADO.productoTablero}`
    assert.equal(String(prodDb[0].precio_publico), '50000.00')
    assert.equal(prodDb[0].sku, skuTablero, 'el SKU no cambia')
    const totalDespues = await raw`SELECT total_linea FROM items_variante WHERE variante_id = ${SEMBRADO.espacio} AND catalogo_id = ${SEMBRADO.productoTablero}`
    assert.equal(String(totalDespues[0].total_linea), String(totalAntes[0].total_linea), 'la cotización hecha no cambia con el precio nuevo')
    console.log('ok   catalogo.producto_editar: precio cambia, SKU no, la cotización hecha no cambia')

    await rechazada(b, 'catalogo', 'producto_editar', { productoId: SEMBRADO.productoTablero, precioPublico: '0' }, 'mayor que cero')
    await rechazada(b, 'catalogo', 'producto_editar', { productoId: SEMBRADO.productoTablero, precioDirecto: '60000' }, 'no puede ser mayor que el precio público')
    await rechazada(b, 'catalogo', 'producto_editar', { productoId: SEMBRADO.productoTablero, stockActual: -1 }, 'no puede ser negativo')
    await rechazada(b, 'catalogo', 'producto_editar', { productoId: SEMBRADO.productoTablero, publicadoWeb: true }, 'necesita precio público e imagen')
    await rechazada(b, 'catalogo', 'producto_editar', { productoId: UUID_AJENO, precioPublico: '1000' }, 'no viene de una búsqueda reciente')
    console.log('ok   catalogo.producto_editar: precio cero, precio directo mayor, stock negativo, publicar sin imagen y id ajeno rechazados')

    const pCrear = await proponer(b, 'catalogo', 'producto_crear', { descripcion: 'QA-CAT Producto para anular', precioPublico: '1000' })
    const idNuevo = (await confirmar(b, pCrear)).productoId as string
    const busNuevo = await b('catalogo', 'productos_buscar', { texto: 'QA-CAT Producto para anular' })
    assert.ok(busNuevo.ok && (busNuevo.json as { resultados: Array<{ id: string }> }).resultados.some((p) => p.id === idNuevo), 'el producto nuevo sale en la búsqueda')
    const pAnular = await proponer(b, 'catalogo', 'producto_anular', { productoId: idNuevo })
    await confirmar(b, pAnular)
    const anuladoDb = await raw`SELECT anulado FROM productos_catalogo WHERE id = ${idNuevo}`
    assert.equal(anuladoDb[0].anulado, true)
    await rechazada(b, 'catalogo', 'producto_anular', { productoId: idNuevo }, 'ya está anulado')
    const busAnulado = await b('catalogo', 'productos_buscar', { texto: 'QA-CAT Producto para anular' })
    assert.equal((busAnulado.json as { resultados: Array<{ id: string }> }).resultados.some((p) => p.id === idNuevo), false, 'un producto anulado no sale en la búsqueda')
    console.log('ok   catalogo.producto_anular: anulado, no vuelve a salir en la búsqueda, anularlo otra vez se rechaza')

    const busProv = await b('proveedores', 'buscar', { texto: 'Tableros Prueba' })
    assert.ok(busProv.ok && (busProv.json as { resultados: Array<{ id: string }> }).resultados.some((p) => p.id === PROVEEDOR), 'proveedores.buscar encuentra el proveedor')
    const pProv = await proponer(b, 'catalogo', 'producto_proveedor', { productoId: SEMBRADO.productoTablero, proveedorId: PROVEEDOR })
    await confirmar(b, pProv)
    const provDb = await raw`SELECT proveedor_id FROM productos_catalogo WHERE id = ${SEMBRADO.productoTablero}`
    assert.equal(provDb[0].proveedor_id, PROVEEDOR)
    const pQuitar = await proponer(b, 'catalogo', 'producto_quitar_proveedor', { productoId: SEMBRADO.productoTablero })
    await confirmar(b, pQuitar)
    const sinProv = await raw`SELECT proveedor_id FROM productos_catalogo WHERE id = ${SEMBRADO.productoTablero}`
    assert.equal(sinProv[0].proveedor_id, null)
    await rechazada(b, 'catalogo', 'producto_quitar_proveedor', { productoId: SEMBRADO.productoTablero }, 'no tiene proveedor asignado')
    console.log('ok   catalogo.producto_proveedor: asignar y quitar; quitar sin proveedor se rechaza')

    await rechazada(b, 'proveedores', 'editar', { proveedorId: PROVEEDOR, nombre: '' }, 'no puede estar vacío')
    await rechazada(b, 'proveedores', 'editar', { proveedorId: PROVEEDOR, diasEntregaDefault: -1 }, 'no pueden ser negativos')
    const pPrv = await proponer(b, 'proveedores', 'editar', { proveedorId: PROVEEDOR, ciudad: 'Medellín', diasEntregaDefault: 7, tarifaFlete: '15000', email: '' })
    await confirmar(b, pPrv)
    const prvDb = await raw`SELECT ciudad, dias_entrega_default, tarifa_flete, email FROM proveedores WHERE id = ${PROVEEDOR}`
    assert.equal(prvDb[0].ciudad, 'Medellín')
    assert.equal(prvDb[0].dias_entrega_default, 7)
    assert.equal(String(prvDb[0].tarifa_flete), '15000.00')
    assert.equal(prvDb[0].email, null)
    console.log('ok   proveedores.editar: reglas de nombre y días; la propuesta confirmada guarda ciudad, días, flete y vacía el correo')

    // ── C) Parámetros ───────────────────────────────────────────────────
    const c = await abrir(SEMBRADO.usuario, 'catalogo-ia parametros')
    const bp = await c('parametros', 'buscar', { texto: 'valor_hora' })
    assert.ok(bp.ok, bp.texto)
    const filasHora = (bp.json as { total: number; resultados: Array<{ editable: boolean }> })
    assert.equal(filasHora.total, 3)
    assert.ok(filasHora.resultados.every((r) => r.editable), 'las tarifas son editables')
    const idDev = idPorEtiqueta(bp.json, 'valor_hora_desarrollador')
    const consDev = await c('parametros', 'consultar', { id: idDev })
    assert.equal((consDev.json as { valor: string }).valor, '150000')
    console.log('ok   parametros.buscar y consultar: tarifas con su valor y editables')

    await rechazada(c, 'parametros', 'fijar', { parametroId: idDev, valor: '150000,50' }, 'sin centavos')
    await rechazada(c, 'parametros', 'fijar', { parametroId: idDev, valor: '150.000' }, 'no hay nada que cambiar')
    console.log('ok   parametros.fijar: centavos y valor igual rechazados')

    const busTrans = await c('parametros', 'buscar', { texto: 'transiciones' })
    const idTrans = idPorEtiqueta(busTrans.json, 'transiciones_proyecto')
    await rechazada(c, 'parametros', 'fijar', { parametroId: idTrans, valor: '{}' }, 'no se puede cambiar desde el asistente')
    await rechazada(c, 'parametros', 'fijar', { parametroId: UUID_AJENO, valor: '1' }, 'no viene de una búsqueda reciente')
    console.log('ok   parametros.fijar: clave no editable y id ajeno rechazados')

    const pFijar = await proponer(c, 'parametros', 'fijar', { parametroId: idDev, valor: '165.000', motivo: 'Ajuste anual QA' })
    const sinEscribir = await raw`SELECT valor_texto FROM parametros WHERE id = ${idDev}`
    assert.equal(sinEscribir[0].valor_texto, '150000', 'proponer no escribe')
    const resFijar = await confirmar(c, pFijar)
    assert.equal(resFijar.valor, '165000')
    const valorDb = await raw`SELECT valor_texto FROM parametros WHERE id = ${idDev}`
    assert.equal(valorDb[0].valor_texto, '165000')
    const hist = await raw`SELECT valor_texto_anterior, valor_texto_nuevo, actor_id, actor_rol, motivo FROM parametros_historial WHERE parametro_id = ${idDev}`
    assert.equal(hist.length, 1, 'un cambio deja un registro de historial')
    assert.equal(hist[0].valor_texto_anterior, '150000')
    assert.equal(hist[0].valor_texto_nuevo, '165000')
    assert.equal(hist[0].actor_id, SEMBRADO.usuario, 'queda registrado quién cambió')
    assert.equal(hist[0].actor_rol, 'admin')
    assert.equal(hist[0].motivo, 'Ajuste anual QA')
    console.log('ok   parametros.fijar: tarifa 150000 → 165000 con historial (anterior, nuevo, actor, motivo)')

    const busDias = await c('parametros', 'buscar', { texto: 'dias_habiles' })
    const idDias = idPorEtiqueta(busDias.json, 'dias_habiles_por_mes')
    await rechazada(c, 'parametros', 'fijar', { parametroId: idDias, valor: '32' }, 'entero entre 1 y 31')
    const pDias = await proponer(c, 'parametros', 'fijar', { parametroId: idDias, valor: '20' })
    await confirmar(c, pDias)
    const diasDb = await raw`SELECT valor_numeric FROM parametros WHERE id = ${idDias}`
    assert.equal(String(diasDb[0].valor_numeric), '20.00')
    const histDias = await raw`SELECT valor_numeric_anterior, valor_numeric_nuevo FROM parametros_historial WHERE parametro_id = ${idDias}`
    assert.equal(String(histDias[0].valor_numeric_anterior), '22.00')
    assert.equal(String(histDias[0].valor_numeric_nuevo), '20.00')
    console.log('ok   parametros.fijar numérico: días hábiles fuera de rango rechazados; 22 → 20 con historial')

    // ── E) Cuentas bancarias del proveedor ──────────────────────────────
    const cb = await abrir(SEMBRADO.usuario, 'catalogo-ia cuentas proveedor')
    const busPrv2 = await cb('proveedores', 'buscar', { texto: 'Tableros Prueba' })
    assert.ok(busPrv2.ok && (busPrv2.json as { resultados: Array<{ id: string }> }).resultados.some((p) => p.id === PROVEEDOR), 'proveedores.buscar encuentra el proveedor de cuentas')
    const cuentasDb = () =>
      raw`SELECT id, tipo, alias, banco_id, tipo_cuenta, numero_cuenta, tipo_llave, llave, es_principal, activa
          FROM proveedor_cuentas_bancarias WHERE proveedor_id = ${PROVEEDOR} ORDER BY created_at`
    assert.equal((await cuentasDb()).length, 0, 'el proveedor de prueba empieza sin cuentas')

    await rechazada(cb, 'proveedores', 'cuenta_banco_crear', { proveedorId: PROVEEDOR, tipo: 'banco', bancoId: BANCO, titular: 'Veta de Oro SAS' }, 'El número de cuenta es obligatorio')
    await rechazada(cb, 'proveedores', 'cuenta_banco_crear', { proveedorId: PROVEEDOR, tipo: 'banco', numeroCuenta: '1234567890', titular: 'Veta de Oro SAS' }, 'Selecciona un banco')
    await rechazada(cb, 'proveedores', 'cuenta_banco_crear', { proveedorId: PROVEEDOR, tipo: 'banco', bancoId: BANCO_INACTIVO, numeroCuenta: '1234567890', titular: 'Veta de Oro SAS' }, 'no existe o está inactivo')
    await rechazada(cb, 'proveedores', 'cuenta_banco_crear', { proveedorId: PROVEEDOR, tipo: 'nequi', titular: 'Veta de Oro SAS' }, 'El celular asociado es obligatorio')
    await rechazada(cb, 'proveedores', 'cuenta_banco_crear', { proveedorId: PROVEEDOR, tipo: 'otro', alias: '   ' }, 'Indica al menos un alias o una llave')
    await rechazada(cb, 'proveedores', 'cuenta_banco_crear', { proveedorId: PROVEEDOR, tipo: 'cheque', alias: 'X' }, 'debe ser banco')
    await rechazada(cb, 'proveedores', 'cuenta_banco_crear', { proveedorId: UUID_AJENO, tipo: 'otro', alias: 'X' }, 'no viene de una búsqueda reciente')
    assert.equal((await cuentasDb()).length, 0, 'ningún rechazo deja una cuenta a medias')
    console.log('ok   proveedores.cuenta_banco_crear: rechazos (banco sin banco, sin número o inactivo; nequi sin celular; otro vacío; tipo inválido; proveedor ajeno)')

    const pBanco = await proponer(cb, 'proveedores', 'cuenta_banco_crear', { proveedorId: PROVEEDOR, tipo: 'banco', bancoId: BANCO, tipoCuenta: 'ahorros', numeroCuenta: '1234567890', titular: 'Veta de Oro SAS', alias: 'Bancolombia ahorros QA', esPrincipal: true })
    assert.equal((await cuentasDb()).length, 0, 'proponer no escribe')
    const resBanco = await confirmar(cb, pBanco)
    assert.equal(resBanco.proveedorId, PROVEEDOR)
    const idBanco = resBanco.cuentaBancariaId as string
    const filaBanco = (await cuentasDb()).find((f) => f.id === idBanco)
    assert.ok(filaBanco, 'la cuenta quedó guardada')
    assert.equal(filaBanco.tipo, 'banco')
    assert.equal(filaBanco.banco_id, BANCO)
    assert.equal(filaBanco.numero_cuenta, '1234567890', 'el número se guarda completo')
    assert.equal(filaBanco.es_principal, true)
    assert.equal(filaBanco.activa, true)
    console.log('ok   proveedores.cuenta_banco_crear: banco como principal con su número completo; proponer no escribe')

    const pNequi = await proponer(cb, 'proveedores', 'cuenta_banco_crear', { proveedorId: PROVEEDOR, tipo: 'nequi', llave: '3001234567', titular: 'Veta de Oro SAS', alias: 'Nequi QA', esPrincipal: true })
    const idNequi = (await confirmar(cb, pNequi)).cuentaBancariaId as string
    const trasNequi = await cuentasDb()
    assert.deepEqual(trasNequi.filter((f) => f.es_principal).map((f) => f.id), [idNequi], 'la nueva principal deja sin principal a la anterior')
    const nequi = trasNequi.find((f) => f.id === idNequi)
    assert.equal(nequi?.tipo_llave, 'telefono', 'el tipo de llave por defecto es teléfono, como en la pantalla')
    assert.equal(nequi?.banco_id, null, 'una llave no guarda banco')
    assert.equal(nequi?.numero_cuenta, null, 'una llave no guarda número de cuenta')
    console.log('ok   proveedores.cuenta_banco_crear: Nequi principal desmarca la anterior; sin banco ni número')

    await rechazada(cb, 'proveedores', 'cuentas_listar', { proveedorId: UUID_AJENO }, 'No existe un proveedor')
    const listado = await cb('proveedores', 'cuentas_listar', { proveedorId: PROVEEDOR })
    assert.ok(listado.ok, listado.texto)
    const lj = listado.json as { total: number; cuentas: Array<{ id: string; banco: string | null; numeroCuenta: string | null }> }
    assert.equal(lj.total, 2)
    assert.equal(lj.cuentas[0].id, idNequi, 'la principal sale primero')
    const enBanco = lj.cuentas.find((c) => c.id === idBanco)
    assert.equal(enBanco?.banco, 'Bancolombia QA', 'el listado trae el nombre del banco')
    assert.ok(enBanco?.numeroCuenta?.endsWith('7890'), 'el número sale con sus últimos 4 dígitos')
    assert.ok(!listado.texto.includes('1234567890'), 'el número completo no sale en el listado')
    console.log('ok   proveedores.cuentas_listar: principal primero, banco por nombre, número enmascarado, proveedor ajeno rechazado')

    await rechazada(cb, 'proveedores', 'cuenta_banco_actualizar', { cuentaBancariaId: UUID_AJENO, alias: 'X' }, 'no viene de una búsqueda reciente')
    await rechazada(cb, 'proveedores', 'cuenta_banco_actualizar', { cuentaBancariaId: idBanco }, 'Indica al menos un dato')
    await rechazada(cb, 'proveedores', 'cuenta_banco_actualizar', { cuentaBancariaId: idBanco, numeroCuenta: '' }, 'El número de cuenta es obligatorio')
    await rechazada(cb, 'proveedores', 'cuenta_banco_actualizar', { cuentaBancariaId: idNequi, tipo: 'banco' }, 'Selecciona un banco')
    assert.equal((await cuentasDb()).find((f) => f.id === idBanco)?.numero_cuenta, '1234567890', 'los rechazos no cambian la cuenta')
    console.log('ok   proveedores.cuenta_banco_actualizar: id ajeno, sin cambios, número vacío y cambio a banco sin banco rechazados')

    const pAct = await proponer(cb, 'proveedores', 'cuenta_banco_actualizar', { cuentaBancariaId: idBanco, esPrincipal: true, alias: 'Bancolombia ahorros QA (principal)' })
    assert.equal((await cuentasDb()).find((f) => f.id === idBanco)?.alias, 'Bancolombia ahorros QA', 'proponer no escribe')
    await confirmar(cb, pAct)
    const trasAct = await cuentasDb()
    assert.deepEqual(trasAct.filter((f) => f.es_principal).map((f) => f.id), [idBanco], 'la principal pasa a la cuenta bancaria')
    const bancoDb = trasAct.find((f) => f.id === idBanco)
    assert.equal(bancoDb?.alias, 'Bancolombia ahorros QA (principal)')
    assert.equal(bancoDb?.numero_cuenta, '1234567890', 'lo que no se indicó se conserva (número)')
    console.log('ok   proveedores.cuenta_banco_actualizar: la principal pasa a la cuenta bancaria; el resto de datos se conserva')

    const pDel = await proponer(cb, 'proveedores', 'cuenta_banco_eliminar', { cuentaBancariaId: idNequi })
    assert.ok((await cuentasDb()).some((f) => f.id === idNequi), 'proponer no borra')
    await confirmar(cb, pDel)
    assert.equal((await cuentasDb()).some((f) => f.id === idNequi), false, 'confirmada, la cuenta se borra')
    await rechazada(cb, 'proveedores', 'cuenta_banco_eliminar', { cuentaBancariaId: idNequi }, 'No existe una cuenta bancaria del proveedor')
    assert.equal((await cuentasDb()).length, 1, 'queda solo la cuenta bancaria')
    console.log('ok   proveedores.cuenta_banco_eliminar: la propuesta no borra; confirmada borra; borrarla otra vez se rechaza')

    // ── D) Permisos: un empleado comercial no cambia productos ni ve parámetros ──
    const d = await abrir(COMERCIAL, 'catalogo-ia comercial')
    const precioBisagraAntes = await raw`SELECT precio_publico FROM productos_catalogo WHERE id = ${SEMBRADO.productoBisagra}`
    const editarComercial = await d('catalogo', 'producto_editar', { productoId: SEMBRADO.productoBisagra, precioPublico: '4000' })
    assert.equal(editarComercial.ok, false, 'el comercial no propone cambios de producto (solo administración)')
    const precioBisagraDespues = await raw`SELECT precio_publico FROM productos_catalogo WHERE id = ${SEMBRADO.productoBisagra}`
    assert.equal(String(precioBisagraDespues[0].precio_publico), String(precioBisagraAntes[0].precio_publico))
    const parametrosComercial = await d('parametros', 'buscar', { texto: 'valor_hora' })
    assert.equal(parametrosComercial.ok, false, 'el comercial no ve parámetros del sistema')
    const altaComercial = await d('proveedores', 'cuenta_banco_crear', { proveedorId: PROVEEDOR, tipo: 'otro', alias: 'Intento comercial' })
    assert.equal(altaComercial.ok, false, 'el comercial no crea cuentas de proveedor (compras)')
    const listaComercial = await d('proveedores', 'cuentas_listar', { proveedorId: PROVEEDOR })
    assert.equal(listaComercial.ok, false, 'el comercial no ve cuentas de proveedor (compras)')
    const intentoDb = await raw`SELECT count(*)::int AS n FROM proveedor_cuentas_bancarias WHERE alias = 'Intento comercial'`
    assert.equal(intentoDb[0].n, 0, 'el intento del comercial no deja cuenta')
    console.log('ok   permisos: el comercial no crea ni lista cuentas de proveedor')
    console.log('ok   permisos: el comercial no cambia productos ni consulta parámetros, y el precio no se toca')

    console.log('catalogo-ia: completo')
  } finally {
    for (const cliente of clientesMcp) await cliente.close().catch(() => {})
    servidor.closeAllConnections()
    await new Promise<void>((ok) => servidor.close(() => ok()))
    await raw.end({ timeout: 5 })
    await base.destruir()
  }
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
