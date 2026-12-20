// Operaciones MCP de equipo, marketing, catálogo de espacios y plantillas, por el MCP real (HTTP de verdad) contra
// una base efímera con las migraciones reales. Cada escritura: proponer → confirmar. Cada regla de negocio tiene al
// menos un rechazo comprobado. Un id que una escritura consume solo vale si una búsqueda reciente del mismo usuario lo
// devolvió (procedencia): por eso cada flujo busca antes de editar.
// Correr con: /tmp/run_totales.sh lib/ops/__pruebas__/equipo-catalogos.integracion.ts
//
// Recorrido:
//   A) Equipo: procedencia, alta con documento único, roles (asignar, repetir), actualizar (documento de otra persona
//      rechazado), baja (revoca roles en cascada), reactivar; auditoría con el actor del MCP.
//   B) Marketing: portafolio (slug único, publicar, editar sin cambiar el slug, eliminar), testimonios (publicar aprueba
//      y cura), bitácora (slug único y formato), atributos técnicos.
//   C) Catálogo: espacios arquitectónicos (lectura) y plantillas: nombre único, variantes y cabecera compartida, grupos
//      (padre ajeno, ciclo, subgrupos, subir a la raíz), ítems de catálogo (búsqueda previa, precio propio rechazado),
//      referenciales (fuente obligatoria) y borrado de la variante.
import assert from 'node:assert/strict'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import postgres from 'postgres'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { crearBaseEfimera, verificarUrlSegura } from '../../db/__pruebas__/base-efimera'
import { SEMBRADO, sembrar } from '../../db/__pruebas__/m2-datos'
import { TIPOS_ESPACIO } from '../../catalogos/tipos-espacio'
import { R2_PUBLIC_DOMAIN } from '../../r2/sanitize'

type Texto = { content: Array<{ type: string; text: string }>; isError?: boolean }
type Fila = Record<string, unknown> & { id: string }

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
  const cliente = new Client({ name: 'prueba-equipo-catalogos', version: '1.0.0' })
  const transporte = new StreamableHTTPClientTransport(url, { requestInit: { headers: { Authorization: `Bearer ${token}` } } })
  await cliente.connect(transporte)
  return cliente
}

const CODIGO_TIPO = TIPOS_ESPACIO[0].codigo
/** Un id de producto que nunca se buscó: la procedencia lo rechaza antes de llegar a la regla del producto. */
const PRODUCTO_NO_BUSCADO = '00000000-0000-4000-8000-00000000ffff'

