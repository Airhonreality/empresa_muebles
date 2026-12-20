// Finanzas por el MCP (orden del Supervisor, 2026-12-19). Cada operación nueva corre por HTTP real con el cliente
// oficial del SDK, sobre una base efímera con las migraciones reales. Recorrido:
//   A) lecturas iniciales: resumen (caja = saldo − pendiente), cuentas, obligaciones, bancos, cuentas de cobro, OC.
//   B) bancos y cuentas: alta; duplicado rechazado.
//   C) movimientos: registrar (existente), editar (ajusta saldo), anular (revierte); reglas de salida y de anulado.
//   D) obligaciones: pago parcial y total; sobrepago rechazado; cobro al cliente (contrato_hito) con entrada de dinero.
//   E) órdenes de compra desde caja: pagada; rechazada al proponer si la caja no alcanza; bloqueada al confirmar si
//      la caja cae entre proponer y confirmar (registro de caja, sin movimiento, la OC sigue en_pago).
//   F) cuentas de cobro de proveedor: crear (genera obligación), vincular a OC del mismo proveedor, adjuntar,
//      marcar pagada (exige obligación pagada), anular (libera caja; no si tiene pagos).
// Ejecutar: PRUEBA_INT_DATABASE_URL=postgres://... npx tsx lib/ops/__pruebas__/finanzas-ia.integracion.ts
import assert from 'node:assert/strict'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { randomUUID } from 'node:crypto'
import type { AddressInfo } from 'node:net'
import postgres from 'postgres'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { crearBaseEfimera, verificarUrlSegura } from '../../db/__pruebas__/base-efimera'
import { SEMBRADO, sembrar } from '../../db/__pruebas__/m2-datos'
import { fijarTopes, TOPES_PRUEBA } from '../../db/__pruebas__/topes-prueba'

type Texto = { content: Array<{ type: string; text: string }>; isError?: boolean }
type Respuesta = { ok: boolean; texto: string; json: Record<string, unknown> | null }
interface ResumenFinanzas {
  saldoCuentas: number
  obligacionesPendientes: { cantidad: number; montoPendiente: number }
  cajaDisponible: number
  resumenMes: { mes: string; entradas: number; salidas: number; resultado: number }
  bloqueosCaja: Array<{ ordenCompraId: string }>
}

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
  const cliente = new Client({ name: 'prueba-finanzas-ia', version: '1.0.0' })
  const transporte = new StreamableHTTPClientTransport(url, { requestInit: { headers: { Authorization: `Bearer ${token}` } } })
  await cliente.connect(transporte)
  return cliente
}

