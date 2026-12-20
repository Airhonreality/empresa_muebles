// Área operación (garantía, pedidos web, compras, taller y tienda) por el núcleo real: ejecutar → proponer →
// confirmar, con base efímera y las migraciones reales. Recorre cada escritura por su camino feliz y al menos un
// rechazo, y comprueba el efecto en la base. El registro compartido (lib/ops/registro.ts) aún no incluye estas
// operaciones: la prueba las pasa como catálogo, igual que las pruebas del núcleo, y el MCP HTTP se prueba
// cuando el orquestador las registre.
// Correr: /tmp/run_totales.sh lib/ops/__pruebas__/operacion-ia.integracion.ts (base efímera propia).
import assert from 'node:assert/strict'
import postgres from 'postgres'
import { eq } from 'drizzle-orm'
import { crearBaseEfimera, verificarUrlSegura } from '../../db/__pruebas__/base-efimera'
import { SEMBRADO, sembrar } from '../../db/__pruebas__/m2-datos'
import * as s from '../../db/schema'
import { ConflictoEstado, EntradaInvalida, NoAutorizado, ProcedenciaInvalida } from '../errores'
import type { OperacionDefinida } from '../definir'
import type { SesionEmpleado } from '../../auth/session'

// Tipo de sesión real del ERP: así la prueba falla en tsc si la forma de la sesión cambia.
type Sesion = SesionEmpleado

const PROVEEDOR = '99999999-0000-4000-8000-000000000001'
const PROYECTO_B = '99999999-0000-4000-8000-000000000002'
const ID_NO_BUSCADO = '11111111-1111-4111-8111-111111111111'

const ok = (mensaje: string) => console.log(`ok   ${mensaje}`)