async function main() {
  const base = await crearBaseEfimera('equipocat')
  process.env.DATABASE_URL = verificarUrlSegura(base.url)
  const raw = postgres(base.url, { prepare: false, max: 2 })
  const servidor = createServer()
  const abiertos: Client[] = []
  try {
    await sembrar(raw)
    const { manejarMcpOps } = await import('../adaptadores/mcp')
    const { depsMcpOpsProduccion } = await import('../composicion')
    const { OPERACIONES, crearRegistro } = await import('../registro')
    const { OPERACIONES_EQUIPO_CATALOGOS } = await import('../entidades/equipo-catalogos')
    const { crearTokenMcp } = await import('../../mcp/tokens')
    const { repositorioTokensMcp } = await import('../../mcp/repositorio-tokens')

    // El registro de producción recibe este grupo. Si el registro general ya lo incluye, no se duplica (crearRegistro
    // rechaza nombres repetidos): la prueba corre igual antes y después de que el registro general lo integre.
    const nombresBase = new Set(OPERACIONES.map((o) => o.nombre))
    // Un nombre repetido con otra definición no puede pasar en silencio: el filtro de abajo descartaría la nuestra.
    for (const o of OPERACIONES) {
      const nuestra = OPERACIONES_EQUIPO_CATALOGOS.find((x) => x.nombre === o.nombre)
      assert.ok(!nuestra || (nuestra as unknown) === (o as unknown), `Colisión de nombre en el registro: ${o.nombre}`)
    }
    const registro = crearRegistro([...OPERACIONES, ...OPERACIONES_EQUIPO_CATALOGOS.filter((o) => !nombresBase.has(o.nombre))])
    const depsPrueba = { ...depsMcpOpsProduccion, nucleo: { ...depsMcpOpsProduccion.nucleo, operaciones: registro } }

    servidor.on('request', (req, res) => {
      puente((r) => manejarMcpOps(r, depsPrueba), req, res).catch((e) => {
        res.statusCode = 500
        res.end(String(e))
      })
    })
    await new Promise<void>((listo) => servidor.listen(0, '127.0.0.1', listo))
    const url = new URL(`http://127.0.0.1:${(servidor.address() as AddressInfo).port}/api/mcp`)

    // Cada token MCP admite 60 peticiones por minuto (lib/mcp/limites.ts) y esta prueba hace más de cien. En vez de
    // quitar ese control, cambia de token cada LLAMADAS_POR_TOKEN llamadas: son tokens reales del mismo usuario y el
    // límite se aplica a cada uno (el handshake del cliente suma 2 peticiones por token).
    const LLAMADAS_POR_TOKEN = 40
    let usadasEnToken = 0
    let tokensCreados = 0
    const abrirCliente = async (): Promise<Client> => {
      tokensCreados += 1
      usadasEnToken = 0
      const { token } = await crearTokenMcp(SEMBRADO.usuario, `prueba equipo-catalogos ${tokensCreados}`, { repo: repositorioTokensMcp, ahora: () => new Date() })
      const nuevo = await conectar(url, token)
      abiertos.push(nuevo)
      return nuevo
    }
    let cli = await abrirCliente()

    /** Una llamada al MCP con tiempo límite: si no responde, la prueba falla con el nombre de la operación. */
    const llamar = async (dominio: string, operacion: string, argumentos: Record<string, unknown> = {}) => {
      if (usadasEnToken >= LLAMADAS_POR_TOKEN) {
        await cli.close().catch(() => {})
        cli = await abrirCliente()
      }
      usadasEnToken += 1
      const pendiente = cli.callTool({ name: 'ejecutar', arguments: { dominio, operacion, argumentos } }) as Promise<Texto>
      let temporizador: ReturnType<typeof setTimeout> | undefined
      const tope = new Promise<never>((_, rechazar) => {
        temporizador = setTimeout(() => rechazar(new Error(`sin respuesta a ${dominio}.${operacion} en 20 s`)), 20_000)
      })
      try {
        const r = await Promise.race([pendiente, tope])
        return { ok: !r.isError, texto: r.content[0].text, json: r.isError ? null : JSON.parse(r.content[0].text) }
      } finally {
        clearTimeout(temporizador)
      }
    }

    /** Propone y confirma. Devuelve lo que la operación devolvió al aplicarse. */
    const escribir = async (dominio: string, operacion: string, argumentos: Record<string, unknown>) => {
      const propuesta = await llamar(dominio, operacion, argumentos)
      assert.ok(propuesta.ok, `proponer ${dominio}.${operacion}: ${propuesta.texto}`)
      const c = await llamar('propuestas', 'confirmar', { id: propuesta.json.propuestaId })
      assert.ok(c.ok, `confirmar ${dominio}.${operacion}: ${c.texto}`)
      assert.equal(c.json.estado, 'ejecutada', `${dominio}.${operacion} queda ejecutada`)
      assert.equal(c.json.sinCambios, false, `${dominio}.${operacion} aplicó cambios`)
      return c.json.resultado
    }

    /** La propuesta se rechaza y no escribe nada: el mensaje debe contener el fragmento. */
    const rechazo = async (dominio: string, operacion: string, argumentos: Record<string, unknown>, fragmento: string) => {
      const p = await llamar(dominio, operacion, argumentos)
      assert.equal(p.ok, false, `${dominio}.${operacion} debía rechazarse`)
      assert.ok(p.texto.toLowerCase().includes(fragmento.toLowerCase()), `${dominio}.${operacion}: el mensaje debía contener "${fragmento}" y es "${p.texto}"`)
    }

    /** Búsqueda: devuelve las filas y deja sus ids en la procedencia para las escrituras siguientes. */
    const buscar = async (dominio: string, operacion: string, argumentos: Record<string, unknown>): Promise<Fila[]> => {
      const r = await llamar(dominio, operacion, argumentos)
      assert.ok(r.ok, `${dominio}.${operacion}: ${r.texto}`)
      return r.json.resultados as Fila[]
    }

    const paso = (nombre: string) => console.log(`ok   ${nombre}`)

    // ── A) Equipo ─────────────────────────────────────────────────────────────
    const roles = await llamar('equipo', 'roles_listar')
    assert.ok(roles.ok, `roles_listar: ${roles.texto}`)
    assert.ok(roles.json.roles.some((r: { codigo: string }) => r.codigo === 'comercial'), 'roles_listar devuelve los roles canónicos')
    paso('roles_listar: roles canónicos con su etiqueta')

    const { personaId: anaId } = await escribir('equipo', 'persona_crear', { nombre: 'QA-EQ Ana Prueba', documento: 'QA-EQ-1001', email: 'ana.qa@example.com' })
    paso('persona_crear: alta por propuesta y confirmación')

    await rechazo('equipo', 'persona_actualizar', { personaId: anaId, telefono: '300' }, 'no viene de una búsqueda reciente')
    paso('procedencia: una persona recién creada no se edita sin buscarla antes')

    const encontradas = await buscar('equipo', 'personas_buscar', { texto: 'QA-EQ Ana' })
    assert.ok(encontradas.some((r) => r.id === anaId), 'personas_buscar devuelve la persona')
    paso('personas_buscar: encuentra la persona y deja su id en procedencia')

    await rechazo('equipo', 'persona_crear', { nombre: 'QA-EQ Otra', documento: 'QA-EQ-1001' }, 'ya existe una persona con el documento')
    paso('persona_crear: documento repetido se rechaza en la propuesta')

    await escribir('equipo', 'rol_asignar', { personaId: anaId, rolId: 'comercial' })
    await rechazo('equipo', 'rol_asignar', { personaId: anaId, rolId: 'comercial' }, 'ya tiene el rol')
    const conRol = await llamar('equipo', 'persona_consultar', { personaId: anaId })
    assert.deepEqual(conRol.json.persona.roles, ['comercial'], 'persona_consultar muestra el rol activo')
    paso('rol_asignar: asigna; el mismo rol de nuevo se rechaza')

    await escribir('equipo', 'persona_actualizar', { personaId: anaId, telefono: '300 000 0001' })
    await rechazo('equipo', 'persona_actualizar', { personaId: anaId }, 'indica al menos un dato')
    await escribir('equipo', 'persona_crear', { nombre: 'QA-EQ Beto Prueba', documento: 'QA-EQ-1002' })
    await rechazo('equipo', 'persona_actualizar', { personaId: anaId, documento: 'QA-EQ-1002' }, 'ya existe una persona con el documento')
    paso('persona_actualizar: cambia el contacto; sin cambios y documento de otra persona se rechazan')

    await escribir('equipo', 'persona_desactivar', { personaId: anaId })
    const inactiva = await llamar('equipo', 'persona_consultar', { personaId: anaId })
    assert.equal(inactiva.json.persona.activo, false, 'la persona queda inactiva')
    assert.deepEqual(inactiva.json.persona.roles, [], 'la baja revoca sus roles en cascada')
    await rechazo('equipo', 'persona_desactivar', { personaId: anaId }, 'ya está desactivada')
    await rechazo('equipo', 'rol_asignar', { personaId: anaId, rolId: 'finanzas' }, 'está desactivada')
    await rechazo('equipo', 'rol_desasignar', { personaId: anaId, rolId: 'comercial' }, 'no tiene activo el rol')
    paso('persona_desactivar: revoca roles en cascada; no se asigna ni se revoca un rol que no está activo')

    await escribir('equipo', 'persona_reactivar', { personaId: anaId })
    await rechazo('equipo', 'persona_reactivar', { personaId: anaId }, 'ya está activa')
    paso('persona_reactivar: vuelve a estar activa; reactivarla otra vez se rechaza')

    const auditoria = await raw`SELECT count(*)::int AS n FROM audit_logs WHERE entidad_id = ${anaId} AND actor_id = ${SEMBRADO.usuario}`
    assert.equal(auditoria[0].n, 5, 'crear, asignar rol, editar, dar de baja y reactivar quedan auditados con el actor del MCP')
    paso('auditoría: 5 escrituras de la persona registradas con el actor del MCP')

    // ── B) Marketing ──────────────────────────────────────────────────────────
    const cocinaA = await escribir('marketing', 'portafolio_crear', { titulo: 'QA-EQ Cocina blanca', categoriaEspacio: 'cocina', barrio: 'Chapinero', publicado: false })
    const cocinaB = await escribir('marketing', 'portafolio_crear', { titulo: 'QA-EQ Cocina gris', categoriaEspacio: 'cocina', barrio: 'Chapinero' })
    assert.notEqual(cocinaA.slug, cocinaB.slug, 'dos entradas con la misma categoría y barrio no comparten slug')
    assert.ok(String(cocinaB.slug).endsWith('-2'), 'el segundo slug lleva el sufijo -2')
    paso('portafolio_crear: slug único con sufijo cuando la base ya está tomada')

    const listadoPortafolio = await buscar('marketing', 'portafolio_listar', { texto: 'QA-EQ Cocina' })
    assert.ok(listadoPortafolio.some((r) => r.id === cocinaA.portafolioId) && listadoPortafolio.some((r) => r.id === cocinaB.portafolioId))
    paso('portafolio_listar: encuentra las dos entradas por texto')

    await escribir('marketing', 'portafolio_publicar', { portafolioId: cocinaA.portafolioId })
    await rechazo('marketing', 'portafolio_publicar', { portafolioId: cocinaA.portafolioId }, 'ya está publicada')
    const editada = await escribir('marketing', 'portafolio_actualizar', { portafolioId: cocinaA.portafolioId, titulo: 'QA-EQ Cocina blanca renovada', precioReferencial: '12000000' })
    assert.equal(editada.slug, cocinaA.slug, 'editar el título no cambia el slug')
    await escribir('marketing', 'portafolio_despublicar', { portafolioId: cocinaA.portafolioId })
    paso('portafolio: publicar (repetir se rechaza), editar sin tocar el slug y despublicar')

    await escribir('marketing', 'portafolio_eliminar', { portafolioId: cocinaB.portafolioId })
    await rechazo('marketing', 'portafolio_actualizar', { portafolioId: cocinaB.portafolioId, titulo: 'fantasma' }, 'no existe')
    paso('portafolio_eliminar: la entrada deja de existir')

    const { testimonioId } = await escribir('marketing', 'testimonio_crear', { contenido: 'QA-EQ Excelente acabado y entrega a tiempo.', nombreAutor: 'QA-EQ Cliente', rating: 5 })
    const antesTestimonio = (await buscar('marketing', 'testimonios_listar', { texto: 'QA-EQ Excelente' })).find((r) => r.id === testimonioId)
    assert.ok(antesTestimonio, 'testimonios_listar encuentra el testimonio')
    assert.deepEqual([antesTestimonio.publicado, antesTestimonio.aprobado, antesTestimonio.curado], [false, false, false], 'nace sin publicar, sin aprobar y sin curar')
    await escribir('marketing', 'testimonio_publicar', { testimonioId })
    const despuesTestimonio = (await buscar('marketing', 'testimonios_listar', { texto: 'QA-EQ Excelente' })).find((r) => r.id === testimonioId)
    assert.ok(despuesTestimonio, 'el testimonio sigue listado tras publicarlo')
    assert.deepEqual([despuesTestimonio.publicado, despuesTestimonio.aprobado, despuesTestimonio.curado], [true, true, true], 'publicar aprueba y cura')
    await rechazo('marketing', 'testimonio_publicar', { testimonioId }, 'ya está publicado')
    await escribir('marketing', 'testimonio_despublicar', { testimonioId })
    paso('testimonio: nace sin publicar; publicar lo aprueba y cura; repetir se rechaza; despublicar')

    await escribir('marketing', 'testimonio_actualizar', { testimonioId, contenido: 'QA-EQ Excelente acabado y entrega puntual.', nombreAutor: null })
    const editado = (await buscar('marketing', 'testimonios_listar', { texto: 'entrega puntual' })).find((r) => r.id === testimonioId)
    assert.ok(editado && String(editado.etiqueta).includes('entrega puntual'), 'testimonio_actualizar: el listado muestra el texto nuevo')
    await rechazo('marketing', 'testimonio_actualizar', { testimonioId }, 'indica al menos un dato')
    paso('testimonio_actualizar: cambia el texto y quita el autor; sin cambios se rechaza')

    const articulo = await escribir('marketing', 'bitacora_crear', { slug: 'qa-eq-articulo-prueba', titulo: 'QA-EQ Artículo de prueba', contenidoLargo: 'Texto de prueba del artículo.' })
    assert.equal(articulo.slug, 'qa-eq-articulo-prueba')
    await rechazo('marketing', 'bitacora_crear', { slug: 'qa-eq-articulo-prueba', titulo: 'Otro', contenidoLargo: 'x' }, 'ya existe un artículo con el slug')
    await rechazo('marketing', 'bitacora_crear', { slug: 'Slug Con Espacios', titulo: 'Otro', contenidoLargo: 'x' }, 'minúsculas')
    const bitacora = await buscar('marketing', 'bitacora_listar', { texto: 'QA-EQ Artículo' })
    assert.ok(bitacora.some((r) => r.id === articulo.articuloId), 'bitacora_listar encuentra el artículo')
    paso('bitácora: crear; slug repetido y formato inválido se rechazan; listar')

    const atributo = await escribir('marketing', 'atributo_crear', { tipoEspacio: CODIGO_TIPO, titulo: 'QA-EQ Atributo', cuerpo: 'Cuerpo de prueba.' })
    const atributos = await buscar('marketing', 'atributos_listar', { texto: 'QA-EQ Atributo' })
    assert.ok(atributos.some((r) => r.id === atributo.atributoId), 'atributos_listar encuentra el atributo')
    await escribir('marketing', 'atributo_actualizar', { atributoId: atributo.atributoId, titulo: 'QA-EQ Atributo editado' })
    await escribir('marketing', 'atributo_eliminar', { atributoId: atributo.atributoId })
    paso('atributo técnico: crear, listar, editar y eliminar')

    // ── C) Catálogo: espacios arquitectónicos y plantillas ──────────────────
    const espacios = await llamar('catalogo', 'espacios_arquitectonicos')
    assert.ok(espacios.ok && Array.isArray(espacios.json.resultados), 'espacios_arquitectonicos responde con su lista (solo lectura)')
    paso('catalogo.espacios_arquitectonicos: lectura')

    const plantilla = await escribir('catalogo', 'plantilla_crear', { nombre: 'QA-EQ Plantilla cocina', tipoEspacio: CODIGO_TIPO })
    await rechazo('catalogo', 'plantilla_crear', { nombre: 'qa-eq plantilla cocina', tipoEspacio: CODIGO_TIPO }, 'ya existe otra plantilla')
    const otra = await escribir('catalogo', 'plantilla_crear', { nombre: 'QA-EQ Plantilla otra', tipoEspacio: CODIGO_TIPO })
    paso('plantilla_crear: nombre repetido, sin distinguir mayúsculas, se rechaza')

    const plantillasHoy = await buscar('catalogo', 'plantillas_listar', { texto: 'QA-EQ Plantilla' })
    assert.ok(plantillasHoy.some((r) => r.id === plantilla.plantillaId) && plantillasHoy.some((r) => r.id === otra.plantillaId))
    const variante = await escribir('catalogo', 'plantilla_variante_crear', { plantillaId: plantilla.plantillaId, nombreVariante: 'Premium' })
    const conVariante = await buscar('catalogo', 'plantillas_listar', { texto: 'QA-EQ Plantilla' })
    assert.ok(conVariante.some((r) => r.id === variante.plantillaId), 'plantillas_listar devuelve la variante nueva')
    await rechazo('catalogo', 'plantilla_cabecera_actualizar', { plantillaId: plantilla.plantillaId, nombre: 'qa-eq plantilla otra' }, 'ya existe otra plantilla')
    const cabecera = await escribir('catalogo', 'plantilla_cabecera_actualizar', { plantillaId: plantilla.plantillaId, nombre: 'QA-EQ Plantilla cocina 2' })
    assert.equal(cabecera.variantesActualizadas, 2, 'la cabecera se escribe en las dos variantes')
    await escribir('catalogo', 'plantilla_actualizar', { plantillaId: variante.plantillaId, nombreVariante: 'Premium editada' })
    await rechazo('catalogo', 'plantilla_actualizar', { plantillaId: plantilla.plantillaId }, 'indica al menos un dato')
    paso('plantilla_variante_crear, cabecera compartida (renombrar a un nombre ajeno se rechaza) y plantilla_actualizar')

    const cajones = await escribir('catalogo', 'plantilla_grupo_crear', { plantillaId: plantilla.plantillaId, nombre: 'Cajones' })
    const frentes = await escribir('catalogo', 'plantilla_grupo_crear', { plantillaId: plantilla.plantillaId, nombre: 'Frentes', padreId: cajones.grupoId })
    const ajeno = await escribir('catalogo', 'plantilla_grupo_crear', { plantillaId: otra.plantillaId, nombre: 'Ajeno' })
    await rechazo('catalogo', 'plantilla_grupo_crear', { plantillaId: plantilla.plantillaId, nombre: 'Mal', padreId: ajeno.grupoId }, 'no pertenece a esta plantilla')
    await rechazo('catalogo', 'plantilla_grupo_actualizar', { plantillaId: plantilla.plantillaId, grupoId: cajones.grupoId, padreId: frentes.grupoId }, 'dentro de sus propios subgrupos')
    await rechazo('catalogo', 'plantilla_grupo_eliminar', { plantillaId: plantilla.plantillaId, grupoId: cajones.grupoId }, 'tiene subgrupos')
    await escribir('catalogo', 'plantilla_grupo_actualizar', { plantillaId: plantilla.plantillaId, grupoId: frentes.grupoId, padreId: null })
    const grupos = (await llamar('catalogo', 'plantilla_contenido', { plantillaId: plantilla.plantillaId })).json.grupos as Array<{ id: string; padreId: string | null }>
    assert.equal(grupos.find((g) => g.id === frentes.grupoId)?.padreId, null, 'quitar el padre sube el grupo a la raíz')
    await escribir('catalogo', 'plantilla_grupo_eliminar', { plantillaId: plantilla.plantillaId, grupoId: frentes.grupoId })
    await escribir('catalogo', 'plantilla_grupo_eliminar', { plantillaId: plantilla.plantillaId, grupoId: cajones.grupoId })
    paso('grupos: padre de otra plantilla, ciclo y subgrupos se rechazan; quitar el padre; eliminar en orden')

    const bisagras = await buscar('catalogo', 'productos_buscar', { texto: 'Bisagra' })
    const bisagra = bisagras.find((r) => r.id === SEMBRADO.productoBisagra)
    assert.ok(bisagra, 'productos_buscar encuentra la bisagra sembrada')
    await rechazo('catalogo', 'plantilla_item_crear', { plantillaId: plantilla.plantillaId, nombrePersonalizado: 'Producto no buscado', productoId: PRODUCTO_NO_BUSCADO }, 'no viene de una búsqueda reciente')
    await rechazo('catalogo', 'plantilla_item_crear', { plantillaId: plantilla.plantillaId, nombrePersonalizado: 'Bisagra con precio propio', productoId: SEMBRADO.productoBisagra, precioUnitario: '100' }, 'solo aplica a ítems referenciales')
    await rechazo('catalogo', 'plantilla_item_crear', { plantillaId: plantilla.plantillaId, nombrePersonalizado: 'Suelto' }, 'debe ser de catálogo')
    await rechazo('catalogo', 'plantilla_item_crear', { plantillaId: plantilla.plantillaId, nombrePersonalizado: 'Referencial sin fuente', esReferencial: true, precioUnitario: '100' }, 'necesita fuente')
    const itemCatalogo = await escribir('catalogo', 'plantilla_item_crear', { plantillaId: plantilla.plantillaId, nombrePersonalizado: 'Bisagra de la plantilla', productoId: SEMBRADO.productoBisagra, cantidad: '2' })
    const itemRef = await escribir('catalogo', 'plantilla_item_crear', { plantillaId: plantilla.plantillaId, nombrePersonalizado: 'Servicio de transporte', esReferencial: true, precioUnitario: '250000', fuenteReferencial: 'servicio_tercero' })
    paso('plantilla_item_crear: de catálogo (búsqueda previa, sin precio propio) y referencial (fuente obligatoria)')

    const items = (await llamar('catalogo', 'plantilla_contenido', { plantillaId: plantilla.plantillaId })).json.items as Fila[]
    const enCatalogo = items.find((i) => i.id === itemCatalogo.itemId)
    assert.ok(enCatalogo, 'plantilla_contenido devuelve el ítem de catálogo')
    assert.equal(enCatalogo.nombre, 'Bisagra cierre suave', 'el nombre del ítem de catálogo viene del producto vivo')
    assert.equal(Number(enCatalogo.precioUnitario), Number(bisagra.precioPublico), 'el precio del ítem de catálogo viene del producto vivo')
    paso('plantilla_contenido: nombre y precio del catálogo en vivo')

    await escribir('catalogo', 'plantilla_item_actualizar', { plantillaId: plantilla.plantillaId, itemId: itemCatalogo.itemId, cantidad: '3' })
    await rechazo('catalogo', 'plantilla_item_actualizar', { plantillaId: plantilla.plantillaId, itemId: itemCatalogo.itemId, precioUnitario: '100' }, 'solo aplica a ítems referenciales')
    await rechazo('catalogo', 'plantilla_item_actualizar', { plantillaId: plantilla.plantillaId, itemId: itemCatalogo.itemId, grupoId: ajeno.grupoId }, 'no existe en esa plantilla')
    await rechazo('catalogo', 'plantilla_item_actualizar', { plantillaId: variante.plantillaId, itemId: itemCatalogo.itemId, cantidad: '4' }, 'no existe en esa plantilla')
    await escribir('catalogo', 'plantilla_item_eliminar', { plantillaId: plantilla.plantillaId, itemId: itemRef.itemId })
    const tras = (await llamar('catalogo', 'plantilla_contenido', { plantillaId: plantilla.plantillaId })).json.items as Fila[]
    assert.ok(!tras.some((i) => i.id === itemRef.itemId), 'plantilla_item_eliminar quita el ítem')
    paso('plantilla_item_actualizar: precio propio, grupo y plantilla ajenos rechazados; plantilla_item_eliminar')

    await escribir('catalogo', 'plantilla_variante_eliminar', { plantillaId: variante.plantillaId })
    await rechazo('catalogo', 'plantilla_actualizar', { plantillaId: variante.plantillaId, nombreVariante: 'Fantasma' }, 'no existe')
    paso('plantilla_variante_eliminar: la variante desaparece')

    // ── D) Renders conceptuales (galería): imagen = URL del bucket ya subida; URL de fuera rechazada ──
    const urlRender = `${R2_PUBLIC_DOMAIN}/renders-conceptuales/cocina-qa.webp`
    const cantidadInicial = ((await llamar('marketing', 'renders_listar', {})).json.resultados as Fila[]).length
    await rechazo('marketing', 'render_crear', { tipoEspacio: 'Cocina', imagenUrl: 'https://ejemplo.com/cocina.webp' }, 'bucket de R2')
    await rechazo('marketing', 'render_crear', { tipoEspacio: 'Cocina', imagenUrl: 'https://ejemplo.com/.r2.dev/x.webp' }, 'bucket de R2')
    await rechazo('marketing', 'render_crear', { tipoEspacio: 'Cocina', imagenUrl: `http://${new URL(R2_PUBLIC_DOMAIN).host}/x.webp` }, 'bucket de R2')
    const creado = (await escribir('marketing', 'render_crear', { tipoEspacio: 'Cocina', imagenUrl: urlRender, titulo: 'Cocina QA render' })) as Fila
    assert.equal(creado.visible, true, 'un render nuevo nace visible')
    assert.equal(creado.imagenUrl, urlRender, 'guarda la URL del bucket tal cual')
    const conCreado = (await llamar('marketing', 'renders_listar', {})).json.resultados as Fila[]
    assert.equal(conCreado.length, cantidadInicial + 1, 'renders_listar ve el render nuevo')
    await rechazo('marketing', 'render_actualizar', { renderId: creado.id }, 'al menos un campo')
    await rechazo('marketing', 'render_actualizar', { renderId: creado.id, imagenUrl: 'https://ejemplo.com/x.webp' }, 'bucket de R2')
    await rechazo('marketing', 'render_actualizar', { renderId: '00000000-0000-4000-8000-0000000000ff', titulo: 'Fantasma' }, 'búsqueda reciente')
    const renderEditado = (await escribir('marketing', 'render_actualizar', { renderId: creado.id, titulo: 'Cocina QA editada', visible: false })) as Fila
    assert.equal(renderEditado.titulo, 'Cocina QA editada', 'render_actualizar cambia el título')
    assert.equal(renderEditado.visible, false, 'render_actualizar cambia la visibilidad')
    assert.equal(renderEditado.imagenUrl, urlRender, 'sin pedir imagen nueva, la imagen no cambia')
    await escribir('marketing', 'render_eliminar', { renderId: creado.id })
    const trasBorrar = (await llamar('marketing', 'renders_listar', {})).json.resultados as Fila[]
    assert.ok(!trasBorrar.some((r) => r.id === creado.id), 'render_eliminar lo quita de la galería')
    paso('renders: alta solo con URL del bucket (URL de fuera, dominio falso y http rechazados), edición de campos, id sin búsqueda rechazado, baja')

    console.log('✅ equipo-catalogos: todo en verde')
  } finally {
    for (const c of abiertos) await c.close().catch(() => {})
    servidor.closeAllConnections()
    await new Promise<void>((listo) => servidor.close(() => listo()))
    await raw.end({ timeout: 5 })
    await base.destruir()
  }
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