async function main() {
  const base = await crearBaseEfimera('finanzasia')
  process.env.DATABASE_URL = verificarUrlSegura(base.url)
  const raw = postgres(base.url, { prepare: false, max: 2 })
  const servidor = createServer()
  try {
    await sembrar(raw)
    await fijarTopes(raw, TOPES_PRUEBA)

    const { manejarMcpOps } = await import('../adaptadores/mcp')
    const { depsMcpOpsProduccion } = await import('../composicion')
    const { finanzasCuentas, finanzasMovimientoRegistrar } = await import('../entidades/finanzas')
    const { OPERACIONES_FINANZAS_IA } = await import('../entidades/finanzas-ia')
    const { propuestasConfirmar, propuestasCancelar } = await import('../entidades/propuestas')
    const { proveedoresBuscar } = await import('../entidades/proveedores')
    const { crearTokenMcp } = await import('../../mcp/tokens')
    const { repositorioTokensMcp } = await import('../../mcp/repositorio-tokens')

    // Operaciones de esta prueba: las de finanzas nuevas, las que las usan (cuentas, movimiento existente y búsqueda
    // de proveedores) y el ciclo de confirmación. El registro global lo integra el orquestador, no esta prueba.
    assert.ok(proveedoresBuscar, 'proveedores.buscar existe')
    const operaciones = [
      finanzasCuentas,
      finanzasMovimientoRegistrar,
      proveedoresBuscar,
      propuestasConfirmar,
      propuestasCancelar,
      ...OPERACIONES_FINANZAS_IA,
    ]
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
    const { token } = await crearTokenMcp(SEMBRADO.usuario, 'prueba finanzas-ia', depsTokens)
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

    /** Búsqueda o lectura que debe funcionar; devuelve su resultado. Sus ids alimentan la procedencia. */
    const buscar = async (dominio: string, operacion: string, argumentos: Record<string, unknown> = {}): Promise<Record<string, unknown>> => {
      const r = await llamar(dominio, operacion, argumentos)
      assert.ok(r.ok, `${dominio}.${operacion} debía responder: ${r.texto}`)
      return r.json as Record<string, unknown>
    }

    /** Escritura completa por el MCP: propone, confirma y devuelve lo que devolvió aplicar. */
    const escribir = async (dominio: string, operacion: string, argumentos: Record<string, unknown>): Promise<Record<string, unknown>> => {
      const p = await llamar(dominio, operacion, argumentos)
      assert.ok(p.ok, `${dominio}.${operacion} no propuso: ${p.texto}`)
      const c = await llamar('propuestas', 'confirmar', { id: (p.json as { propuestaId: string }).propuestaId })
      assert.ok(c.ok, `${dominio}.${operacion} no confirmó: ${c.texto}`)
      return (c.json as { resultado: Record<string, unknown> }).resultado
    }

    /** La propuesta debe rechazarse y el mensaje debe contener el fragmento. */
    const rechaza = async (dominio: string, operacion: string, argumentos: Record<string, unknown>, fragmento: string) => {
      const p = await llamar(dominio, operacion, argumentos)
      assert.equal(p.ok, false, `${dominio}.${operacion} debía rechazarse y se propuso`)
      assert.ok(p.texto.includes(fragmento), `${dominio}.${operacion}: "${p.texto}" no contiene "${fragmento}"`)
    }

    const resumen = async (): Promise<ResumenFinanzas> => {
      const r = await llamar('finanzas', 'resumen')
      assert.ok(r.ok, r.texto)
      return r.json as unknown as ResumenFinanzas
    }
    const saldoDe = async (cuentaId: string): Promise<number> =>
      Number((await raw`SELECT saldo_actual FROM cuentas_financieras WHERE id = ${cuentaId}`)[0].saldo_actual)
    const caja = SEMBRADO.cuentaCaja
    const banco = SEMBRADO.cuentaBanco
    // Suma directa en la base, para contrastar el resumen del mes con lo que realmente hay.
    const sumaDelMes = async (mes: string, tipo: 'credito' | 'debito'): Promise<number> =>
      Number((await raw`SELECT coalesce(sum(monto), 0) AS total FROM movimientos_financieros
        WHERE estado <> 'anulado' AND tipo = ${tipo} AND fecha LIKE ${mes + '%'}`)[0].total)

    // ── Datos de la prueba sembrados directo en la base (proveedores, obligaciones, órdenes de compra) ──
    const prov1 = (await raw`INSERT INTO proveedores (nombre) VALUES ('QA-FIN Proveedor Uno') RETURNING id`)[0].id as string
    const prov2 = (await raw`INSERT INTO proveedores (nombre) VALUES ('QA-FIN Proveedor Dos') RETURNING id`)[0].id as string
    const obA = (await raw`INSERT INTO obligaciones_pendientes (descripcion, origen, monto_total, fecha_vencimiento, proveedor_id)
      VALUES ('QA-FIN Factura proveedor', 'proveedor', 300000, '2026-12-31', ${prov1}) RETURNING id`)[0].id as string
    const obB = (await raw`INSERT INTO obligaciones_pendientes (descripcion, origen, monto_total, fecha_vencimiento)
      VALUES ('QA-FIN Abono hito cliente', 'contrato_hito', 500000, '2026-12-31') RETURNING id`)[0].id as string
    const oc1 = (await raw`INSERT INTO ordenes_compra (codigo_orden, proveedor_id, monto_total, estado, mecanica_pago)
      VALUES ('OC-QA-FIN-1', ${prov1}, 200000, 'en_pago', 'unico') RETURNING id`)[0].id as string
    const obOc1 = (await raw`INSERT INTO obligaciones_pendientes (descripcion, origen, monto_total, fecha_vencimiento, proveedor_id, orden_compra_id)
      VALUES ('QA-FIN OC-1', 'proveedor', 200000, '2026-12-31', ${prov1}, ${oc1}) RETURNING id`)[0].id as string

    // ── A) Lecturas iniciales ───────────────────────────────────────────────
    // Saldos sembrados: caja 1.000.000 y banco 5.000.000. Pendientes: 300.000 + 500.000 + 200.000 = 1.000.000.
    const r0 = await resumen()
    assert.equal(r0.saldoCuentas, 6_000_000, 'saldo de todas las cuentas')
    assert.equal(r0.obligacionesPendientes.cantidad, 3, 'obligaciones con saldo pendiente')
    assert.equal(r0.obligacionesPendientes.montoPendiente, 1_000_000, 'monto pendiente total')
    assert.equal(r0.cajaDisponible, 5_000_000, 'caja disponible = saldo − pendiente')
    assert.deepEqual(r0.bloqueosCaja, [], 'sin bloqueos al inicio')
    console.log('ok   resumen: saldo 6.000.000, pendiente 1.000.000, caja 5.000.000')

    const cuentas0 = (await buscar('finanzas', 'cuentas')).cuentas as Array<{ id: string }>
    assert.ok(cuentas0.some((c) => c.id === caja) && cuentas0.some((c) => c.id === banco), 'finanzas.cuentas lista caja y banco')
    const obligaciones0 = await buscar('finanzas', 'obligaciones', { soloPendientes: true })
    assert.equal(obligaciones0.total, 3, 'finanzas.obligaciones: tres pendientes')
    assert.equal((await buscar('finanzas', 'bancos')).total, 0, 'sin bancos al inicio')
    assert.equal((await buscar('finanzas', 'cuentas_cobro')).total, 0, 'sin cuentas de cobro al inicio')
    const ocs0 = (await buscar('finanzas', 'ordenes_compra')).ordenes as Array<{ id: string }>
    assert.ok(ocs0.some((o) => o.id === oc1), 'finanzas.ordenes_compra lista todas las OC, incluida la en_pago')
    const enPago = (await buscar('finanzas', 'ordenes_compra', { estado: 'en_pago' })).ordenes as Array<{ id: string; estado: string }>
    assert.ok(enPago.some((o) => o.id === oc1) && enPago.every((o) => o.estado === 'en_pago'), 'el filtro por estado deja solo en_pago')
    assert.equal((await buscar('finanzas', 'movimientos', { cuentaId: caja })).total, 0, 'sin movimientos al inicio')
    console.log('ok   lecturas: cuentas, obligaciones, bancos, cuentas de cobro, órdenes por pagar y movimientos')

    // ── B) Bancos y cuentas ─────────────────────────────────────────────────
    await escribir('finanzas', 'banco_crear', { nombre: 'QA-FIN Banco Prueba', codigo: 'QA01' })
    await rechaza('finanzas', 'banco_crear', { nombre: 'QA-FIN Banco Prueba' }, 'Ya existe un banco con ese nombre')
    assert.equal((await buscar('finanzas', 'bancos')).total, 1, 'el banco quedó dado de alta')
    console.log('ok   banco_crear: alta y duplicado rechazado')

    const cajaMenor = (await escribir('finanzas', 'cuenta_crear', { nombre: 'QA-FIN Caja menor', tipo: 'caja_menor', saldoInicial: '50000' })).cuentaId as string
    assert.equal(await saldoDe(cajaMenor), 50_000, 'la cuenta nueva arranca con su saldo inicial')
    console.log('ok   cuenta_crear: cuenta con saldo inicial')

    // ── C) Movimientos: registrar, editar, anular ───────────────────────────
    await buscar('finanzas', 'cuentas')
    const movReg = (await escribir('finanzas', 'movimiento_registrar', {
      cuentaId: caja,
      tipo: 'entrada',
      monto: '100000',
      fecha: '2026-12-19',
      descripcion: 'QA-FIN ingreso de prueba',
    })).movimientoId as string
    assert.equal(await saldoDe(caja), 1_100_000, 'entrada de 100.000 suma a la caja')

    const movs = (await buscar('finanzas', 'movimientos', { cuentaId: caja })).movimientos as Array<{ id: string }>
    assert.ok(movs.some((m) => m.id === movReg), 'finanzas.movimientos encuentra el movimiento registrado')

    await escribir('finanzas', 'movimiento_editar', { movimientoId: movReg, fecha: '2026-12-19', descripcion: 'QA-FIN ingreso corregido', monto: '150000' })
    assert.equal(await saldoDe(caja), 1_150_000, 'editar el monto ajusta el saldo por la diferencia (+50.000)')
    await rechaza(
      'finanzas',
      'movimiento_editar',
      { movimientoId: movReg, fecha: '2026-12-19', descripcion: 'QA-FIN', monto: '150000', proveedorId: prov1 },
      'Solo se puede asociar un proveedor a una salida',
    )
    await rechaza(
      'finanzas',
      'movimiento_editar',
      { movimientoId: randomUUID(), fecha: '2026-12-19', descripcion: 'QA-FIN', monto: '1000' },
      'no viene de una búsqueda reciente',
    )
    console.log('ok   movimiento_editar: ajusta saldo; proveedor en entrada y id no buscado se rechazan')

    await escribir('finanzas', 'movimiento_anular', { movimientoId: movReg })
    assert.equal(await saldoDe(caja), 1_000_000, 'anular revierte el efecto en el saldo')
    const estadoMov = (await raw`SELECT estado FROM movimientos_financieros WHERE id = ${movReg}`)[0].estado
    assert.equal(estadoMov, 'anulado', 'el movimiento queda anulado (borrado lógico)')
    await rechaza('finanzas', 'movimiento_anular', { movimientoId: movReg }, 'ya está anulado')
    await rechaza('finanzas', 'movimiento_editar', { movimientoId: movReg, fecha: '2026-12-19', descripcion: 'QA-FIN', monto: '1000' }, 'anulado')
    console.log('ok   movimiento_anular: revierte saldo; no se anula dos veces ni se edita anulado')

    // ── D) Obligaciones: pagos y cobro al cliente ───────────────────────────
    await buscar('finanzas', 'obligaciones', { soloPendientes: true })
    const pago1 = await escribir('finanzas', 'obligacion_pagar', { obligacionId: obA, cuentaId: banco, monto: '100000' })
    assert.equal(pago1.obligacionEstado, 'parcial', 'pago parcial deja la obligación en parcial')
    assert.equal(pago1.saldoPendiente, 200_000, 'saldo pendiente tras el pago parcial')
    await rechaza('finanzas', 'obligacion_pagar', { obligacionId: obA, cuentaId: banco, monto: '250000' }, 'supera el saldo pendiente')
    await rechaza('finanzas', 'obligacion_pagar', { obligacionId: obB, cuentaId: banco, monto: '10000' }, 'Es un cobro al cliente')
    const pago2 = await escribir('finanzas', 'obligacion_pagar', { obligacionId: obA, cuentaId: banco, monto: '200000' })
    assert.equal(pago2.obligacionEstado, 'pagado', 'el pago del saldo completo deja la obligación pagada')
    await rechaza('finanzas', 'obligacion_pagar', { obligacionId: obA, cuentaId: banco, monto: '1' }, 'no tiene saldo pendiente')
    assert.equal(await saldoDe(banco), 4_700_000, 'el banco baja 300.000 por los pagos a proveedor')
    console.log('ok   obligacion_pagar: parcial, total, sobrepago y ya pagada rechazados')

    const cobro = await escribir('finanzas', 'cobro_registrar', { obligacionId: obB, cuentaId: banco, monto: '200000' })
    assert.equal(cobro.obligacionEstado, 'parcial', 'cobro parcial al cliente')
    assert.equal(cobro.saldoPendiente, 300_000, 'saldo por cobrar tras el cobro')
    assert.equal(await saldoDe(banco), 4_900_000, 'un cobro al cliente SUMA a la cuenta')
    await rechaza('finanzas', 'cobro_registrar', { obligacionId: obB, cuentaId: banco, monto: '400000' }, 'supera el saldo por cobrar')
    await rechaza('finanzas', 'cobro_registrar', { obligacionId: obA, cuentaId: banco, monto: '1000' }, 'Solo se cobra al cliente')
    const entradasCobro = (await buscar('finanzas', 'movimientos', { obligacionId: obB })).movimientos as Array<{ tipo: string }>
    assert.ok(entradasCobro.length === 1 && entradasCobro[0].tipo === 'entrada', 'el cobro queda como entrada ligada a la obligación')
    console.log('ok   cobro_registrar: suma a la cuenta, no supera el saldo, solo para cobros al cliente')

    // ── E) Órdenes de compra desde caja ─────────────────────────────────────
    await buscar('finanzas', 'ordenes_compra')
    const pagoOc1 = await escribir('finanzas', 'oc_pagar', { ordenCompraId: oc1, cuentaId: banco })
    assert.equal(pagoOc1.bloqueado, false, 'con caja suficiente la OC se paga')
    assert.equal(pagoOc1.ordenEstado, 'pagada', 'la OC queda pagada')
    assert.equal((await raw`SELECT estado FROM ordenes_compra WHERE id = ${oc1}`)[0].estado, 'pagada', 'estado de la OC en la base')
    assert.equal((await raw`SELECT estado FROM obligaciones_pendientes WHERE id = ${obOc1}`)[0].estado, 'pagado', 'su obligación queda pagada')
    const movOc = await raw`SELECT count(*)::int AS n FROM movimientos_financieros WHERE orden_compra_id = ${oc1} AND tipo = 'debito'`
    assert.equal(movOc[0].n, 1, 'el pago de la OC deja un movimiento de salida ligado a la OC')
    assert.equal(await saldoDe(banco), 4_700_000, 'el banco baja el monto de la OC')
    await rechaza('finanzas', 'oc_pagar', { ordenCompraId: oc1, cuentaId: banco }, 'está en "pagada"')

    const oc2 = (await raw`INSERT INTO ordenes_compra (codigo_orden, proveedor_id, monto_total, estado, mecanica_pago)
      VALUES ('OC-QA-FIN-2', ${prov1}, 10000000, 'en_pago', 'unico') RETURNING id`)[0].id as string
    await buscar('finanzas', 'ordenes_compra')
    await rechaza('finanzas', 'oc_pagar', { ordenCompraId: oc2, cuentaId: banco }, 'Caja insuficiente')
    console.log('ok   oc_pagar: pagada con caja suficiente; ya pagada y caja insuficiente rechazadas')

    // Bloqueo al confirmar: la caja alcanza al proponer, pero una salida posterior la deja corta.
    const disponible = (await resumen()).cajaDisponible
    const oc3 = (await raw`INSERT INTO ordenes_compra (codigo_orden, proveedor_id, monto_total, estado, mecanica_pago)
      VALUES ('OC-QA-FIN-3', ${prov1}, ${disponible - 1000}, 'en_pago', 'unico') RETURNING id`)[0].id as string
    await buscar('finanzas', 'ordenes_compra')
    await buscar('finanzas', 'cuentas')
    const propOc3 = await llamar('finanzas', 'oc_pagar', { ordenCompraId: oc3, cuentaId: banco })
    assert.ok(propOc3.ok, `la propuesta de OC-3 debía aceptarse con caja ${disponible}: ${propOc3.texto}`)
    await escribir('finanzas', 'movimiento_registrar', { cuentaId: banco, tipo: 'salida', monto: '2000', fecha: '2026-12-19', descripcion: 'QA-FIN salida que agota la caja' })
    const confOc3 = await llamar('propuestas', 'confirmar', { id: (propOc3.json as { propuestaId: string }).propuestaId })
    assert.ok(confOc3.ok, confOc3.texto)
    const bloqueada = (confOc3.json as { resultado: { bloqueado: boolean; registroGateId?: string } }).resultado
    assert.equal(bloqueada.bloqueado, true, 'al confirmar, sin caja, el pago queda bloqueado')
    assert.ok(bloqueada.registroGateId, 'queda un registro de caja')
    assert.equal((await raw`SELECT estado FROM ordenes_compra WHERE id = ${oc3}`)[0].estado, 'en_pago', 'la OC bloqueada sigue en_pago')
    const movBloq = await raw`SELECT count(*)::int AS n FROM movimientos_financieros WHERE orden_compra_id = ${oc3}`
    assert.equal(movBloq[0].n, 0, 'un pago bloqueado no mueve dinero')
    const gate = await raw`SELECT count(*)::int AS n FROM registros_gate_caja WHERE orden_compra_id = ${oc3} AND bloqueado = true`
    assert.equal(gate[0].n, 1, 'el bloqueo queda en registros_gate_caja')
    assert.ok((await resumen()).bloqueosCaja.some((b) => b.ordenCompraId === oc3), 'finanzas.resumen muestra el bloqueo')
    console.log('ok   oc_pagar bloqueada al confirmar: registro de caja, sin movimiento, OC en_pago')

    // ── F) Cuentas de cobro de proveedor ────────────────────────────────────
    await buscar('proveedores', 'buscar', { texto: 'QA-FIN Proveedor Uno' })
    const cc1 = await escribir('finanzas', 'cuenta_cobro_crear', {
      proveedorId: prov1, concepto: 'QA-FIN Instalación', valor: '150000', firmaDigital: 'QA firma digital', fechaEmision: '2026-12-19',
    })
    const cc1Id = cc1.cuentaCobroId as string
    const obC1 = cc1.obligacionId as string
    const filaCc1 = (await raw`SELECT estado, obligacion_id FROM cuentas_cobro_proveedor WHERE id = ${cc1Id}`)[0]
    assert.equal(filaCc1.estado, 'emitida', 'la cuenta de cobro nace emitida')
    assert.equal(filaCc1.obligacion_id, obC1, 'la cuenta de cobro apunta a su obligación')
    const filaObC1 = (await raw`SELECT origen, monto_total, estado FROM obligaciones_pendientes WHERE id = ${obC1}`)[0]
    assert.equal(filaObC1.origen, 'proveedor', 'la obligación es de proveedor')
    assert.equal(Number(filaObC1.monto_total), 150_000, 'la obligación tiene el valor de la cuenta')
    await rechaza(
      'finanzas', 'cuenta_cobro_crear',
      { proveedorId: prov1, concepto: 'QA-FIN', valor: '1000', firmaDigital: 'x', fechaEmision: '2026-12-19', fechaVencimiento: '2026-12-01' },
      'anterior a la de emisión',
    )
    await rechaza(
      'finanzas', 'cuenta_cobro_crear',
      { proveedorId: prov1, concepto: 'QA-FIN', valor: '1000', firmaDigital: '   ', fechaEmision: '2026-12-19' },
      'no puede estar vacío',
    )
    await rechaza(
      'finanzas', 'cuenta_cobro_crear',
      { proveedorId: randomUUID(), concepto: 'QA-FIN', valor: '1000', firmaDigital: 'x', fechaEmision: '2026-12-19' },
      'no viene de una búsqueda reciente',
    )
    const cc2Id = (await escribir('finanzas', 'cuenta_cobro_crear', {
      proveedorId: prov1, concepto: 'QA-FIN Cuenta a anular', valor: '80000', firmaDigital: 'QA firma digital', fechaEmision: '2026-12-19',
    })).cuentaCobroId as string
    const cc3Id = (await escribir('finanzas', 'cuenta_cobro_crear', {
      proveedorId: prov1, concepto: 'QA-FIN Cuenta con abono', valor: '50000', firmaDigital: 'QA firma digital', fechaEmision: '2026-12-19',
    })).cuentaCobroId as string
    console.log('ok   cuenta_cobro_crear: genera obligación; firma vacía, vencimiento anterior e id no buscado rechazados')

    // Vincular a OC: una del mismo proveedor (sí), una de otro proveedor (no).
    const oc4 = (await raw`INSERT INTO ordenes_compra (codigo_orden, proveedor_id, monto_total, estado, mecanica_pago)
      VALUES ('OC-QA-FIN-4', ${prov1}, 150000, 'solicitada', 'unico') RETURNING id`)[0].id as string
    const oc5 = (await raw`INSERT INTO ordenes_compra (codigo_orden, proveedor_id, monto_total, estado, mecanica_pago)
      VALUES ('OC-QA-FIN-5', ${prov2}, 90000, 'solicitada', 'unico') RETURNING id`)[0].id as string
    await buscar('finanzas', 'ordenes_compra', { estado: 'solicitada' })
    await buscar('finanzas', 'cuentas_cobro', { proveedorId: prov1 })
    const vinc = await escribir('finanzas', 'cuenta_cobro_vincular_oc', { cuentaCobroId: cc1Id, ordenCompraId: oc4 })
    assert.equal(vinc.estado, 'vinculada', 'la cuenta de cobro queda vinculada')
    assert.equal((await raw`SELECT orden_compra_id FROM cuentas_cobro_proveedor WHERE id = ${cc1Id}`)[0].orden_compra_id, oc4, 'queda ligada a la OC')
    await rechaza('finanzas', 'cuenta_cobro_vincular_oc', { cuentaCobroId: cc2Id, ordenCompraId: oc5 }, 'otro proveedor')
    await rechaza('finanzas', 'cuenta_cobro_vincular_oc', { cuentaCobroId: cc1Id, ordenCompraId: oc4 }, 'solo se vincula una emitida')
    console.log('ok   cuenta_cobro_vincular_oc: mismo proveedor sí; otro proveedor y ya vinculada, no')

    await escribir('finanzas', 'cuenta_cobro_adjuntar_factura', { cuentaCobroId: cc1Id, urlDocumento: 'https://example.com/factura-qa-fin.pdf' })
    assert.equal((await raw`SELECT url_documento FROM cuentas_cobro_proveedor WHERE id = ${cc1Id}`)[0].url_documento, 'https://example.com/factura-qa-fin.pdf')
    await rechaza('finanzas', 'cuenta_cobro_adjuntar_factura', { cuentaCobroId: cc1Id, urlDocumento: 'no-es-url' }, 'URL válida')
    console.log('ok   cuenta_cobro_adjuntar_factura: URL guardada; texto que no es URL rechazado')

    // Marcar pagada exige la obligación pagada completa.
    await rechaza('finanzas', 'cuenta_cobro_marcar_pagada', { cuentaCobroId: cc1Id }, 'pagala completa')
    await buscar('finanzas', 'obligaciones')
    await escribir('finanzas', 'obligacion_pagar', { obligacionId: obC1, cuentaId: banco, monto: '150000' })
    await escribir('finanzas', 'cuenta_cobro_marcar_pagada', { cuentaCobroId: cc1Id })
    assert.equal((await raw`SELECT estado FROM cuentas_cobro_proveedor WHERE id = ${cc1Id}`)[0].estado, 'pagada', 'marcada como pagada')
    await rechaza('finanzas', 'cuenta_cobro_marcar_pagada', { cuentaCobroId: cc1Id }, 'ya está pagada')
    console.log('ok   cuenta_cobro_marcar_pagada: exige obligación pagada; no se repite')

    // Anular libera caja (su obligación deja de comprometerla); no se anula una pagada ni una con pagos.
    const antesAnular = (await resumen()).cajaDisponible
    await escribir('finanzas', 'cuenta_cobro_anular', { cuentaCobroId: cc2Id })
    assert.equal((await raw`SELECT estado FROM cuentas_cobro_proveedor WHERE id = ${cc2Id}`)[0].estado, 'anulada', 'la cuenta de cobro queda anulada')
    const obC2 = (await raw`SELECT obligacion_id FROM cuentas_cobro_proveedor WHERE id = ${cc2Id}`)[0].obligacion_id as string
    assert.equal((await raw`SELECT estado FROM obligaciones_pendientes WHERE id = ${obC2}`)[0].estado, 'anulada', 'su obligación queda anulada')
    assert.equal((await resumen()).cajaDisponible - antesAnular, 80_000, 'anular libera los 80.000 que comprometía')
    await rechaza('finanzas', 'cuenta_cobro_anular', { cuentaCobroId: cc1Id }, 'pagada no se anula')
    await rechaza('finanzas', 'cuenta_cobro_anular', { cuentaCobroId: cc2Id }, 'ya está anulada')

    await buscar('finanzas', 'obligaciones')
    const obC3 = (await raw`SELECT obligacion_id FROM cuentas_cobro_proveedor WHERE id = ${cc3Id}`)[0].obligacion_id as string
    await escribir('finanzas', 'obligacion_pagar', { obligacionId: obC3, cuentaId: banco, monto: '10000' })
    await rechaza('finanzas', 'cuenta_cobro_anular', { cuentaCobroId: cc3Id }, 'pagos aplicados')
    console.log('ok   cuenta_cobro_anular: libera caja; no anula pagada ni con pagos aplicados')

    const porProveedor = await buscar('finanzas', 'cuentas_cobro', { proveedorId: prov1 })
    assert.equal(porProveedor.total, 3, 'tres cuentas de cobro del proveedor')
    const anuladas = await buscar('finanzas', 'cuentas_cobro', { estado: 'anulada' })
    assert.equal(anuladas.total, 1, 'una anulada')

    // Coherencia final: la caja es el saldo menos lo que falta por pagar o cobrar (anuladas fuera).
    const final = await resumen()
    assert.equal(final.cajaDisponible, final.saldoCuentas - final.obligacionesPendientes.montoPendiente, 'caja = saldo − pendiente, también al final')
    assert.ok(final.bloqueosCaja.some((b) => b.ordenCompraId === oc3), 'el bloqueo de caja sigue registrado')
    console.log('ok   coherencia final: caja = saldo − pendiente')
    const mes = final.resumenMes
    assert.match(mes.mes, /^\d{4}-\d{2}$/, 'el mes viene como AAAA-MM')
    assert.equal(mes.entradas, await sumaDelMes(mes.mes, 'credito'), 'entradas del mes = créditos no anulados')
    assert.equal(mes.salidas, await sumaDelMes(mes.mes, 'debito'), 'salidas del mes = débitos no anulados')
    assert.equal(mes.resultado, Math.round((mes.entradas - mes.salidas) * 100) / 100, 'resultado = entradas − salidas')
    assert.ok(mes.entradas > 0 && mes.salidas > 0, 'el mes tiene entradas y salidas de esta prueba')
    console.log('ok   resumen del mes: entradas, salidas y resultado coinciden con la base')

    await cliente.close().catch(() => {})
    console.log('finanzas-ia: completo')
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
