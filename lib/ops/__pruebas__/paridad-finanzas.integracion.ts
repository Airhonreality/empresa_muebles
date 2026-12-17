// Paridad entre el movimiento financiero manual de la UI (crearMovimientoManualAction, lib/data/actions/f6.ts)
// y la operación MCP finanzas.movimiento_registrar (lib/ops/entidades/finanzas.ts). Mismo escenario sobre la misma
// siembra, en la misma base efímera: se comparan las filas de movimientos_financieros y el saldo de cuentas_financieras.
// Ambas rutas usan la misma regla (lib/ops/movimientos-manuales.ts, decisión D4).
//
// Casos de rechazo: ambas rutas deben rechazar la misma entrada y no dejar ningún efecto en la base.
//
// No aplica paridad de edición: la UI edita con actualizarMovimientoManualAction y el MCP no tiene operación de edición.
//
// Requiere un Postgres 18 de prueba (PRUEBA_INT_DATABASE_URL). Nunca producción: crearBaseEfimera lo verifica.
// Correr: PRUEBA_INT_DATABASE_URL=... SESSION_SECRET=... npx tsx lib/ops/__pruebas__/paridad-finanzas.integracion.ts
import assert from 'node:assert/strict'
import Modulo from 'node:module'
import { resolve } from 'node:path'
import postgres from 'postgres'
import { drizzle } from 'drizzle-orm/postgres-js'
import { asc } from 'drizzle-orm'
import * as schema from '../../db/schema'
import * as s from '../../db/schema'
import { crearBaseEfimera, verificarUrlSegura } from '../../db/__pruebas__/base-efimera'
import { SEMBRADO, sembrar } from '../../db/__pruebas__/m2-datos'
import { fijarTopes, TOPES_PRUEBA } from '../../db/__pruebas__/topes-prueba'
import type { SesionEmpleado } from '../../auth/session'
import type { DepsOps } from '../ejecutar'

const SESION: SesionEmpleado = { usuarioId: SEMBRADO.usuario, personaId: null, nombre: 'Prueba paridad', email: 'm2-admin@prueba.test', rol: 'admin' }
const ID_REPETIDO = 'ffffffff-0000-4000-8000-0000000000a1'
const PROVEEDOR = 'eeeeeeee-0000-4000-8000-0000000000a1'
const RUTA_ACCION = resolve(__dirname, '..', '..', 'auth', 'accion.ts')

/** Guarda de seguridad: la URL debe apuntar a localhost o 127.0.0.1. Falla cerrado con un error claro. */
function exigirLocal(url: string | undefined, etiqueta: string): string {
  if (!url) throw new Error(`ABORTADO: ${etiqueta} no está definida.`)
  const host = new URL(url).hostname
  if (host !== 'localhost' && host !== '127.0.0.1') {
    throw new Error(`ABORTADO: ${etiqueta} apunta al host "${host}". Esta prueba solo corre contra localhost o 127.0.0.1.`)
  }
  return url
}

/** Guarda sobre el cliente REAL que usan las acciones (lib/db/client.ts). Si dotenv cargó .env.local (Neon) antes de
 *  que la base efímera fuera el destino, el cliente quedaría apuntando ahí: se detecta antes de cualquier consulta. */
function exigirClienteLocal(cliente: unknown, etiqueta: string): void {
  const hosts = (cliente as { options: { host: string[] } }).options.host
  for (const host of hosts) {
    if (host !== 'localhost' && host !== '127.0.0.1') {
      throw new Error(`ABORTADO: ${etiqueta} conecta a "${host}" en vez de localhost. Revisar la carga de .env.local.`)
    }
  }
}

/** La acción UI pasa por protegerAccion -> requireSesionEmpleado (cookies de Next). Fuera de una petición no hay
 *  cookies: en este proceso de prueba se sustituye SOLO el import './session' de accion.ts por la sesión de prueba.
 *  La regla de permiso (PERMISOS_POR_ROL) sigue activa. */
function instalarSesionDePrueba(): void {
  const cargador = Modulo as unknown as { _load: (req: string, parent: { filename?: string } | null, isMain: boolean) => unknown }
  const original = cargador._load
  cargador._load = function (req, parent, isMain) {
    if (req === './session' && parent?.filename === RUTA_ACCION) return { requireSesionEmpleado: async () => SESION }
    return original.call(this, req, parent, isMain)
  }
}

/** Entrada común a UI y MCP. Los campos opcionales los aceptan ambas rutas. */
interface Datos {
  tipo: 'entrada' | 'salida'
  fecha: string
  descripcion: string
  monto: string
  cuentaId: string
  proyectoId?: string
  proveedorId?: string
  comprobanteUrl?: string
  id?: string
}