async function main() {
  const base = await crearBaseEfimera('opia')
  process.env.DATABASE_URL = verificarUrlSegura(base.url)
  const raw = postgres(base.url, { prepare: false, max: 2 })
  try {
    await sembrar(raw)

    // Importaciones que leen la base: después de fijar DATABASE_URL.
    const { db } = await import('../../db/client')
    const { ejecutar } = await import('../ejecutar')
    const { OPERACIONES } = await import('../registro')
    const { depsOpsProduccion } = await import('../composicion')
    const { repositorioProcedenciaDrizzle } = await import('../repositorio')
    const { registrarProduccion } = await import('../procedencia')
    const { OPERACIONES_OPERACION_IA, DOMINIO_OPERACION_IA } = await import('../entidades/operacion-ia')

    const operaciones: readonly OperacionDefinida[] = [...OPERACIONES, ...OPERACIONES_OPERACION_IA]
    const deps = { ...depsOpsProduccion, operaciones }
    const admin: Sesion = { usuarioId: SEMBRADO.usuario, personaId: null, nombre: 'Prueba M2', email: 'm2-admin@prueba.test', rol: 'admin' }
    const compras: Sesion = { ...admin, rol: 'compras' }
    const [conv] = await db.insert(s.conversacionesAsistente).values({ usuarioId: SEMBRADO.usuario }).returning({ id: s.conversacionesAsistente.id })
    const registro = { repo: repositorioProcedenciaDrizzle, ex: db, ahora: () => new Date() }
    // Un id llega al modelo por una búsqueda; aquí se registra la misma procedencia que deja esa búsqueda.
    const producir = (tipo: string, valor: string) => registrarProduccion(SEMBRADO.usuario, tipo, valor, registro)

    // ResultadoEjecutar es una unión: se estrecha con una comprobación real (assert no estrecha el tipo).
    async function leer<T>(nombre: string, argumentos: object, sesion: Sesion = admin): Promise<T> {
      const r = await ejecutar(nombre, argumentos, { sesion, superficie: 'mcp' }, deps)
      if (r.tipo !== 'lectura') throw new Error(`${nombre} debía ser lectura y es ${r.tipo}`)
      return r.salida as T
    }
    async function proponer(nombre: string, argumentos: object, sesion: Sesion = admin): Promise<string> {
      const r = await ejecutar(nombre, argumentos, { sesion, superficie: 'mcp', conversacionId: conv.id }, deps)
      if (r.tipo !== 'escritura') throw new Error(`${nombre} debía proponer y es ${r.tipo}`)
      return r.propuestaId
    }
    async function confirmar<T>(propuestaId: string): Promise<T> {
      const r = await ejecutar('propuestas.confirmar', { id: propuestaId }, { sesion: admin, superficie: 'mcp' }, deps)
      if (r.tipo !== 'accion') throw new Error(`propuestas.confirmar debía ser accion y es ${r.tipo}`)
      const salida = r.salida as { estado: string; resultado: T | null; sinCambios: boolean }
      assert.equal(salida.estado, 'ejecutada', 'la propuesta quedó ejecutada')
      assert.equal(salida.sinCambios, false, 'se aplicó, no era una repetición')
      return salida.resultado as T
    }
    async function escribir<T>(nombre: string, argumentos: object, sesion: Sesion = admin): Promise<T> {
      return confirmar<T>(await proponer(nombre, argumentos, sesion))
    }

    // ── 1. Definiciones ────────────────────────────────────────────────────
    assert.equal(OPERACIONES_OPERACION_IA.length, 23, 'el área declara 23 operaciones')
    const nombres = OPERACIONES_OPERACION_IA.map((o) => o.nombre)
    assert.equal(new Set(nombres).size, nombres.length, 'nombres únicos')
    // Cada operación del área aparece exactamente una vez en el registro (ni ausente, ni duplicada).
    assert.deepEqual(
      nombres.filter((n) => OPERACIONES.filter((o) => o.nombre === n).length !== 1),
      [],
      'cada operación del área está registrada exactamente una vez',
    )
    for (const o of OPERACIONES_OPERACION_IA) assert.ok(o.dominio in DOMINIO_OPERACION_IA, `dominio declarado: ${o.nombre}`)
    ok('23 operaciones: nombres únicos, sin colisiones y con dominio declarado')

    // ── 2. Permisos ────────────────────────────────────────────────────────
    await assert.rejects(() => leer('garantia.casos_listar', {}, compras), NoAutorizado)
    const ordenesVacias = await leer<{ ordenes: unknown[] }>('compras.oc_listar', {}, compras)
    assert.deepEqual(ordenesVacias.ordenes, [], 'compras lee sus órdenes')
    ok('permiso: el rol compras no lee garantía, sí lee compras')

    // ── 3. Garantía ────────────────────────────────────────────────────────
    // El núcleo verifica la procedencia del id antes que las reglas de la propuesta: el proyecto debe venir de una búsqueda.
    await producir('proyectos', SEMBRADO.proyecto)
    // El proyecto sembrado está cotizado: no se reporta garantía todavía.
    await assert.rejects(() => proponer('garantia.caso_reportar', { proyectoId: SEMBRADO.proyecto, descripcion: 'Puerta descuadrada' }), ConflictoEstado)
    await db.update(s.proyectos).set({ estado: 'entregado' }).where(eq(s.proyectos.id, SEMBRADO.proyecto))
    await assert.rejects(() => proponer('garantia.caso_reportar', { proyectoId: SEMBRADO.proyecto, descripcion: '   ' }), EntradaInvalida)
    const casoA = await escribir<{ casoId: string }>('garantia.caso_reportar', { proyectoId: SEMBRADO.proyecto, descripcion: 'Puerta descuadrada' })
    const casoB = await escribir<{ casoId: string }>('garantia.caso_reportar', { proyectoId: SEMBRADO.proyecto, descripcion: 'Cajón trabado' })
    const casoC = await escribir<{ casoId: string }>('garantia.caso_reportar', { proyectoId: SEMBRADO.proyecto, descripcion: 'Tablero con astilla' })
    const casoD = await escribir<{ casoId: string }>('garantia.caso_reportar', { proyectoId: SEMBRADO.proyecto, descripcion: 'Bisagra floja' })
    const casoE = await escribir<{ casoId: string }>('garantia.caso_reportar', { proyectoId: SEMBRADO.proyecto, descripcion: 'Herraje suelto' })
    const filaA = (await db.select().from(s.casosGarantia).where(eq(s.casosGarantia.id, casoA.casoId)))[0]
    assert.equal(filaA.estado, 'reportado')
    assert.equal(filaA.dentroGarantiaContractual, true, 'entregado hace poco: dentro de la garantía')
    ok('reportar garantía: rechaza proyecto no entregado y descripción vacía; el caso queda reportado y dentro de garantía')

    const lista = await leer<{ casos: Array<{ id: string }> }>('garantia.casos_listar', { proyectoId: SEMBRADO.proyecto, limite: 20 })
    assert.equal(lista.casos.length, 5, 'los cinco casos aparecen en la lista')
    const consulta = await leer<{ encontrado: boolean; caso: { estado: string } | null }>('garantia.caso_consultar', { casoId: casoA.casoId })
    assert.equal(consulta.encontrado, true)
    assert.equal(consulta.caso?.estado, 'reportado')
    ok('garantía: listar y consultar (la búsqueda deja el id disponible)')

    await assert.rejects(() => proponer('garantia.caso_diagnosticar', { casoId: ID_NO_BUSCADO, diagnostico: 'x' }), ProcedenciaInvalida)
    ok('procedencia: un caso que no vino de una búsqueda no se usa')

    await assert.rejects(() => proponer('garantia.caso_diagnosticar', { casoId: casoA.casoId, diagnostico: '' }), EntradaInvalida)
    await escribir('garantia.caso_diagnosticar', { casoId: casoA.casoId, diagnostico: 'Bisagra dañada' })
    await escribir('garantia.caso_diagnosticar', { casoId: casoC.casoId, diagnostico: 'Astilla profunda' })
    await escribir('garantia.caso_diagnosticar', { casoId: casoD.casoId, diagnostico: 'Bisagra suelta' })
    ok('diagnosticar: diagnóstico obligatorio; el caso pasa a diagnosticado')

    await assert.rejects(() => proponer('garantia.cita_agendar', { casoId: casoA.casoId, fecha: '10/02/2027' }), EntradaInvalida)
    const cita = await escribir<{ citaId: string }>('garantia.cita_agendar', { casoId: casoA.casoId, fecha: '2027-02-10' })
    const citas = await db.select().from(s.citasGarantia).where(eq(s.citasGarantia.casoId, casoA.casoId))
    assert.equal(citas.length, 1)
    assert.equal(citas[0].id, cita.citaId)
    assert.equal(citas[0].proyectoId, SEMBRADO.proyecto, 'el proyecto de la cita sale del caso')
    ok('cita de garantía: fecha AAAA-MM-DD obligatoria; el proyecto se toma del caso')

    const ot = await escribir<{ ordenTrabajoId: string }>('garantia.orden_reparacion_crear', { casoId: casoB.casoId })
    const otFila = (await db.select().from(s.ordenesTrabajo).where(eq(s.ordenesTrabajo.id, ot.ordenTrabajoId)))[0]
    assert.equal(otFila.tipo, 'garantia')
    assert.equal((await db.select().from(s.casosGarantia).where(eq(s.casosGarantia.id, casoB.casoId)))[0].estado, 'en_reparacion')
    await assert.rejects(() => proponer('garantia.orden_reparacion_crear', { casoId: casoB.casoId }), ConflictoEstado)
    ok('orden de reparación: abre la orden de garantía, pasa a en_reparacion y no abre otra')

    const reproceso = await escribir<{ reprocesoId: string }>('garantia.reproceso_disparar', { casoId: casoC.casoId })
    const reprocesoFila = (await db.select().from(s.reprocesos).where(eq(s.reprocesos.id, reproceso.reprocesoId)))[0]
    assert.equal(reprocesoFila.origen, 'garantia')
    await assert.rejects(() => proponer('garantia.reproceso_disparar', { casoId: casoC.casoId }), ConflictoEstado)
    ok('reproceso: dentro de garantía, queda abierto y no se dispara otro mientras el caso está en reparación')

    await db.update(s.casosGarantia).set({ dentroGarantiaContractual: false }).where(eq(s.casosGarantia.id, casoD.casoId))
    await assert.rejects(() => proponer('garantia.reproceso_disparar', { casoId: casoD.casoId }), ConflictoEstado)
    ok('reproceso: fuera de la garantía contractual se rechaza')

    await assert.rejects(() => proponer('garantia.caso_resolver', { casoId: casoE.casoId, solucionAplicada: 'Ajuste' }), ConflictoEstado)
    await assert.rejects(() => proponer('garantia.caso_cerrar', { casoId: casoE.casoId }), ConflictoEstado)
    await assert.rejects(() => proponer('garantia.caso_resolver', { casoId: casoA.casoId, solucionAplicada: '  ' }), EntradaInvalida)
    await escribir('garantia.caso_resolver', { casoId: casoA.casoId, solucionAplicada: 'Cambio de bisagra' })
    await escribir('garantia.caso_cerrar', { casoId: casoA.casoId })
    assert.equal((await db.select().from(s.casosGarantia).where(eq(s.casosGarantia.id, casoA.casoId)))[0].estado, 'cerrado')
    await assert.rejects(() => proponer('garantia.caso_diagnosticar', { casoId: casoA.casoId, diagnostico: 'otra vez' }), ConflictoEstado)
    ok('resolver y cerrar siguen el orden; un caso cerrado no admite cambios')

    // ── 4. Pedidos web ─────────────────────────────────────────────────────
    await producir('clientes', SEMBRADO.clienteGarcia)
    await assert.rejects(() => proponer('pedidos.crear', { clienteId: SEMBRADO.clienteGarcia, totalPedido: '0' }), EntradaInvalida)
    const pedido = await escribir<{ pedidoWebId: string }>('pedidos.crear', { clienteId: SEMBRADO.clienteGarcia, totalPedido: '150000.50' })
    assert.equal((await db.select().from(s.pedidosWeb).where(eq(s.pedidosWeb.id, pedido.pedidoWebId)))[0].estado, 'nuevo')
    ok('pedido web: el total debe ser mayor que cero y queda en nuevo')

    const pedidos = await leer<{ pedidos: Array<{ id: string }> }>('pedidos.listar', { clienteId: SEMBRADO.clienteGarcia, limite: 10 })
    assert.ok(pedidos.pedidos.some((p) => p.id === pedido.pedidoWebId), 'el pedido aparece en la lista')
    await escribir('pedidos.cambiar_estado', { pedidoWebId: pedido.pedidoWebId, estado: 'pendiente' })
    await assert.rejects(() => proponer('pedidos.cambiar_estado', { pedidoWebId: pedido.pedidoWebId, estado: 'enganchado' }), EntradaInvalida)
    ok('pedidos: listar y cambiar a pendiente; "enganchado" solo lo pone enganchar')

    await producir('proyectos', SEMBRADO.proyecto)
    const enganche = await escribir<{ pedidoWebId: string; ordenTrabajoId: string | null }>('pedidos.enganchar', {
      pedidoWebId: pedido.pedidoWebId,
      proyectoId: SEMBRADO.proyecto,
    })
    assert.ok(enganche.ordenTrabajoId, 'se crea la orden de trabajo')
    const otProduccion = (await db.select().from(s.ordenesTrabajo).where(eq(s.ordenesTrabajo.id, enganche.ordenTrabajoId!)))[0]
    assert.equal(otProduccion.tipo, 'produccion')
    assert.equal(otProduccion.pedidoWebId, pedido.pedidoWebId)
    const pedidoEnganchado = (await db.select().from(s.pedidosWeb).where(eq(s.pedidosWeb.id, pedido.pedidoWebId)))[0]
    assert.equal(pedidoEnganchado.estado, 'enganchado')
    assert.equal(pedidoEnganchado.proyectoId, SEMBRADO.proyecto)
    ok('enganchar: pedido enganchado al proyecto y orden de trabajo de producción')

    const repetido = await escribir<{ ordenTrabajoId: string | null }>('pedidos.enganchar', { pedidoWebId: pedido.pedidoWebId, proyectoId: SEMBRADO.proyecto })
    assert.equal(repetido.ordenTrabajoId, null, 'repetir el mismo enganche no crea otra orden')
    const ordenesDelPedido = await db.select().from(s.ordenesTrabajo).where(eq(s.ordenesTrabajo.pedidoWebId, pedido.pedidoWebId))
    assert.equal(ordenesDelPedido.length, 1)
    ok('enganchar de nuevo al mismo proyecto no duplica la orden')

    await db.insert(s.proyectos).values({ id: PROYECTO_B, clienteId: SEMBRADO.clienteGarcia, nombreProyecto: 'Closet Prueba', codigo: 'COT-2026-12-19-77', estado: 'cotizado' })
    await producir('proyectos', PROYECTO_B)
    await assert.rejects(() => proponer('pedidos.enganchar', { pedidoWebId: pedido.pedidoWebId, proyectoId: PROYECTO_B }), ConflictoEstado)
    await assert.rejects(() => proponer('pedidos.cambiar_estado', { pedidoWebId: pedido.pedidoWebId, estado: 'pendiente' }), ConflictoEstado)
    ok('pedido enganchado: a otro proyecto se rechaza y no cambia de estado')

    // ── 5. Compras ─────────────────────────────────────────────────────────
    await db.insert(s.proveedores).values({ id: PROVEEDOR, nombre: 'Maderas Prueba' })
    await producir('proveedores', PROVEEDOR)
    await assert.rejects(() => proponer('compras.oc_crear', { proveedorId: PROVEEDOR, montoTotal: '1000000', anticipoMonto: '1500000', mecanicaPago: 'unico' }), EntradaInvalida)
    await assert.rejects(() => proponer('compras.oc_crear', { proveedorId: PROVEEDOR, montoTotal: '0', mecanicaPago: 'unico' }), EntradaInvalida)
    await assert.rejects(() => proponer('compras.oc_crear', { proveedorId: PROVEEDOR, montoTotal: '1000000', mecanicaPago: 'otra' }), EntradaInvalida)
    ok('orden de compra: anticipo mayor que el total, monto cero y mecánica desconocida se rechazan')

    await producir('proyectos', SEMBRADO.proyecto)
    const oc = await escribir<{ ordenCompraId: string; codigoOrden: string }>('compras.oc_crear', {
      proveedorId: PROVEEDOR,
      montoTotal: '2000000',
      anticipoMonto: '500000',
      mecanicaPago: 'anticipo_saldo',
      fechaRecepcionEsperada: '2027-01-15',
      tiempoEntregaDias: 30,
      proyectoId: SEMBRADO.proyecto,
    })
    const ocFila = (await db.select().from(s.ordenesCompra).where(eq(s.ordenesCompra.id, oc.ordenCompraId)))[0]
    assert.equal(ocFila.estado, 'solicitada')
    assert.ok(ocFila.codigoOrden.startsWith('OC-'))
    const obligacion = await db.select().from(s.obligacionesPendientes).where(eq(s.obligacionesPendientes.ordenCompraId, oc.ordenCompraId))
    assert.equal(obligacion.length, 1, 'se crea la obligación de pago al proveedor')
    assert.equal(Number(obligacion[0].montoTotal), 2000000)
    assert.equal(obligacion[0].estado, 'pendiente')
    ok('orden de compra: solicitada, con su obligación de pago por el mismo monto')

    const ocSinProyecto = await escribir<{ ordenCompraId: string }>('compras.oc_crear', { proveedorId: PROVEEDOR, montoTotal: '300000', mecanicaPago: 'unico' })
    assert.ok(ocSinProyecto.ordenCompraId)
    ok('orden de compra sin proyecto: el campo opcional ausente no pide procedencia')

    const listaOc = await leer<{ ordenes: Array<{ id: string }> }>('compras.oc_listar', { proveedorId: PROVEEDOR, limite: 10 })
    assert.equal(listaOc.ordenes.length, 2)
    const detalle = await leer<{ encontrado: boolean; obligacion: { montoTotal: string } | null; gates: unknown[] }>('compras.oc_consultar', {
      ordenCompraId: oc.ordenCompraId,
    })
    assert.equal(detalle.encontrado, true)
    assert.equal(Number(detalle.obligacion?.montoTotal), 2000000)
    assert.deepEqual(detalle.gates, [])
    ok('listar y consultar órdenes de compra, con su obligación')

    await assert.rejects(() => proponer('compras.oc_cambiar_estado', { ordenCompraId: oc.ordenCompraId, estado: 'pagada' }), EntradaInvalida)
    await escribir('compras.oc_cambiar_estado', { ordenCompraId: oc.ordenCompraId, estado: 'aprobada' })
    assert.equal((await db.select().from(s.ordenesCompra).where(eq(s.ordenesCompra.id, oc.ordenCompraId)))[0].estado, 'aprobada')
    ok('cambiar estado: "pagada" no se acepta por esta vía; "aprobada" sí')

    // Lo que deja el pago de caja (finanzas): la orden queda pagada y ya no cambia de estado.
    await db.update(s.ordenesCompra).set({ estado: 'pagada' }).where(eq(s.ordenesCompra.id, oc.ordenCompraId))
    await assert.rejects(() => proponer('compras.oc_cambiar_estado', { ordenCompraId: oc.ordenCompraId, estado: 'cancelada' }), ConflictoEstado)
    ok('una orden pagada no cambia de estado')

    await db.insert(s.registrosGateCaja).values({
      ordenCompraId: ocSinProyecto.ordenCompraId,
      fecha: '2026-12-19',
      montoSolicitado: '300000',
      saldoDisponible: '1000',
      bloqueado: true,
    })
    const gates = await leer<{ gates: Array<{ bloqueado: boolean }> }>('compras.gates_caja_listar', { ordenCompraId: ocSinProyecto.ordenCompraId })
    assert.equal(gates.gates.length, 1)
    assert.equal(gates.gates[0].bloqueado, true)
    ok('gates de caja: el bloqueo por saldo insuficiente aparece en lectura')

    // ── 6. Taller ──────────────────────────────────────────────────────────
    const otsProyecto = await leer<{ ordenes: Array<{ tipo: string }> }>('taller.ordenes_listar', { proyectoId: SEMBRADO.proyecto, limite: 20 })
    assert.ok(otsProyecto.ordenes.some((o) => o.tipo === 'produccion'), 'hay orden de producción')
    assert.ok(otsProyecto.ordenes.some((o) => o.tipo === 'garantia'), 'hay orden de garantía')
    const soloGarantia = await leer<{ ordenes: Array<{ tipo: string }> }>('taller.ordenes_listar', { tipo: 'garantia', limite: 20 })
    assert.ok(soloGarantia.ordenes.length >= 1 && soloGarantia.ordenes.every((o) => o.tipo === 'garantia'))
    ok('taller: órdenes de producción y de garantía, con filtro por tipo')

    // ── 7. Tienda ──────────────────────────────────────────────────────────
    await assert.rejects(() => proponer('tienda.acabado_crear', { nombre: '   ' }), EntradaInvalida)
    await assert.rejects(() => proponer('tienda.acabado_crear', { nombre: 'Roble', colorHex: 'rojo' }), EntradaInvalida)
    const acabado = await escribir<{ acabadoId: string }>('tienda.acabado_crear', {
      nombre: 'Roble natural',
      familia: 'madera',
      colorHex: '#A0522D',
      precioDiferencial: '15000',
    })
    const acabados = await leer<{ acabados: Array<{ id: string }> }>('tienda.acabados_listar', { familia: 'madera', limite: 10 })
    assert.ok(acabados.acabados.some((a) => a.id === acabado.acabadoId))
    ok('tienda: crear acabado con color validado y listarlo por familia')

    await assert.rejects(() => proponer('tienda.acabado_actualizar', { acabadoId: acabado.acabadoId, cambios: {} }), EntradaInvalida)
    await escribir('tienda.acabado_actualizar', { acabadoId: acabado.acabadoId, cambios: { marca: 'Veta' } })
    const acabadoFila = (await db.select().from(s.catalogoAcabados).where(eq(s.catalogoAcabados.id, acabado.acabadoId)))[0]
    assert.equal(acabadoFila.marca, 'Veta')
    assert.equal(acabadoFila.nombre, 'Roble natural', 'los campos no indicados no cambian')
    ok('tienda: actualizar sin cambios se rechaza; con cambios, solo cambia lo indicado')

    await db.insert(s.catalogoProductoAcabados).values({ productoCatalogoId: SEMBRADO.productoTablero, acabadoId: acabado.acabadoId, esDefault: false })
    await assert.rejects(() => proponer('tienda.acabado_eliminar', { acabadoId: acabado.acabadoId }), ConflictoEstado)
    await db.delete(s.catalogoProductoAcabados).where(eq(s.catalogoProductoAcabados.acabadoId, acabado.acabadoId))
    const eliminado = await escribir<{ eliminado: boolean }>('tienda.acabado_eliminar', { acabadoId: acabado.acabadoId })
    assert.equal(eliminado.eliminado, true)
    assert.equal((await db.select().from(s.catalogoAcabados).where(eq(s.catalogoAcabados.id, acabado.acabadoId))).length, 0)
    ok('tienda: un acabado en uso no se elimina; uno libre, sí')

    console.log('operacion-ia: completo')
  } finally {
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
