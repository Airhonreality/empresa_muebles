// Ficha del proyecto y cotizador por MCP (área FICHA, orden del Supervisor 2026-12-19).
// La IA hace cada cambio como lo haría un humano: proponer → confirmar, con las mismas reglas del ERP.
// Recorrido (HTTP real contra el manejador MCP, base efímera con las migraciones reales):
//   1) contrato del área: 32 operaciones ficha.*, nombres únicos, dominio ficha, disponibles en MCP.
//   2) mano de obra: fijar jornadas por espacio cambia el total con la tarifa por rol; jornadas inválidas se rechazan.
//   3) parámetros financieros: descuento > subtotal, IVA fuera de 0-100 y garantía fuera de rango se rechazan;
//      los válidos llegan a subtotal, IVA y total, y quedan auditados.
//   4) datos maestros y cliente: solo con un id de búsqueda reciente (procedencia); sin ella se rechazan.
//   5) condiciones: abonos que no suman 100 se rechazan al proponer.
//   6) espacios y variantes: crear (con jornadas), editar, duplicar, activar variante, eliminar; con BOM no se borra.
//   7) ítems: al agregar, el precio lo fija el catálogo (no se envía); al editar, el precio y el producto se pueden
//      cambiar (decisión del dueño, 2026-12-29: como un administrador en el ERP); cantidad, comentario, eliminar; con BOM
//      queda anulado; producto anulado se rechaza. 7b) ítem libre: sin producto, con nombre, precio y grupo del espacio.
//   8) grupos: crear, subgrupo, mover (mismo espacio), renombrar, eliminar con y sin subgrupos.
//   9) crear cotización vacía: código COT-AAAA-MM-DD-NNN (como el generador del ERP), estado activa, sin cliente.
//  10) grupos: duplicar trae ítems y descripción (ids nuevos, "(copia)"); la descripción se lee y escribe solo como texto.
//  11) acabados del espacio: reemplazo completo en orden; solo acabados que devolvió tienda.acabados_listar.
//  12) artefactos: crear (nace pendiente de verificación), editar (null borra), categoría y fotos rechazadas.
//  13) documentos: solo enlaces ya subidos (R2 o Drive); alojador y número de enlaces validados; borrado por id de la ficha.
//  14) plantillas: guardar un espacio como plantilla (nombre único) y materializarla en la cotización con sus ítems.
//  15) salida grande: 25 ítems llegan completos por MCP; el chat los recibe con `_recortes` (total y mostrados), nunca cortados.
//  16) verificador: solo un comercial activo, con id de equipo.personas_buscar, se guarda; otro empleado y un id sin búsqueda se rechazan.
// La app lee DATABASE_URL al cargarse: la base efímera se fija ANTES de importarla. Correr: /tmp/run_totales.sh <archivo>.
import assert from 'node:assert/strict'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import postgres from 'postgres'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { crearBaseEfimera, verificarUrlSegura } from '../../db/__pruebas__/base-efimera'
import { SEMBRADO, sembrar } from '../../db/__pruebas__/m2-datos'
import { R2_PUBLIC_DOMAIN } from '../../r2/sanitize'
import type { SesionEmpleado } from '../../auth/session'
import { randomUUID } from 'node:crypto'

type Texto = { content: Array<{ type: string; text: string }>; isError?: boolean }
type Resultado = { ok: boolean; texto: string; json: unknown }
type Escritura = { ok: boolean; texto: string; salida: Record<string, unknown> }

/** Forma de `ficha.consultar` que usa esta prueba (lo demás se ignora). */
type Consulta = {
  encontrado: boolean
  proyecto: {
    nombreProyecto: string
    direccionObra: string | null
    estado: string
    cliente: { id: string; nombre: string } | null
    parametros: { aplicaIva: boolean; descuentoComercial: unknown }
    condicionesComerciales: unknown
  }
  espacios: Array<{
    id: string
    nombreEspacio: string
    activa: boolean
    jornadas: { desarrolloTecnico: unknown; ensamblajeTaller: unknown; instalacionObra: unknown }
    artefactos: Array<{
      id: string
      categoria: string
      dimensionesMm: string | null
      tipoSpecifique: string | null
      ubicacion: string | null
      descripcion: string | null
      requiereVerificacion: boolean
      validado: boolean
    }>
    acabados: Array<{ acabadoId: string; descripcionUso: string; orden: number }>
  }>
  grupos: Array<{ id: string; espacioId: string; padreId: string | null; nombre: string }>
  documentos: Array<{ id: string; etapa: string; alojador: string; nombre: string; enlaces: number }>
  items: Array<{
    id: string
    espacioId: string
    productoId: string | null
    nombre: string | null
    cantidad: unknown
    precioUnitario: unknown
    totalLinea: unknown
    anulado: boolean
    esReferencial: boolean
    fuenteReferencial?: string
    grupoReferencial?: string
    comentario: string | null
    grupoId: string | null
  }>
  totales: { manoObra: { total: unknown }; subtotal: unknown; iva: unknown; total: unknown } | null
}

const num = (v: unknown) => Number(v)
const FICHA_COTIZACION = SEMBRADO.proyecto
const ID_INEXISTENTE = '99999999-0000-4000-8000-000000000000'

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
  const cliente = new Client({ name: 'prueba-ficha', version: '1.0.0' })
  const transporte = new StreamableHTTPClientTransport(url, { requestInit: { headers: { Authorization: `Bearer ${token}` } } })
  await cliente.connect(transporte)
  return cliente
}