interface Escenario {
  nombre: string
  datos: Datos
  /** Cuántas veces se envía el mismo movimiento (idempotencia). */
  repeticiones?: number
  /** Si se define, el caso es de rechazo: UI y MCP deben lanzar y no dejar efectos. Valor = fragmento esperado del error. */
  rechazo?: string
}

interface Foto {
  movimientos: Array<{ fecha: string; descripcion: string; tipo: string; monto: string; estado: string; origen: string | null; destino: string | null; proyecto: string | null; proveedor: string | null; comprobante: string | null; medioPago: string | null }>
  saldos: Record<string, string>
}

async function fotografiar(raw: postgres.Sql): Promise<Foto> {
  const ex = drizzle(raw, { schema })
  const movs = await ex.select().from(s.movimientosFinancieros).orderBy(asc(s.movimientosFinancieros.descripcion), asc(s.movimientosFinancieros.monto))
  const cuentas = await ex.select().from(s.cuentasFinancieras)
  return {
    movimientos: movs.map((m) => ({
      fecha: String(m.fecha), descripcion: m.descripcion ?? '', tipo: m.tipo, monto: String(m.monto), estado: m.estado,
      origen: m.cuentaOrigenId ?? null, destino: m.cuentaDestinoId ?? null, proyecto: m.proyectoId ?? null,
      proveedor: m.proveedorId ?? null, comprobante: m.comprobanteUrl ?? null, medioPago: m.medioPago ?? null,
    })),
    saldos: Object.fromEntries(cuentas.map((c) => [c.nombre, String(c.saldoActual)])),
  }
}

/** Devuelve la siembra a su estado inicial en la misma base (misma siembra para UI y MCP). */
async function reiniciar(raw: postgres.Sql): Promise<void> {
  await raw.unsafe(`TRUNCATE movimientos_financieros, cuentas_financieras, items_variante, espacio_variantes, proyectos, clientes, productos_catalogo, proveedores, conversaciones_asistente, propuestas_asistente, procedencia_asistente, usuarios CASCADE`)
  await sembrar(raw)
  await fijarTopes(raw, TOPES_PRUEBA)
  await raw`INSERT INTO proveedores (id, nombre) VALUES (${PROVEEDOR}, 'Proveedor de prueba')`
}

async function main(): Promise<number> {
  exigirLocal(process.env.PRUEBA_INT_DATABASE_URL, 'PRUEBA_INT_DATABASE_URL')
  const base = await crearBaseEfimera('paridadfinanzas')
  const url = verificarUrlSegura(base.url)
  process.env.DATABASE_URL = url
  exigirLocal(process.env.DATABASE_URL, 'DATABASE_URL reasignada')
  process.env.SESSION_SECRET ??= 'solo-prueba-no-es-secreto'
  instalarSesionDePrueba()

  // Carga diferida: lib/db/client.ts construye su cliente al importarse, con DATABASE_URL ya apuntando a la base efímera.
  const { crearMovimientoManualAction } = await import('../../data/actions/f6')
  const { ejecutar } = await import('../ejecutar')
  const { OPERACIONES } = await import('../registro')
  const { repositorioPropuestasDrizzle, repositorioProcedenciaDrizzle } = await import('../repositorio')
  exigirClienteLocal((await import('../../db/client')).client, 'el cliente de lib/db/client.ts')

  const raw = postgres(url, { prepare: false, max: 1, onnotice: () => {} })
  const ex = drizzle(raw, { schema })
  const deps: DepsOps = {
    ex, transaccion: (fn) => ex.transaction(fn), ahora: () => new Date('2026-12-17T15:00:00.000Z'),
    propuestas: repositorioPropuestasDrizzle, procedencia: repositorioProcedenciaDrizzle, operaciones: OPERACIONES,
  }

  async function registrarUi(datos: Datos): Promise<void> {
    await crearMovimientoManualAction({ ...datos })
  }

  async function registrarMcp(datos: Datos): Promise<void> {
    // La cuenta debe venir de una lectura reciente (procedencia): el asistente/MCP lista cuentas antes de registrar.
    await ejecutar('finanzas.cuentas', {}, { sesion: SESION, superficie: 'mcp', conversacionId: SEMBRADO.conversacion }, deps)
    const r = await ejecutar('finanzas.movimiento_registrar', datos, { sesion: SESION, superficie: 'mcp', conversacionId: SEMBRADO.conversacion }, deps)
    if (r.tipo !== 'escritura') throw new Error('se esperaba una propuesta de escritura')
    await ejecutar('propuestas.confirmar', { id: r.propuestaId }, { sesion: SESION, superficie: 'mcp' }, deps)
  }

  /** Ejecuta la ruta y devuelve el error (o null si no lanzó). */
  async function intentar(fn: () => Promise<void>): Promise<Error | null> {
    try {
      await fn()
      return null
    } catch (error) {
      return error as Error
    }
  }

  const escenarios: Escenario[] = [
    {
      nombre: 'entrada a caja',
      datos: { tipo: 'entrada', fecha: '2026-12-10', descripcion: 'Abono cliente Garcia', monto: '150000', cuentaId: SEMBRADO.cuentaCaja },
    },
    {
      nombre: 'salida de banco',
      datos: { tipo: 'salida', fecha: '2026-12-11', descripcion: 'Pago flete', monto: '50000', cuentaId: SEMBRADO.cuentaBanco },
    },
    {
      nombre: 'salida con proyectoId',
      datos: { tipo: 'salida', fecha: '2026-12-12', descripcion: 'Compra tablero cocina', monto: '90000', cuentaId: SEMBRADO.cuentaBanco, proyectoId: SEMBRADO.proyecto },
    },
    {
      nombre: 'salida con proveedorId',
      datos: { tipo: 'salida', fecha: '2026-12-14', descripcion: 'Pago proveedor herrajes', monto: '70000', cuentaId: SEMBRADO.cuentaBanco, proveedorId: PROVEEDOR },
    },
    {
      nombre: 'entrada con comprobanteUrl',
      datos: { tipo: 'entrada', fecha: '2026-12-15', descripcion: 'Consignacion con soporte', monto: '30000', cuentaId: SEMBRADO.cuentaCaja, comprobanteUrl: 'https://comprobantes.example/abono-15.pdf' },
    },
    {
      nombre: 'salida con todos los campos',
      datos: { tipo: 'salida', fecha: '2026-12-16', descripcion: 'Compra herrajes cocina', monto: '40000', cuentaId: SEMBRADO.cuentaBanco, proyectoId: SEMBRADO.proyecto, proveedorId: PROVEEDOR, comprobanteUrl: 'https://comprobantes.example/oc-16.pdf' },
    },
    {
      nombre: 'id repetido (idempotencia)',
      datos: { tipo: 'entrada', fecha: '2026-12-13', descripcion: 'Abono repetido', monto: '20000', cuentaId: SEMBRADO.cuentaCaja, id: ID_REPETIDO },
      repeticiones: 2,
    },
    {
      nombre: 'rechazo: proveedor en una entrada',
      datos: { tipo: 'entrada', fecha: '2026-12-17', descripcion: 'Entrada con proveedor', monto: '10000', cuentaId: SEMBRADO.cuentaCaja, proveedorId: PROVEEDOR },
      rechazo: 'solo se puede asociar un proveedor a una salida',
    },
  ]

  let fallos = 0
  for (const e of escenarios) {
    const veces = e.repeticiones ?? 1
    let resultado: string
    try {
      await reiniciar(raw)
      const base0 = await fotografiar(raw)

      if (e.rechazo) {
        const errUi = await intentar(() => registrarUi(e.datos))
        const errMcp = await intentar(() => registrarMcp(e.datos))
        assert.ok(errUi, 'la UI debe rechazar la entrada')
        assert.ok(errMcp, 'el MCP debe rechazar la entrada')
        assert.ok(errUi.message.includes(e.rechazo), `UI: mensaje inesperado: ${errUi.message}`)
        assert.ok(errMcp.message.includes(e.rechazo), `MCP: mensaje inesperado: ${errMcp.message}`)
        assert.deepStrictEqual(await fotografiar(raw), base0, 'el rechazo no debe dejar efectos en la base')
        resultado = 'PASA (paridad de rechazo)'
      } else {
        for (let i = 0; i < veces; i++) await registrarUi(e.datos)
        const ui = await fotografiar(raw)

        await reiniciar(raw)
        for (let i = 0; i < veces; i++) await registrarMcp(e.datos)
        const mcp = await fotografiar(raw)

        assert.deepStrictEqual(mcp, ui)
        resultado = 'PASA (paridad plena)'
      }
    } catch (error) {
      fallos++
      resultado = `FALLA: ${(error as Error).message.split('\n')[0]}`
    }
    console.log(`- ${e.nombre}: ${resultado}`)
  }

  await raw.end()
  await base.destruir()
  return fallos === 0 ? 0 : 1
}

main().then((codigo) => { process.exitCode = codigo }, (error) => { console.error(error); process.exitCode = 1 })