async function main() {
  const base = await crearBaseEfimera('ficha')
  process.env.DATABASE_URL = verificarUrlSegura(base.url)
  const raw = postgres(base.url, { prepare: false, max: 2 })
  const servidor = createServer()
  let cliente: Client | null = null
  try {
    await sembrar(raw)
    const { manejarMcpOps } = await import('../adaptadores/mcp')
    const { depsMcpOpsProduccion } = await import('../composicion')
    const { crearTokenMcp } = await import('../../mcp/tokens')
    const { repositorioTokensMcp } = await import('../../mcp/repositorio-tokens')
    const { OPERACIONES } = await import('../registro')
    const { OPERACIONES_FICHA, DOMINIO_FICHA } = await import('../entidades/ficha')
    const depsTokens = { repo: repositorioTokensMcp, ahora: () => new Date() }

    // Las operaciones del área se integran en registro.ts al final; mientras tanto se suman aquí, sin nombres repetidos.
    const operaciones = [...new Map([...OPERACIONES, ...OPERACIONES_FICHA].map((o) => [o.nombre, o])).values()]
    const deps = { ...depsMcpOpsProduccion, nucleo: { ...depsMcpOpsProduccion.nucleo, operaciones } }
    servidor.on('request', (req, res) => {
      puente((r) => manejarMcpOps(r, deps), req, res).catch((e) => {
        res.statusCode = 500
        res.end(String(e))
      })
    })
    await new Promise<void>((ok) => servidor.listen(0, '127.0.0.1', ok))
    const url = new URL(`http://127.0.0.1:${(servidor.address() as AddressInfo).port}/api/mcp`)

    // El límite es de 60 llamadas por minuto y por token: se usa un token nuevo cada 40 llamadas.
    const LLAMADAS_POR_TOKEN = 40
    let sesiones = 0
    let usadas = 0
    async function clienteActual(): Promise<Client> {
      if (!cliente || usadas >= LLAMADAS_POR_TOKEN) {
        if (cliente) await cliente.close().catch(() => {})
        sesiones += 1
        const { token } = await crearTokenMcp(SEMBRADO.usuario, `prueba ficha ${sesiones}`, depsTokens)
        cliente = await conectar(url, token)
        usadas = 0
      }
      usadas += 1
      return cliente
    }

    /** Una llamada a `ejecutar` con tiempo límite: si el MCP no responde, la prueba falla con el nombre de la operación. */
    async function llamar(dominio: string, operacion: string, argumentos: Record<string, unknown> = {}): Promise<Resultado> {
      const c = await clienteActual()
      let temporizador: NodeJS.Timeout | undefined
      const tope = new Promise<never>((_, rechazar) => {
        temporizador = setTimeout(() => rechazar(new Error(`sin respuesta a ${dominio}.${operacion} en 20 s`)), 20_000)
      })
      try {
        const r = (await Promise.race([c.callTool({ name: 'ejecutar', arguments: { dominio, operacion, argumentos } }), tope])) as Texto
        return { ok: !r.isError, texto: r.content[0].text, json: r.isError ? null : (JSON.parse(r.content[0].text) as unknown) }
      } finally {
        clearTimeout(temporizador)
      }
    }

    /** Propone una operación de la ficha sin confirmarla (lo que la IA ve antes de aplicar). */
    const proponer = (operacion: string, argumentos: Record<string, unknown>) => llamar('ficha', operacion, argumentos)

    /** Propone y confirma: devuelve la salida de la operación. */
    async function escribir(operacion: string, argumentos: Record<string, unknown>): Promise<Escritura> {
      const propuesta = await llamar('ficha', operacion, argumentos)
      if (!propuesta.ok) return { ok: false, texto: propuesta.texto, salida: {} }
      const propuestaId = (propuesta.json as { propuestaId: string }).propuestaId
      const confirmacion = await llamar('propuestas', 'confirmar', { id: propuestaId })
      if (!confirmacion.ok) return { ok: false, texto: confirmacion.texto, salida: {} }
      // propuestas.confirmar devuelve { estado, resultado, sinCambios }: resultado es la salida de la operación.
      const cuerpo = confirmacion.json as { estado: string; resultado: Record<string, unknown> | null }
      if (cuerpo.estado !== 'ejecutada' || cuerpo.resultado === null) {
        return { ok: false, texto: `la propuesta no quedó ejecutada (estado ${cuerpo.estado})`, salida: {} }
      }
      return { ok: true, texto: confirmacion.texto, salida: cuerpo.resultado }
    }

    /** Cotización sobre la que trabajan los bloques de grupos, acabados, artefactos, documentos y plantillas. */
    let cotizacionActiva = FICHA_COTIZACION

    /** Lectura de la ficha: también deja vigente la procedencia de sus ids para las escrituras siguientes. */
    async function consultar(id: string = cotizacionActiva): Promise<Consulta> {
      const r = await llamar('ficha', 'consultar', { cotizacionId: id })
      assert.equal(r.ok, true, `ficha.consultar: ${r.texto}`)
      return r.json as Consulta
    }

    // ── 1) Contrato del área ─────────────────────────────────────────────────────
    const nombres = OPERACIONES_FICHA.map((o) => o.nombre)
    assert.equal(OPERACIONES_FICHA.length, 32, 'el área ficha tiene 32 operaciones')
    assert.equal(new Set(nombres).size, nombres.length, 'nombres de operación únicos')
    assert.ok(nombres.every((n) => n.startsWith('ficha.')), 'todas las operaciones empiezan por ficha.')
    assert.ok(OPERACIONES_FICHA.every((o) => o.dominio === 'ficha' && o.superficies.includes('mcp')), 'dominio ficha y disponibles en MCP')
    assert.ok(DOMINIO_FICHA.nombre.length > 0, 'el dominio tiene nombre')
    console.log('ok   contrato: 32 operaciones ficha.*, dominio ficha, disponibles en MCP')

    // Tarifas por hora explícitas (si no, son cero): 50.000 desarrollo, 30.000 ensamblaje, 20.000 instalación.
    await raw`INSERT INTO parametros (clave, tipo, valor_numeric) VALUES
      ('valor_hora_desarrollador', 'numerico', 50000),
      ('valor_hora_carpintero', 'numerico', 30000),
      ('valor_hora_auxiliar', 'numerico', 20000)
      ON CONFLICT (clave) DO UPDATE SET valor_numeric = EXCLUDED.valor_numeric, valor_texto = NULL, valor_booleano = NULL, tipo = 'numerico'`

    // ── 2) Lectura y mano de obra ────────────────────────────────────────────────
    const inicial = await consultar()
    assert.equal(inicial.encontrado, true)
    assert.equal(inicial.espacios.length, 1, 'la cotización sembrada tiene un espacio')
    assert.equal(inicial.items.filter((i) => !i.anulado).length, 2, 'y dos ítems')
    assert.equal(num(inicial.totales?.manoObra.total), 0, 'sin jornadas, la mano de obra es cero')
    const noExiste = await llamar('ficha', 'consultar', { cotizacionId: ID_INEXISTENTE })
    assert.equal(noExiste.ok, true)
    assert.equal((noExiste.json as { encontrado: boolean }).encontrado, false, 'id inexistente: no encontrado')
    const idMalo = await llamar('ficha', 'consultar', { cotizacionId: 'no-es-uuid' })
    assert.equal(idMalo.ok, false, 'un id que no es uuid se rechaza')
    console.log('ok   lectura: la ficha trae espacios, ítems y totales; id inexistente y mal formado se tratan')

    const jornadas = await escribir('jornadas_fijar', {
      espacioId: SEMBRADO.espacio,
      jornadasDesarrolloTecnico: '2',
      jornadasEnsamblajeTaller: '1.5',
      jornadasInstalacionObra: '0.5',
    })
    assert.equal(jornadas.ok, true, jornadas.texto)
    const trasJornadas = await consultar()
    assert.equal(num(trasJornadas.espacios[0].jornadas.desarrolloTecnico), 2, 'jornadas de desarrollo guardadas')
    assert.equal(num(trasJornadas.totales?.manoObra.total), 155000, 'mano de obra: 2×50.000 + 1,5×30.000 + 0,5×20.000')
    console.log('ok   mano de obra: fijar jornadas por espacio entra al total (155.000)')

    const jornadaTexto = await proponer('jornadas_fijar', { espacioId: SEMBRADO.espacio, jornadasDesarrolloTecnico: 'abc', jornadasEnsamblajeTaller: '0', jornadasInstalacionObra: '0' })
    assert.equal(jornadaTexto.ok, false, 'jornada que no es número: rechazada')
    const jornadaNegativa = await proponer('jornadas_fijar', { espacioId: SEMBRADO.espacio, jornadasDesarrolloTecnico: '-1', jornadasEnsamblajeTaller: '0', jornadasInstalacionObra: '0' })
    assert.equal(jornadaNegativa.ok, false, 'jornada negativa: rechazada')
    const jornadaAjena = await proponer('jornadas_fijar', { espacioId: ID_INEXISTENTE, jornadasDesarrolloTecnico: '1', jornadasEnsamblajeTaller: '0', jornadasInstalacionObra: '0' })
    assert.equal(jornadaAjena.ok, false)
    assert.match(jornadaAjena.texto, /búsqueda reciente/, 'un espacio no buscado antes: sin procedencia')
    console.log('ok   mano de obra: jornadas inválidas y espacios sin procedencia se rechazan')

    // ── 3) Parámetros financieros ─────────────────────────────────────────────────
    const descuentoAlto = await proponer('parametros_financieros_actualizar', { cotizacionId: FICHA_COTIZACION, descuentoComercial: '1000000' })
    assert.equal(descuentoAlto.ok, false, 'descuento mayor que el subtotal: rechazado')
    assert.match(descuentoAlto.texto, /descuento/i)
    const ivaAlto = await proponer('parametros_financieros_actualizar', { cotizacionId: FICHA_COTIZACION, aplicaIva: true, porcentajeIva: '150' })
    assert.equal(ivaAlto.ok, false, 'IVA fuera de 0-100: rechazado (el ERP lo recortaba en silencio)')
    assert.match(ivaAlto.texto, /entre 0 y 100/)
    const garantiaAlta = await proponer('parametros_financieros_actualizar', { cotizacionId: FICHA_COTIZACION, garantiaAnios: 99 })
    assert.equal(garantiaAlta.ok, false, 'garantía fuera de rango: rechazada')

    const params = await escribir('parametros_financieros_actualizar', {
      cotizacionId: FICHA_COTIZACION,
      costosOperativos: '10000',
      imprevistosInstalacion: '2000',
      descuentoComercial: '5000',
      ajusteArbitrario: '0',
      aplicaIva: true,
      porcentajeIva: '19',
      garantiaAnios: 3,
    })
    assert.equal(params.ok, true, params.texto)
    const conParams = await consultar()
    assert.equal(num(conParams.proyecto.parametros.descuentoComercial), 5000, 'descuento guardado')
    assert.equal(conParams.proyecto.parametros.aplicaIva, true, 'IVA activo')
    assert.equal(num(conParams.totales?.subtotal), 266000, 'materiales 104.000 + mano de obra 155.000 + costos 10.000 + imprevistos 2.000 − descuento 5.000')
    assert.equal(num(conParams.totales?.iva), 50540, 'IVA 19% sobre 266.000')
    assert.equal(num(conParams.totales?.total), 316540, 'total con IVA')
    const auditoria = await raw`SELECT count(*)::int AS n FROM audit_logs WHERE accion = 'actualizar_montos_proyecto' AND entidad_id = ${FICHA_COTIZACION}`
    assert.ok(auditoria[0].n >= 1, 'el cambio de montos queda en la auditoría')
    console.log('ok   parámetros: descuento, IVA y costos llegan a subtotal (266.000), IVA (50.540) y total (316.540); auditados')

    // ── 4) Datos maestros y cliente ───────────────────────────────────────────────
    const busquedaLopez = await llamar('clientes', 'buscar', { texto: 'Lopez' })
    assert.equal(busquedaLopez.ok, true, busquedaLopez.texto)
    assert.ok(busquedaLopez.texto.includes(SEMBRADO.clienteLopez), 'la búsqueda devuelve el cliente Lopez')
    const clienteSinBusqueda = await proponer('cliente_asignar', { cotizacionId: FICHA_COTIZACION, clienteId: ID_INEXISTENTE })
    assert.equal(clienteSinBusqueda.ok, false)
    assert.match(clienteSinBusqueda.texto, /búsqueda reciente/, 'cliente sin búsqueda previa: sin procedencia')
    const asignado = await escribir('cliente_asignar', { cotizacionId: FICHA_COTIZACION, clienteId: SEMBRADO.clienteLopez })
    assert.equal(asignado.ok, true, asignado.texto)
    const datos = await escribir('datos_actualizar', { cotizacionId: FICHA_COTIZACION, nombreProyecto: 'Cocina Lopez QA', direccionObra: 'Calle 1 # 2-3' })
    assert.equal(datos.ok, true, datos.texto)
    const conDatos = await consultar()
    assert.equal(conDatos.proyecto.cliente?.nombre, 'Lopez Prueba', 'el cliente asignado queda en la cotización')
    assert.equal(conDatos.proyecto.nombreProyecto, 'Cocina Lopez QA')
    assert.equal(conDatos.proyecto.direccionObra, 'Calle 1 # 2-3')
    const sinCambios = await proponer('datos_actualizar', { cotizacionId: FICHA_COTIZACION })
    assert.equal(sinCambios.ok, false)
    assert.match(sinCambios.texto, /al menos un dato/)
    const tipoMalo = await proponer('datos_actualizar', { cotizacionId: FICHA_COTIZACION, tipoProyecto: 'otro' })
    assert.equal(tipoMalo.ok, false, 'tipo de proyecto fuera de la lista: rechazado')
    console.log('ok   datos y cliente: cambian solo con búsqueda previa; sin cambios o con tipo inválido se rechazan')

    // ── 5) Condiciones comerciales ────────────────────────────────────────────────
    const abonosMal = await proponer('condiciones_guardar', {
      cotizacionId: FICHA_COTIZACION,
      garantiaAnios: 3,
      diasEntrega: 30,
      abonos: [{ razon: 'Anticipo', porcentaje: 60 }, { razon: 'Saldo', porcentaje: 30 }],
    })
    assert.equal(abonosMal.ok, false, 'abonos que no suman 100: rechazados al proponer')
    assert.match(abonosMal.texto, /deben sumar 100/)
    const garantiaMal = await proponer('condiciones_guardar', { cotizacionId: FICHA_COTIZACION, garantiaAnios: 11 })
    assert.equal(garantiaMal.ok, false, 'garantía de 11 años: fuera de rango')
    const condiciones = await escribir('condiciones_guardar', {
      cotizacionId: FICHA_COTIZACION,
      garantiaAnios: 3,
      diasEntrega: 30,
      abonos: [{ razon: 'Anticipo', porcentaje: 50 }, { razon: 'Saldo', porcentaje: 50 }],
    })
    assert.equal(condiciones.ok, true, condiciones.texto)
    const conCondiciones = await consultar()
    assert.match(JSON.stringify(conCondiciones.proyecto.condicionesComerciales), /Anticipo/, 'los abonos quedan guardados')
    console.log('ok   condiciones: abonos que no suman 100 y garantía fuera de rango se rechazan; las válidas se guardan')

    // ── 6) Espacios y variantes ───────────────────────────────────────────────────
    const closet = await escribir('espacio_crear', {
      cotizacionId: FICHA_COTIZACION,
      nombreEspacio: 'Closet QA',
      nombreVariante: 'Estándar',
      tipoEspacio: 'closet',
      jornadasDesarrolloTecnico: '1',
    })
    assert.equal(closet.ok, true, closet.texto)
    const closetId = closet.salida.espacioId as string
    const conCloset = await consultar()
    const espacioCloset = conCloset.espacios.find((e) => e.id === closetId)
    assert.ok(espacioCloset && espacioCloset.activa === true && num(espacioCloset.jornadas.desarrolloTecnico) === 1, 'espacio nuevo activo con su jornada')
    assert.equal(num(conCloset.totales?.manoObra.total), 205000, 'el espacio nuevo suma su jornada (1 × 50.000)')

    const renombrado = await escribir('espacio_actualizar', { espacioId: closetId, nombreEspacio: 'Closet QA 2', descripcion: 'Closet de prueba' })
    assert.equal(renombrado.ok, true, renombrado.texto)

    const dup = await escribir('espacio_duplicar', { espacioId: closetId, vacio: true })
    assert.equal(dup.ok, true, dup.texto)
    const dupId = dup.salida.espacioId as string
    const conDup = await consultar()
    assert.equal(conDup.espacios.filter((e) => e.nombreEspacio === 'Closet QA 2').length, 2, 'hay dos variantes del mismo espacio')
    assert.equal(conDup.espacios.find((e) => e.id === dupId)?.activa, false, 'la variante duplicada nace inactiva')

    const activar = await escribir('variante_activar', { espacioId: dupId })
    assert.equal(activar.ok, true, activar.texto)
    const conActiva = await consultar()
    assert.equal(conActiva.espacios.find((e) => e.id === dupId)?.activa, true, 'la variante elegida queda activa')
    assert.equal(conActiva.espacios.find((e) => e.id === closetId)?.activa, false, 'la anterior queda inactiva')
    const activarAjena = await proponer('variante_activar', { espacioId: ID_INEXISTENTE })
    assert.equal(activarAjena.ok, false)
    assert.match(activarAjena.texto, /búsqueda reciente/)

    const bano = await escribir('espacio_duplicar', { espacioId: SEMBRADO.espacio, vacio: false, nuevoNombreEspacio: 'Baño QA' })
    assert.equal(bano.ok, true, bano.texto)
    const banoId = bano.salida.espacioId as string
    const conBano = await consultar()
    assert.equal(conBano.items.filter((i) => i.espacioId === banoId && !i.anulado).length, 2, 'duplicar con ítems copia los dos del espacio')

    const borrarDup = await escribir('espacio_eliminar', { espacioId: dupId })
    assert.equal(borrarDup.ok, true, borrarDup.texto)
    const conBorrado = await consultar()
    assert.equal(conBorrado.espacios.some((e) => e.id === dupId), false, 'el espacio eliminado ya no está en la ficha')
    console.log('ok   espacios: crear con jornadas (mano de obra 155.000 → 205.000), editar, duplicar, activar y eliminar')

    // ── 7) Ítems y BOM ─────────────────────────────────────────────────────────────
    const bom = await escribir('espacio_crear', { cotizacionId: FICHA_COTIZACION, nombreEspacio: 'Espacio BOM' })
    assert.equal(bom.ok, true, bom.texto)
    const bomId = bom.salida.espacioId as string
    await consultar() // deja vigente el id del espacio nuevo para las escrituras siguientes
    const agregadoBom = await escribir('item_agregar', { espacioId: bomId, productoId: SEMBRADO.productoTablero, cantidad: '1' })
    assert.equal(agregadoBom.ok, true, agregadoBom.texto)
    const conBom = await consultar()
    const itemBom = conBom.items.find((i) => i.espacioId === bomId)
    assert.ok(itemBom, 'el ítem del espacio BOM existe')
    const [esquema] = await raw`INSERT INTO schemas_proyecto (proyecto_id, version) VALUES (${FICHA_COTIZACION}, 1) RETURNING id`
    await raw`INSERT INTO bom_material (schema_id, cantidad, unidad, origen, item_variante_id) VALUES (${esquema.id}, 1, 'ud', 'cotizacion', ${itemBom.id})`
    const borrarBom = await proponer('espacio_eliminar', { espacioId: bomId })
    assert.equal(borrarBom.ok, false, 'espacio con lista de materiales: no se elimina')
    assert.match(borrarBom.texto, /lista de materiales/)
    const borrarItemBom = await escribir('item_eliminar', { itemId: itemBom.id })
    assert.equal(borrarItemBom.ok, true, borrarItemBom.texto)
    assert.equal(borrarItemBom.salida.resultado, true)
    const conItemBom = await consultar()
    assert.equal(conItemBom.items.find((i) => i.id === itemBom.id)?.anulado, true, 'con BOM, el ítem se anula y no se borra')
    console.log('ok   BOM: espacio con lista de materiales no se elimina; su ítem queda anulado, no borrado')

    const busquedaBisagra = await llamar('catalogo', 'productos_buscar', { texto: 'bisagra' })
    assert.equal(busquedaBisagra.ok, true, busquedaBisagra.texto)
    assert.ok(busquedaBisagra.texto.includes(SEMBRADO.productoBisagra), 'el catálogo devuelve la bisagra')

    await raw`INSERT INTO items_variante (variante_id, catalogo_id, cantidad, precio_unitario, total_linea, anulado)
      VALUES (${closetId}, ${SEMBRADO.productoAnulado}, 1, 1000, 1000, true)`
    await consultar() // deja vigentes los productos de la cotización, incluido el anulado
    const productoAnulado = await proponer('item_agregar', { espacioId: closetId, productoId: SEMBRADO.productoAnulado, cantidad: '1' })
    assert.equal(productoAnulado.ok, false, 'producto anulado: no se puede agregar')
    assert.match(productoAnulado.texto, /anulado/)

    const precioEnviado = await proponer('item_agregar', { espacioId: closetId, productoId: SEMBRADO.productoBisagra, cantidad: '4', precioUnitario: '1' })
    assert.equal(precioEnviado.ok, false, 'el precio no se envía: lo fija el catálogo')

    const bisagra = await escribir('item_agregar', { espacioId: closetId, productoId: SEMBRADO.productoBisagra, cantidad: '4', comentario: 'Para puerta izquierda' })
    assert.equal(bisagra.ok, true, bisagra.texto)
    const bisagraId = bisagra.salida.itemId as string
    assert.equal(num(bisagra.salida.totalLinea), 14000, '4 × 3.500 del catálogo')
    const conBisagra = await consultar()
    const itemBisagra = conBisagra.items.find((i) => i.id === bisagraId)
    assert.ok(itemBisagra && num(itemBisagra.precioUnitario) === 3500 && num(itemBisagra.cantidad) === 4, 'precio del catálogo y cantidad guardados')
    assert.equal(itemBisagra?.comentario, 'Para puerta izquierda', 'el comentario queda guardado')

    const actualizado = await escribir('item_actualizar', { itemId: bisagraId, cantidad: '5' })
    assert.equal(actualizado.ok, true, actualizado.texto)
    const conCantidad = await consultar()
    assert.equal(num(conCantidad.items.find((i) => i.id === bisagraId)?.totalLinea), 17500, 'cantidad 5 × 3.500')
    const cantidadCero = await proponer('item_actualizar', { itemId: bisagraId, cantidad: '0' })
    assert.equal(cantidadCero.ok, false, 'cantidad cero: rechazada')
    // Precio: como en el ERP, el precio de cualquier ítem se puede cambiar; la propuesta muestra antes → después.
    const propuestaPrecio = await proponer('item_actualizar', { itemId: bisagraId, precioUnitario: '4000' })
    assert.equal(propuestaPrecio.ok, true, propuestaPrecio.texto)
    assert.match(propuestaPrecio.texto, /precio \$3500 → \$4000/, 'la propuesta muestra el precio antes y después')
    const precioNuevo = await escribir('item_actualizar', { itemId: bisagraId, precioUnitario: '4000' })
    assert.equal(precioNuevo.ok, true, precioNuevo.texto)
    const conPrecioNuevo = await consultar()
    const itemPrecio = conPrecioNuevo.items.find((i) => i.id === bisagraId)
    assert.equal(num(itemPrecio?.precioUnitario), 4000, 'el precio cambia a 4.000')
    assert.equal(num(itemPrecio?.totalLinea), 20000, 'el total de la línea se recalcula: 5 × 4.000')

    // Producto: el ERP lo cambia por otro de catálogo vigente y con precio; sin precio enviado, el precio es el del catálogo
    // y el nombre personalizado queda vacío.
    const nombrePropio = await escribir('item_actualizar', { itemId: bisagraId, nombrePersonalizado: 'Bisagra de prueba' })
    assert.equal(nombrePropio.ok, true, nombrePropio.texto)
    const cambioProducto = await proponer('item_actualizar', { itemId: bisagraId, catalogoId: SEMBRADO.productoTablero })
    assert.equal(cambioProducto.ok, true, cambioProducto.texto)
    assert.match(cambioProducto.texto, /producto → /, 'la propuesta muestra el cambio de producto')
    const productoNuevo = await escribir('item_actualizar', { itemId: bisagraId, catalogoId: SEMBRADO.productoTablero })
    assert.equal(productoNuevo.ok, true, productoNuevo.texto)
    const conProducto = await consultar()
    const itemProducto = conProducto.items.find((i) => i.id === bisagraId)
    assert.equal(itemProducto?.productoId, SEMBRADO.productoTablero, 'el ítem apunta al producto nuevo')
    assert.equal(num(itemProducto?.precioUnitario), 45000, 'sin precio enviado, el precio es el del catálogo')
    assert.equal(num(itemProducto?.totalLinea), 225000, 'total de la línea: 5 × 45.000')
    assert.equal(itemProducto?.nombre, null, 'al cambiar de producto, el nombre personalizado queda vacío')
    const productoSinBusqueda = await proponer('item_actualizar', { itemId: bisagraId, catalogoId: ID_INEXISTENTE })
    assert.equal(productoSinBusqueda.ok, false, 'un producto que no devolvió una búsqueda no se usa')
    assert.match(productoSinBusqueda.texto, /búsqueda reciente/)
    const productoAnuladoEnItem = await proponer('item_actualizar', { itemId: bisagraId, catalogoId: SEMBRADO.productoAnulado })
    assert.equal(productoAnuladoEnItem.ok, false, 'un producto anulado no se asigna al ítem')
    assert.match(productoAnuladoEnItem.texto, /anulado/)
    const conPrecioPropio = await escribir('item_actualizar', { itemId: bisagraId, catalogoId: SEMBRADO.productoBisagra, precioUnitario: '3000' })
    assert.equal(conPrecioPropio.ok, true, conPrecioPropio.texto)
    const conPrecioDeCambio = await consultar()
    const itemPrecioPropio = conPrecioDeCambio.items.find((i) => i.id === bisagraId)
    assert.equal(itemPrecioPropio?.productoId, SEMBRADO.productoBisagra, 'vuelve a la bisagra')
    assert.equal(num(itemPrecioPropio?.precioUnitario), 3000, 'un precio enviado con el producto nuevo gana sobre el del catálogo')
    const precioNegativo = await proponer('item_actualizar', { itemId: bisagraId, precioUnitario: '-5' })
    assert.equal(precioNegativo.ok, false, 'precio negativo: rechazado')
    // El precio del catálogo se lee AL CONFIRMAR (como ficha.item_agregar): si el producto cambia de precio entre la
    // propuesta y la confirmación, se aplica el vigente.
    const propuestaCambio = await proponer('item_actualizar', { itemId: bisagraId, catalogoId: SEMBRADO.productoTablero })
    assert.equal(propuestaCambio.ok, true, propuestaCambio.texto)
    await raw`UPDATE productos_catalogo SET precio_publico = 46000 WHERE id = ${SEMBRADO.productoTablero}`
    const confirmaCambio = await llamar('propuestas', 'confirmar', { id: (propuestaCambio.json as { propuestaId: string }).propuestaId })
    assert.equal(confirmaCambio.ok, true, confirmaCambio.texto)
    const trasCambioPrecio = await consultar()
    assert.equal(num(trasCambioPrecio.items.find((i) => i.id === bisagraId)?.precioUnitario), 46000, 'al confirmar se aplica el precio vigente del catálogo (46.000), no el de la propuesta (45.000)')
    await raw`UPDATE productos_catalogo SET precio_publico = 45000 WHERE id = ${SEMBRADO.productoTablero}`

    const borrarBisagra = await escribir('item_eliminar', { itemId: bisagraId })
    assert.equal(borrarBisagra.ok, true, borrarBisagra.texto)
    const sinBisagra = await consultar()
    assert.equal(sinBisagra.items.some((i) => i.id === bisagraId), false, 'sin contrato ni BOM, el ítem se borra')
    console.log('ok   ítems: al agregar, precio del catálogo; al editar, precio (4.000) y producto (tablero, precio del catálogo, nombre vacío) cambian; anulado, sin búsqueda y precio negativo se rechazan')

    // ── 8) Grupos y subgrupos ─────────────────────────────────────────────────────
    const grupo = await escribir('grupo_crear', { espacioId: SEMBRADO.espacio, nombre: 'Puertas' })
    assert.equal(grupo.ok, true, grupo.texto)
    const grupoId = grupo.salida.grupoId as string
    const conGrupo = await consultar()
    const tablero = conGrupo.items.find((i) => i.espacioId === SEMBRADO.espacio && i.productoId === SEMBRADO.productoTablero && !i.anulado)
    assert.ok(tablero, 'el tablero de la cotización sembrada existe')
    const mover = await escribir('item_mover_a_grupo', { itemId: tablero.id, grupoId })
    assert.equal(mover.ok, true, mover.texto)
    const subgrupo = await escribir('subgrupo_crear', { grupoId, nombre: 'Frentes' })
    assert.equal(subgrupo.ok, true, subgrupo.texto)
    const subgrupoId = subgrupo.salida.grupoId as string
    const conSubgrupo = await consultar()
    assert.equal(conSubgrupo.grupos.find((g) => g.id === subgrupoId)?.padreId, grupoId, 'el subgrupo cuelga de su grupo')
    assert.equal(conSubgrupo.items.find((i) => i.id === tablero.id)?.grupoId, grupoId, 'el ítem quedó en el grupo')
    const padreConHijos = await proponer('grupo_eliminar', { grupoId })
    assert.equal(padreConHijos.ok, false, 'grupo con subgrupos: no se elimina')
    assert.match(padreConHijos.texto, /subgrupos/)

    const cajones = await escribir('grupo_crear', { espacioId: closetId, nombre: 'Cajones' })
    assert.equal(cajones.ok, true, cajones.texto)
    const cajonesId = cajones.salida.grupoId as string
    await consultar()
    const grupoAjeno = await proponer('item_mover_a_grupo', { itemId: tablero.id, grupoId: cajonesId })
    assert.equal(grupoAjeno.ok, false, 'un ítem no pasa a un grupo de otro espacio')
    assert.match(grupoAjeno.texto, /otro espacio/)

    const renombrarGrupo = await escribir('grupo_actualizar', { grupoId, nombre: 'Puertas y frentes', jornadasDesarrolloTecnico: '0.5' })
    assert.equal(renombrarGrupo.ok, true, renombrarGrupo.texto)
    const conRenombrado = await consultar()
    assert.equal(conRenombrado.grupos.find((g) => g.id === grupoId)?.nombre, 'Puertas y frentes', 'grupo renombrado')
    const estadoInvalido = await proponer('grupo_actualizar', { grupoId, estado: 'archivado' })
    assert.equal(estadoInvalido.ok, false, 'un estado fuera de temporal o permanente se rechaza')
    const permanente = await escribir('grupo_actualizar', { grupoId, estado: 'permanente' })
    assert.equal(permanente.ok, true, permanente.texto)
    const estadoGrupo = await raw`SELECT estado FROM grupos_item WHERE id = ${grupoId}`
    assert.equal(estadoGrupo[0]?.estado, 'permanente', 'el grupo queda permanente, como en el ERP')
    await consultar()

    const borrarSubgrupo = await escribir('grupo_eliminar', { grupoId: subgrupoId })
    assert.equal(borrarSubgrupo.ok, true, borrarSubgrupo.texto)
    const borrarGrupo = await escribir('grupo_eliminar', { grupoId })
    assert.equal(borrarGrupo.ok, true, borrarGrupo.texto)
    const conFinGrupos = await consultar()
    assert.equal(conFinGrupos.grupos.some((g) => g.id === grupoId), false, 'el grupo ya no está')
    assert.equal(conFinGrupos.items.find((i) => i.id === tablero.id)?.grupoId ?? null, null, 'al borrar el grupo, sus ítems quedan sin grupo y no se borran')
    console.log('ok   grupos: crear, subgrupo, mover (mismo espacio), renombrar y eliminar en orden; ítems no se pierden')

    // ── 7b) Ítem libre: sin producto de catálogo, con nombre y precio propios, dentro de un grupo de su espacio ──
    const espacioLibre = await escribir('espacio_crear', { cotizacionId: FICHA_COTIZACION, nombreEspacio: 'Espacio libre QA' })
    assert.equal(espacioLibre.ok, true, espacioLibre.texto)
    const espacioLibreId = espacioLibre.salida.espacioId as string
    await consultar()
    const grupoLibre = await escribir('grupo_crear', { espacioId: espacioLibreId, nombre: 'Herrajes QA' })
    assert.equal(grupoLibre.ok, true, grupoLibre.texto)
    const grupoLibreId = grupoLibre.salida.grupoId as string
    await consultar()
    const argumentosLibre = {
      espacioId: espacioLibreId,
      nombrePersonalizado: 'Manija de latón',
      cantidad: '2',
      precioUnitario: '15000',
      comentario: 'Acabado mate',
      esReferencial: true,
      fuenteReferencial: 'otro',
      grupoReferencial: 'Herrajes',
      grupoId: grupoLibreId,
    }
    const libreSinBusqueda = await proponer('item_libre_agregar', { ...argumentosLibre, grupoId: ID_INEXISTENTE })
    assert.equal(libreSinBusqueda.ok, false, 'un grupo que no devolvió una búsqueda no se usa')
    assert.match(libreSinBusqueda.texto, /búsqueda reciente/)
    const libreAjeno = await proponer('item_libre_agregar', { ...argumentosLibre, grupoId: cajonesId })
    assert.equal(libreAjeno.ok, false, 'un ítem libre no entra a un grupo de otro espacio')
    assert.match(libreAjeno.texto, /otro espacio/)
    const libreSinPrecio = await proponer('item_libre_agregar', { ...argumentosLibre, precioUnitario: undefined, grupoId: undefined })
    assert.equal(libreSinPrecio.ok, false, 'el ítem libre necesita precio')
    const libreResumen = await proponer('item_libre_agregar', { ...argumentosLibre, grupoId: undefined })
    assert.equal(libreResumen.ok, true, libreResumen.texto)
    assert.match(libreResumen.texto, /ítem libre/, 'la propuesta lo describe como ítem libre')
    assert.match(libreResumen.texto, /total \$30000/, 'la propuesta muestra el total de la línea')
    const libre = await escribir('item_libre_agregar', argumentosLibre)
    assert.equal(libre.ok, true, libre.texto)
    assert.equal(num(libre.salida.totalLinea), 30000, '2 × 15.000')
    const libreId = libre.salida.itemId as string
    const conLibre = await consultar()
    const itemLibre = conLibre.items.find((i) => i.id === libreId)
    assert.ok(itemLibre, 'el ítem libre queda en la ficha')
    assert.equal(itemLibre?.productoId, null, 'sin producto de catálogo')
    assert.equal(itemLibre?.nombre, 'Manija de latón', 'nombre propio')
    assert.equal(num(itemLibre?.precioUnitario), 15000, 'precio propio, no el de un catálogo')
    assert.equal(num(itemLibre?.totalLinea), 30000)
    assert.equal(itemLibre?.esReferencial, true, 'referencial')
    assert.equal(itemLibre?.fuenteReferencial, 'otro', 'con su fuente referencial')
    assert.equal(itemLibre?.grupoReferencial, 'Herrajes', 'con su grupo referencial')
    assert.equal(itemLibre?.grupoId, grupoLibreId, 'dentro de su grupo')
    assert.equal(itemLibre?.comentario, 'Acabado mate')
    const libreSinGrupo = await escribir('item_libre_agregar', { espacioId: espacioLibreId, nombrePersonalizado: 'Tornillos', cantidad: '10', precioUnitario: '100' })
    assert.equal(libreSinGrupo.ok, true, libreSinGrupo.texto)
    assert.equal(num(libreSinGrupo.salida.totalLinea), 1000, 'sin grupo, el total se calcula igual')
    console.log('ok   ítem libre: sin producto, con nombre, precio, total, referencial y grupo del mismo espacio; grupo ajeno y sin búsqueda se rechazan')

    // ── 9) Crear cotización vacía ─────────────────────────────────────────────────
    const nueva = await escribir('crear', { nombreProyecto: 'Proyecto QA ficha', direccionObra: 'Cra 1 # 2' })
    assert.equal(nueva.ok, true, nueva.texto)
    assert.match(String(nueva.salida.codigo), /^COT-\d{4}-\d{2}-\d{2}-\d{3}$/, 'código COT-AAAA-MM-DD-NNN')
    const busquedaNueva = await llamar('cotizacion', 'buscar', { texto: 'Proyecto QA ficha' })
    assert.equal(busquedaNueva.ok, true, busquedaNueva.texto)
    assert.ok(busquedaNueva.texto.includes(nueva.salida.proyectoId as string), 'la cotización nueva aparece en la búsqueda')
    const ficha = await consultar(nueva.salida.proyectoId as string)
    assert.equal(ficha.proyecto.estado, 'activa', 'cotización nueva en estado activa')
    assert.equal(ficha.proyecto.cliente, null, 'sin cliente hasta asignarlo')
    assert.equal(ficha.espacios.length, 0, 'sin espacios hasta agregarlos')
    console.log('ok   crear: cotización vacía con código COT-AAAA-MM-DD-NNN, activa y sin cliente')

    // ── 10) Grupos: duplicar y descripción (solo texto) ──────────────────────────
    // Los bloques 10–14 usan una cotización nueva y pequeña para leer cada resultado sin ruido. La salida grande
    // (25 ítems, MCP completo y chat anotado) se verifica en el bloque 15.
    const cotizacionPrueba = await escribir('crear', { nombreProyecto: 'Proyecto QA ficha 10-14', direccionObra: 'Cra 2 # 3' })
    assert.equal(cotizacionPrueba.ok, true, cotizacionPrueba.texto)
    cotizacionActiva = cotizacionPrueba.salida.proyectoId as string
    await consultar()
    const espacioGrupos = await escribir('espacio_crear', { cotizacionId: cotizacionActiva, nombreEspacio: 'Espacio grupos QA' })
    assert.equal(espacioGrupos.ok, true, espacioGrupos.texto)
    const espacioGruposId = espacioGrupos.salida.espacioId as string
    await consultar()
    const gabineteRes = await escribir('grupo_crear', { espacioId: espacioGruposId, nombre: 'Gabinete QA' })
    assert.equal(gabineteRes.ok, true, gabineteRes.texto)
    const gabineteId = gabineteRes.salida.grupoId as string
    const bisagraGab = await escribir('item_agregar', { espacioId: espacioGruposId, productoId: SEMBRADO.productoBisagra, cantidad: '2' })
    assert.equal(bisagraGab.ok, true, bisagraGab.texto)
    const itemGabId = bisagraGab.salida.itemId as string
    await consultar()
    const movidoAGrupo = await escribir('item_mover_a_grupo', { itemId: itemGabId, grupoId: gabineteId })
    assert.equal(movidoAGrupo.ok, true, movidoAGrupo.texto)
    const descripcionGab = await escribir('grupo_descripcion_actualizar', { grupoId: gabineteId, descripcion: 'Cuerpo bajo, puertas abatibles' })
    assert.equal(descripcionGab.ok, true, descripcionGab.texto)
    await consultar()
    const duplicado = await escribir('grupo_duplicar', { grupoId: gabineteId })
    assert.equal(duplicado.ok, true, duplicado.texto)
    assert.equal(duplicado.salida.nombre, 'Gabinete QA (copia)', 'la copia lleva "(copia)" en el nombre')
    assert.equal(duplicado.salida.espacioId, espacioGruposId, 'la copia queda en el mismo espacio')
    const copiaId = duplicado.salida.grupoId as string
    assert.notEqual(copiaId, gabineteId, 'la copia tiene id nuevo')
    const trasDuplicar = await consultar()
    const itemsCopia = trasDuplicar.items.filter((i) => i.grupoId === copiaId)
    assert.equal(itemsCopia.length, 1, 'la copia trae sus ítems')
    assert.equal(itemsCopia[0].productoId, SEMBRADO.productoBisagra, 'el ítem copiado conserva su producto')
    assert.notEqual(itemsCopia[0].id, itemGabId, 'el ítem copiado tiene id nuevo')
    assert.equal(trasDuplicar.items.find((i) => i.id === itemGabId)?.grupoId, gabineteId, 'el ítem original se queda en su grupo')
    const descCopia = await llamar('ficha', 'grupo_descripcion_consultar', { grupoId: copiaId })
    assert.equal(descCopia.ok, true, descCopia.texto)
    assert.deepEqual(descCopia.json, { grupoId: copiaId, existe: true, descripcion: 'Cuerpo bajo, puertas abatibles' }, 'la copia trae la descripción')
    const descOriginal = await llamar('ficha', 'grupo_descripcion_consultar', { grupoId: gabineteId })
    assert.deepEqual(descOriginal.json, { grupoId: gabineteId, existe: true, descripcion: 'Cuerpo bajo, puertas abatibles' }, 'el original no cambia')
    const duplicarSinBusqueda = await proponer('grupo_duplicar', { grupoId: ID_INEXISTENTE })
    assert.equal(duplicarSinBusqueda.ok, false, 'un grupo que no devolvió una búsqueda no se duplica')
    assert.match(duplicarSinBusqueda.texto, /búsqueda reciente/)
    const descripcionSinBusqueda = await proponer('grupo_descripcion_actualizar', { grupoId: ID_INEXISTENTE, descripcion: 'x' })
    assert.equal(descripcionSinBusqueda.ok, false, 'un grupo que no devolvió una búsqueda no cambia su descripción')
    assert.match(descripcionSinBusqueda.texto, /búsqueda reciente/)
    const descripcionConFotos = await proponer('grupo_descripcion_actualizar', { grupoId: gabineteId, descripcion: 'x', fotosEspacio: [] })
    assert.equal(descripcionConFotos.ok, false, 'las fotos no entran por MCP: la entrada es estricta')
    const consultaSinGrupo = await llamar('ficha', 'grupo_descripcion_consultar', { grupoId: ID_INEXISTENTE })
    assert.equal(consultaSinGrupo.ok, false, 'consultar la descripción de un grupo inexistente falla')
    assert.match(consultaSinGrupo.texto, /no existe/)
    console.log('ok   grupos: duplicar trae ítems y descripción (ids nuevos, "(copia)"); descripción solo texto; sin búsqueda se rechaza')

    // ── 11) Acabados del espacio (procedencia de tienda.acabados_listar) ────────
    const espacioAcab = await escribir('espacio_crear', { cotizacionId: cotizacionActiva, nombreEspacio: 'Espacio acabados QA' })
    assert.equal(espacioAcab.ok, true, espacioAcab.texto)
    const espacioAcabId = espacioAcab.salida.espacioId as string
    await consultar()
    const [acabadoA, acabadoB, acabadoBorrable] = (await raw`INSERT INTO catalogo_acabados (nombre, familia, color, marca) VALUES
      ('QA-IA Melamina Blanca', 'melamina', 'Blanco', 'Pelikano'),
      ('QA-IA Melamina Roble', 'melamina', 'Roble', 'Egger'),
      ('QA-IA Vidrio Bronce', 'vidrio', 'Bronce', 'Pelikano')
      RETURNING id`).map((f) => f.id as string)
    const catalogo = await llamar('tienda', 'acabados_listar', {})
    assert.equal(catalogo.ok, true, catalogo.texto)
    const [acabadoNoBuscado] = (await raw`INSERT INTO catalogo_acabados (nombre) VALUES ('QA-IA Sin buscar') RETURNING id`).map((f) => f.id as string)
    const fijados = await escribir('espacio_acabados_fijar', {
      espacioId: espacioAcabId,
      acabados: [
        { acabadoId: acabadoA, descripcionUso: 'Mesón de isla' },
        { acabadoId: acabadoB, descripcionUso: 'Fachada módulo 1' },
      ],
    })
    assert.equal(fijados.ok, true, fijados.texto)
    assert.deepEqual((fijados.salida.acabados as Array<{ orden: number }>).map((a) => a.orden), [0, 1], 'orden 0..n-1')
    const conAcabados = await consultar()
    const acabadosFicha = conAcabados.espacios.find((e) => e.id === espacioAcabId)?.acabados ?? []
    assert.deepEqual(
      acabadosFicha.map((a) => [a.acabadoId, a.descripcionUso]),
      [[acabadoA, 'Mesón de isla'], [acabadoB, 'Fachada módulo 1']],
      'la ficha muestra los acabados en orden',
    )
    const reemplazados = await escribir('espacio_acabados_fijar', {
      espacioId: espacioAcabId,
      acabados: [{ acabadoId: acabadoB, descripcionUso: 'Fachada módulo 1 (revisada)' }],
    })
    assert.equal(reemplazados.ok, true, reemplazados.texto)
    const trasReemplazo = await consultar()
    assert.equal(trasReemplazo.espacios.find((e) => e.id === espacioAcabId)?.acabados.length, 1, 'reemplazo completo: queda solo el nuevo')
    const quitados = await escribir('espacio_acabados_fijar', { espacioId: espacioAcabId, acabados: [] })
    assert.equal(quitados.ok, true, quitados.texto)
    const sinAcabados = await consultar()
    assert.equal(sinAcabados.espacios.find((e) => e.id === espacioAcabId)?.acabados.length, 0, 'lista vacía quita todos los acabados')
    const noBuscado = await proponer('espacio_acabados_fijar', { espacioId: espacioAcabId, acabados: [{ acabadoId: acabadoNoBuscado, descripcionUso: 'x' }] })
    assert.equal(noBuscado.ok, false, 'un acabado que no devolvió una búsqueda no se usa')
    assert.match(noBuscado.texto, /búsqueda reciente/)
    await raw`DELETE FROM catalogo_acabados WHERE id = ${acabadoBorrable}`
    const borrado = await proponer('espacio_acabados_fijar', { espacioId: espacioAcabId, acabados: [{ acabadoId: acabadoBorrable, descripcionUso: 'x' }] })
    assert.equal(borrado.ok, false, 'un acabado borrado después de buscarlo se rechaza al proponer')
    assert.match(borrado.texto, /no existe en el catálogo/)
    console.log('ok   acabados: reemplazo completo en orden con procedencia de tienda; no buscado o borrado se rechaza')

    // ── 12) Artefactos del espacio ───────────────────────────────────────────────
    const artefacto = await escribir('artefacto_crear', {
      espacioId: espacioAcabId, categoria: 'determinante', dimensionesMm: '600x720', tipoSpecifique: 'Horno empotrado', ubicacion: 'Pared norte',
    })
    assert.equal(artefacto.ok, true, artefacto.texto)
    assert.equal(artefacto.salida.requiereVerificacion, true, 'nace pendiente de verificación')
    const artefactoId = artefacto.salida.artefactoId as string
    const conArtefacto = await consultar()
    const enFicha = conArtefacto.espacios.find((e) => e.id === espacioAcabId)?.artefactos.find((a) => a.id === artefactoId)
    assert.ok(enFicha, 'el artefacto aparece en la ficha del espacio')
    assert.equal(enFicha?.categoria, 'determinante')
    assert.equal(enFicha?.validado, false, 'sin verificar hasta que una persona lo valide en el ERP')
    const editado = await escribir('artefacto_actualizar', { artefactoId, descripcion: 'Con cajón inferior', ubicacion: null })
    assert.equal(editado.ok, true, editado.texto)
    assert.equal(editado.salida.descripcion, 'Con cajón inferior')
    assert.equal(editado.salida.ubicacion, null, 'null borra el campo')
    const artefactoSinCambios = await proponer('artefacto_actualizar', { artefactoId })
    assert.equal(artefactoSinCambios.ok, false, 'editar sin indicar ningún campo se rechaza')
    assert.match(artefactoSinCambios.texto, /al menos un/)
    const categoriaMala = await proponer('artefacto_crear', { espacioId: espacioAcabId, categoria: 'otra' })
    assert.equal(categoriaMala.ok, false, 'categoría fuera del catálogo del ERP')
    const fotoExterna = await proponer('artefacto_crear', { espacioId: espacioAcabId, categoria: 'determinante', fotoUrls: [{ url: 'https://evil.example/cotizador/artefactos/x.webp' }] })
    assert.equal(fotoExterna.ok, false, 'una foto de fuera del bucket no entra por MCP')
    const fotoEnArchivos = await proponer('artefacto_crear', { espacioId: espacioAcabId, categoria: 'determinante', archivosUrls: [`${R2_PUBLIC_DOMAIN}/cotizador/artefactos/1-foto.webp`] })
    assert.equal(fotoEnArchivos.ok, false, 'una foto de la carpeta de fotos no entra en la lista de archivos')
    const artefactoNoBuscado = await proponer('artefacto_actualizar', { artefactoId: ID_INEXISTENTE, descripcion: 'x' })
    assert.equal(artefactoNoBuscado.ok, false, 'un artefacto que no devolvió una búsqueda no se edita')
    assert.match(artefactoNoBuscado.texto, /búsqueda reciente/)
    console.log('ok   artefactos: crear pendiente de verificación, editar (null borra), categoría, y fotos o archivos de fuera de su carpeta rechazados')

    // ── 13) Documentos: solo enlaces ya subidos ─────────────────────────────────
    const docR2 = await escribir('documento_crear', {
      cotizacionId: cotizacionActiva, etapa: 'cotizacion', alojador: 'r2', enlaces: [`${R2_PUBLIC_DOMAIN}/QA-IA/planos.pdf`], nombre: 'Planos QA',
    })
    assert.equal(docR2.ok, true, docR2.texto)
    const docDrive = await escribir('documento_crear', {
      cotizacionId: cotizacionActiva, etapa: 'pre_venta', alojador: 'drive_veta_erp', enlaces: ['https://drive.google.com/file/d/QA-IA-medidas/view'], nombre: 'Medidas en Drive',
    })
    assert.equal(docDrive.ok, true, docDrive.texto)
    assert.equal(docDrive.salida.enlaces, 1, 'un enlace de Drive')
    const conDocs = await consultar()
    const docsQA = conDocs.documentos.filter((d) => d.nombre === 'Planos QA' || d.nombre === 'Medidas en Drive')
    assert.equal(docsQA.length, 2, 'los dos documentos aparecen en la ficha')
    const r2Externo = await proponer('documento_crear', {
      cotizacionId: cotizacionActiva, etapa: 'cotizacion', alojador: 'r2', enlaces: ['https://ejemplo.com/archivo.pdf'], nombre: 'Externo',
    })
    assert.equal(r2Externo.ok, false, 'un alojador r2 solo acepta URLs del bucket')
    assert.match(r2Externo.texto, /ya subidas/)
    const driveDos = await proponer('documento_crear', {
      cotizacionId: cotizacionActiva, etapa: 'cotizacion', alojador: 'drive_veta_erp',
      enlaces: ['https://drive.google.com/file/d/A/view', 'https://drive.google.com/file/d/B/view'], nombre: 'Dos enlaces',
    })
    assert.equal(driveDos.ok, false, 'un documento de Drive lleva un solo enlace')
    assert.match(driveDos.texto, /exactamente un enlace/)
    const borrarDoc = await escribir('documento_eliminar', { documentoId: docR2.salida.documentoId as string })
    assert.equal(borrarDoc.ok, true, borrarDoc.texto)
    const sinDoc = await consultar()
    assert.equal(sinDoc.documentos.some((d) => d.id === docR2.salida.documentoId), false, 'el documento borrado ya no aparece')
    assert.equal(sinDoc.documentos.some((d) => d.id === docDrive.salida.documentoId), true, 'el otro documento sigue')
    const docNoBuscado = await proponer('documento_eliminar', { documentoId: ID_INEXISTENTE })
    assert.equal(docNoBuscado.ok, false, 'un documento que no devolvió una búsqueda no se borra')
    assert.match(docNoBuscado.texto, /búsqueda reciente/)
    console.log('ok   documentos: solo enlaces ya subidos (R2 o Drive); alojador y número de enlaces validados; borrado por id de la ficha')

    // ── 14) Plantillas de espacio: guardar y materializar ───────────────────────
    const espacioPlantilla = await escribir('espacio_crear', { cotizacionId: cotizacionActiva, nombreEspacio: 'QA-IA Cocina para plantilla' })
    assert.equal(espacioPlantilla.ok, true, espacioPlantilla.texto)
    const espacioPlantillaId = espacioPlantilla.salida.espacioId as string
    await consultar()
    const itemPlantilla = await escribir('item_agregar', { espacioId: espacioPlantillaId, productoId: SEMBRADO.productoTablero, cantidad: '1' })
    assert.equal(itemPlantilla.ok, true, itemPlantilla.texto)
    await consultar()
    const nombrePlantilla = 'QA-IA Plantilla Cocina'
    const guardada = await escribir('espacio_guardar_plantilla', { espacioId: espacioPlantillaId, nombre: nombrePlantilla })
    assert.equal(guardada.ok, true, guardada.texto)
    assert.equal(guardada.salida.variantes, 1, 'una variante: el espacio no tiene otras')
    const plantillaId = guardada.salida.plantillaId as string
    const nombreRepetido = await proponer('espacio_guardar_plantilla', { espacioId: espacioPlantillaId, nombre: nombrePlantilla })
    assert.equal(nombreRepetido.ok, false, 'otra plantilla no puede llamarse igual')
    assert.match(nombreRepetido.texto, /Ya existe otra plantilla/)
    const listadoPlantillas = await llamar('catalogo', 'plantillas_listar', { texto: nombrePlantilla })
    assert.equal(listadoPlantillas.ok, true, listadoPlantillas.texto)
    const materializado = await escribir('espacio_desde_plantilla', { plantillaId, cotizacionId: cotizacionActiva })
    assert.equal(materializado.ok, true, materializado.texto)
    assert.equal(materializado.salida.espaciosCreados, 1, 'una variante materializada')
    const nuevoEspacioId = materializado.salida.espacioId as string
    const conPlantilla = await consultar()
    const espacioDesdePlantilla = conPlantilla.espacios.find((e) => e.id === nuevoEspacioId)
    assert.equal(espacioDesdePlantilla?.nombreEspacio, nombrePlantilla, 'el espacio toma el nombre de la plantilla')
    assert.equal(espacioDesdePlantilla?.activa, true, 'la variante de referencia queda activa')
    const itemsDesdePlantilla = conPlantilla.items.filter((i) => i.espacioId === nuevoEspacioId && !i.anulado)
    assert.equal(itemsDesdePlantilla.length, 1, 'copia el ítem de catálogo')
    assert.equal(itemsDesdePlantilla[0].productoId, SEMBRADO.productoTablero, 'apunta al mismo producto de catálogo')
    const plantillaNoBuscada = await proponer('espacio_desde_plantilla', { plantillaId: ID_INEXISTENTE, cotizacionId: cotizacionActiva })
    assert.equal(plantillaNoBuscada.ok, false, 'una plantilla que no devolvió una búsqueda no se materializa')
    assert.match(plantillaNoBuscada.texto, /búsqueda reciente/)
    console.log('ok   plantillas: guardar un espacio (nombre único) y materializarlo en la cotización con sus ítems de catálogo')

    // ── 15) Salida grande: 25 ítems llegan completos por MCP; el chat los recibe anotados, nunca cortados ──
    // El presupuesto del MCP (60.000 caracteres) cubre una cotización de este tamaño entera. El chat tiene 8.000
    // caracteres y 20 elementos por lista: lo que no cabe queda en `_recortes` con su total y lo que se mostró.
    await llamar('catalogo', 'productos_buscar', { texto: 'bisagra' })
    const grande = await escribir('crear', { nombreProyecto: 'Proyecto QA salida grande', direccionObra: 'Cra 9 # 8' })
    assert.equal(grande.ok, true, grande.texto)
    const grandeId = grande.salida.proyectoId as string
    await consultar(grandeId) // la lectura deja vigente el id de la cotización para las escrituras siguientes
    const espacioGrande = await escribir('espacio_crear', { cotizacionId: grandeId, nombreEspacio: 'Espacio de 25 ítems' })
    assert.equal(espacioGrande.ok, true, espacioGrande.texto)
    const espacioGrandeId = espacioGrande.salida.espacioId as string
    await consultar(grandeId) // y vigente el espacio nuevo para agregarle ítems
    const ITEMS_GRANDES = 25
    for (let i = 0; i < ITEMS_GRANDES; i++) {
      const it = await escribir('item_agregar', { espacioId: espacioGrandeId, productoId: SEMBRADO.productoBisagra, cantidad: String(i + 1) })
      assert.equal(it.ok, true, `ítem ${i + 1}: ${it.texto}`)
    }
    const lecturaGrande = await llamar('ficha', 'consultar', { cotizacionId: grandeId })
    assert.equal(lecturaGrande.ok, true, lecturaGrande.texto)
    assert.equal(lecturaGrande.texto.includes('_recortes'), false, 'por MCP, 25 ítems entran sin recorte')
    assert.ok(lecturaGrande.texto.length <= 60_000, `salida MCP de ${lecturaGrande.texto.length} caracteres: supera el presupuesto`)
    const completaGrande = lecturaGrande.json as Consulta
    assert.equal(completaGrande.items.filter((i) => !i.anulado).length, ITEMS_GRANDES, 'los 25 ítems llegan completos por MCP')
    console.log(`info salida MCP: ${ITEMS_GRANDES} ítems en ${lecturaGrande.texto.length} caracteres (presupuesto 60.000)`)

    // El chat usa el mismo núcleo de operaciones con su propio presupuesto: debe llegar JSON válido y anotado.
    const { ejecutarOperacion } = await import('../adaptadores/comun')
    const sesionAdmin: SesionEmpleado = {
      usuarioId: SEMBRADO.usuario,
      personaId: null,
      nombre: 'Prueba ficha',
      email: 'ficha-admin@prueba.test',
      rol: 'admin',
    }
    const comoChat = await ejecutarOperacion({
      nombre: 'ficha.consultar',
      argumentos: { cotizacionId: grandeId },
      sesion: sesionAdmin,
      superficie: 'chat',
      alcance: {},
      nucleo: deps.nucleo,
      conversacion: async () => {
        throw new Error('una lectura no crea propuestas')
      },
    })
    assert.equal(comoChat.esError, false, comoChat.texto)
    assert.ok(comoChat.texto.length <= 8_000, `salida del chat de ${comoChat.texto.length} caracteres: supera 8.000`)
    const anotada = JSON.parse(comoChat.texto) as { _recortes?: Record<string, { total: number; mostrados: number }>; items?: unknown[] }
    assert.equal(anotada._recortes?.items?.total, ITEMS_GRANDES, 'el chat anota el total real de ítems')
    assert.equal(anotada.items?.length, anotada._recortes?.items?.mostrados, 'y lo mostrado coincide con la lista')
    console.log(`ok   salida grande: ${ITEMS_GRANDES} ítems completos por MCP; el chat recibe ${anotada.items?.length} anotados (total ${ITEMS_GRANDES})`)

    // ── 16) Verificador: solo un comercial activo; el id viene de equipo.personas_buscar ─────────
    // La regla (lib/auth/verificadores.ts) consulta usuarios solo con DATA_IMPL=drizzle, como en producción.
    const comercialId = randomUUID()
    const operarioId = randomUUID()
    await raw`INSERT INTO personas (id, nombre) VALUES (${comercialId}, 'Comercial QA verificador'), (${operarioId}, 'Operario QA sin cuenta')`
    await raw`INSERT INTO usuarios (email, tipo, rol_empleado, nombre, persona_id) VALUES ('comercial-qa-verificador@prueba.test', 'empleado', 'comercial', 'Comercial QA verificador', ${comercialId})`
    const dataImplAnterior = process.env.DATA_IMPL
    process.env.DATA_IMPL = 'drizzle'
    try {
      const cotVerificador = await escribir('crear', { nombreProyecto: 'Proyecto QA verificador', direccionObra: 'Cll 1 # 2' })
      assert.equal(cotVerificador.ok, true, cotVerificador.texto)
      const verificadorCot = cotVerificador.salida.proyectoId as string
      await consultar(verificadorCot)
      const buscaComercial = await llamar('equipo', 'personas_buscar', { texto: 'Comercial QA verificador' })
      assert.equal(buscaComercial.ok, true, buscaComercial.texto)
      const buscaOperario = await llamar('equipo', 'personas_buscar', { texto: 'Operario QA sin cuenta' })
      assert.equal(buscaOperario.ok, true, buscaOperario.texto)

      const operarioRechazado = await proponer('verificador_fijar', { cotizacionId: verificadorCot, personaId: operarioId })
      assert.equal(operarioRechazado.ok, false, 'una persona sin cuenta de comercial no puede ser verificador')
      assert.match(operarioRechazado.texto, /verificador/)

      const fijado = await escribir('verificador_fijar', { cotizacionId: verificadorCot, personaId: comercialId })
      assert.equal(fijado.ok, true, fijado.texto)
      const filasProyecto = await raw`SELECT verificador_id FROM proyectos WHERE id = ${verificadorCot}`
      assert.equal(filasProyecto[0]?.verificador_id, comercialId, 'el verificador quedó guardado en la cotización')

      const sinBusqueda = await proponer('verificador_fijar', { cotizacionId: verificadorCot, personaId: randomUUID() })
      assert.equal(sinBusqueda.ok, false, 'un id que no vino de una búsqueda no se usa')
      assert.match(sinBusqueda.texto, /búsqueda reciente/)
    } finally {
      if (dataImplAnterior === undefined) delete process.env.DATA_IMPL
      else process.env.DATA_IMPL = dataImplAnterior
    }
    console.log('ok   verificador: solo un comercial activo (id de personas_buscar) se guarda; otro empleado y un id sin búsqueda se rechazan')

    console.log(`ficha: completo (${sesiones} tokens usados para no pasar el límite por minuto)`)
  } finally {
    const abierto = cliente as Client | null // se asigna dentro de clienteActual (clausura): el tipo se fuerza aquí
    if (abierto) await abierto.close().catch(() => {})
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
