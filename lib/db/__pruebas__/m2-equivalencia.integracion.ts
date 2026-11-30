// Equivalencia de las operaciones del asistente (plan M2, paso 1b). Para cada caso corre la versión ANTERIOR
// (lib/asistente) y la NUEVA (lib/ops) sobre la MISMA siembra, cada una en su propia copia de la base efímera,
// y compara el resultado observable y el volcado de efectos (tablas de negocio, propuestas y procedencia).
//
// Cada variante corre en su propio proceso: la versión anterior toma la conexión global de lib/db/client.ts,
// que se fija al cargar el módulo con DATABASE_URL. Uso: npm run test:integracion (el orquestador lo llama).
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import postgres from 'postgres'
import { drizzle } from 'drizzle-orm/postgres-js'
import * as schema from '../schema'
import { crearBaseEfimera, verificarUrlSegura } from './base-efimera'
import { AHORA, SEMBRADO, sembrar, sinUuid, volcar } from './m2-datos'
import { conPermisosRestringidos } from '../../asistente/__pruebas__/prueba-permisos'
import type { SesionEmpleado } from '../../auth/session'
import { ejecutar, type DepsOps } from '../../ops/ejecutar'
import { repositorioPropuestasDrizzle, repositorioProcedenciaDrizzle } from '../../ops/repositorio'

// Desde M3 el tope por movimiento es obligatorio (falla cerrado sin variable). Se fija al valor que tenía el
// defecto anterior (1.000.000) para que las dos variantes se comparen con el mismo tope. Los hijos heredan el entorno.
process.env.ASISTENTE_TOPE_MOVIMIENTO_PESOS ??= '1000000'

type Variante = 'legacy' | 'nueva'
type Ex = ReturnType<typeof drizzle<typeof schema>>

const SESION: SesionEmpleado = { usuarioId: SEMBRADO.usuario, personaId: null, nombre: 'Prueba M2', email: 'm2-admin@prueba.test', rol: 'admin' }
const MARCA_RESULTADO = 'M2_RESULTADO '

/** Ayudas de la variante: llamar la operación y devolver lo observable. Cada caso usa las mismas claves. */
interface Entorno {
  variante: Variante
  raw: postgres.Sql
  ex: Ex
  /** Lectura o escritura por nombre "dominio.operacion" y argumentos. Devuelve la salida observable. */
  llamar(nombre: string, argumentos: Record<string, unknown>): Promise<unknown>
  /** Propone una escritura. Devuelve el id de la propuesta y el resumen observable. */
  proponer(nombre: string, argumentos: Record<string, unknown>): Promise<{ propuestaId: string; resumen: string }>
  /** Confirma una propuesta por id. Devuelve { estado, resultado, sinCambios } con la misma forma en ambas variantes. */
  confirmar(propuestaId: string): Promise<unknown>
  /** Cancela una propuesta por id. Devuelve { estado, sinCambios }. */
  cancelar(propuestaId: string): Promise<unknown>
}

async function entornoLegacy(raw: postgres.Sql, ex: Ex): Promise<Entorno> {
  const { crearOperaciones } = await import('../../asistente/registro')
  const { ejecutarOperacion } = await import('../../asistente/operaciones')
  const { confirmarPropuesta, cancelarPropuesta } = await import('../../asistente/propuestas')
  const { Procedencia } = await import('../../asistente/herramientas')
  const { clientesDb } = await import('../../asistente/operaciones/clientes-produccion')
  const { catalogoDb } = await import('../../asistente/operaciones/catalogo-produccion')
  const { cotizacionesDb } = await import('../../asistente/operaciones/cotizaciones-produccion')
  const { finanzasDb } = await import('../../asistente/operaciones/finanzas-produccion')
  const { lecturaCotizacionDb, transaccionCotizacionDb } = await import('../../asistente/operaciones/cotizacion-produccion')
  const { propuestas, procedenciaPersistente } = await import('../../asistente/repositorio')
  const { cargarDocumentosDe } = await import('../../asistente/conocimiento')
  const { DOCUMENTOS_CONOCIMIENTO, INDICE_CONOCIMIENTO } = await import('../../asistente/conocimiento-generado')

  const ahora = () => AHORA
  const registro = crearOperaciones({
    clientes: clientesDb,
    catalogo: catalogoDb,
    cotizaciones: cotizacionesDb,
    finanzas: finanzasDb,
    cotizacion: { lectura: lecturaCotizacionDb, transaccion: transaccionCotizacionDb, ahora },
    documentos: cargarDocumentosDe(DOCUMENTOS_CONOCIMIENTO),
    indice: INDICE_CONOCIMIENTO,
    propuestas,
    ahora,
  })
  const depsPropuestas = { repo: propuestas, ahora, registro }
  const nuevaProcedencia = () => new Procedencia()
  const depsOperacion = (procedencia: InstanceType<typeof Procedencia>) => ({
    registro,
    propuestas: depsPropuestas,
    conversacionId: async () => SEMBRADO.conversacion,
    procedencia,
    procedenciaPersistente: { repo: procedenciaPersistente, ahora },
  })
  const llamarRaw = async (nombre: string, argumentos: Record<string, unknown>) => {
    const [d, o] = nombre.split('.') as [string, string]
    return ejecutarOperacion({ dominio: d, operacion: o, argumentos }, SESION, depsOperacion(nuevaProcedencia()))
  }

  return {
    variante: 'legacy',
    raw,
    ex,
    async llamar(nombre, argumentos) {
      const r = await llamarRaw(nombre, argumentos)
      // La versión anterior devuelve el resultado como texto JSON (truncado a 8000 caracteres).
      return sinUuid(JSON.parse(r.texto))
    },
    async proponer(nombre, argumentos) {
      const r = await llamarRaw(nombre, argumentos)
      if (!r.propuesta) throw new Error(`la versión anterior no propuso: ${r.texto}`)
      return { propuestaId: r.propuesta.id, resumen: r.propuesta.resumen }
    },
    async confirmar(propuestaId) {
      const r = await confirmarPropuesta(propuestaId, SESION, depsPropuestas)
      return sinUuid({ estado: r.estado, resultado: r.resultado ?? null, sinCambios: r.sinCambios })
    },
    async cancelar(propuestaId) {
      const r = await cancelarPropuesta(propuestaId, SESION, depsPropuestas)
      return sinUuid({ estado: r.estado, sinCambios: r.sinCambios })
    },
  }
}

async function entornoNuevo(raw: postgres.Sql, ex: Ex): Promise<Entorno> {
  const deps: DepsOps = {
    ex,
    transaccion: (fn) => ex.transaction(fn),
    ahora: () => AHORA,
    propuestas: repositorioPropuestasDrizzle,
    procedencia: repositorioProcedenciaDrizzle,
  }
  const correr = (nombre: string, entrada: unknown, superficie: 'chat' | 'mcp' = 'chat') =>
    ejecutar(nombre, entrada, { sesion: SESION, superficie, conversacionId: SEMBRADO.conversacion }, deps)
  return {
    variante: 'nueva',
    raw,
    ex,
    async llamar(nombre, argumentos) {
      const r = await correr(nombre, argumentos)
      if (r.tipo !== 'lectura') throw new Error(`${nombre} no es lectura`)
      return sinUuid(r.salida)
    },
    async proponer(nombre, argumentos) {
      const r = await correr(nombre, argumentos)
      if (r.tipo !== 'escritura') throw new Error(`${nombre} no es escritura`)
      return { propuestaId: r.propuestaId, resumen: r.resumen }
    },
    async confirmar(propuestaId) {
      const r = await ejecutar('propuestas.confirmar', { id: propuestaId }, { sesion: SESION, superficie: 'mcp' }, deps)
      if (r.tipo !== 'lectura') throw new Error('propuestas.confirmar debe ser lectura en el mismo formato')
      return sinUuid(r.salida)
    },
    async cancelar(propuestaId) {
      const r = await ejecutar('propuestas.cancelar', { id: propuestaId }, { sesion: SESION, superficie: 'mcp' }, deps)
      if (r.tipo !== 'lectura') throw new Error('propuestas.cancelar debe ser lectura en el mismo formato')
      return sinUuid(r.salida)
    },
  }
}

/** Un fallo esperado se registra como { error: true }: la prueba compara QUE falla, no el texto del mensaje. */
async function esperarFallo(fn: () => Promise<unknown>): Promise<{ error: boolean }> {
  try {
    await fn()
  } catch {
    return { error: true }
  }
  return { error: false }
}

/** Casos de equivalencia. Cada uno devuelve lo observable; los efectos en base se comparan aparte. */
const CASOS: Record<string, (e: Entorno) => Promise<unknown>> = {
  'clientes.buscar: texto con coincidencia': (e) => e.llamar('clientes.buscar', { texto: 'garcia' }),
  'clientes.buscar: sin texto se rechaza': (e) => esperarFallo(() => e.llamar('clientes.buscar', { limite: 5 })),
  'catalogo.espacios: lista de tipos': (e) => e.llamar('catalogo.espacios', {}),
  'catalogo.productos_buscar: excluye anulados': (e) => e.llamar('catalogo.productos_buscar', { texto: 'tablero' }),
  'cotizacion.buscar: sin texto, más recientes primero': (e) => e.llamar('cotizacion.buscar', {}),
  'cotizacion.buscar: texto y estado': (e) => e.llamar('cotizacion.buscar', { texto: 'garcia', estado: 'cotizado' }),
  'cotizacion.consultar: detalle con subtotal': (e) => e.llamar('cotizacion.consultar', { id: SEMBRADO.proyecto }),
  'cotizacion.consultar: id inexistente': (e) => e.llamar('cotizacion.consultar', { id: 'aaaaaaaa-0000-4000-8000-00000000ffff' }),
  'finanzas.cuentas: saldos y total': (e) => e.llamar('finanzas.cuentas', {}),
  'ayuda.procedimiento: tema permitido': (e) => e.llamar('ayuda.procedimiento', { tema: 'cotizaciones/estados.md' }),
  'ayuda.procedimiento: tema que el rol no puede leer se rechaza': async (e) => {
    // Con el permiso de cotizaciones quitado, el documento no es visible: ambas versiones deben rechazar.
    return conPermisosRestringidos('admin', ['erp:acceso'], () => esperarFallo(() => e.llamar('ayuda.procedimiento', { tema: 'cotizaciones/estados.md' })))
  },
  'propuestas.listar: pendientes del usuario': async (e) => {
    await e.proponer('clientes.crear', { nombre: 'Para listar', documento: '5005' })
    return e.llamar('propuestas.listar', {})
  },

  'clientes.crear: propone, confirma y crea': async (e) => {
    const p = await e.proponer('clientes.crear', { nombre: 'Nuevo Prueba', documento: '3003', telefono: '300' })
    return { propuesta: p.resumen, confirmacion: await e.confirmar(p.propuestaId) }
  },
  'clientes.crear: documento repetido se rechaza al proponer': async (e) => {
    return esperarFallo(() => e.proponer('clientes.crear', { nombre: 'Duplicado', documento: '1001' }))
  },
  'propuestas.confirmar: propuesta cancelada no se aplica': async (e) => {
    const p = await e.proponer('clientes.crear', { nombre: 'Cancelado', documento: '4004' })
    const cancelada = await e.cancelar(p.propuestaId)
    return { cancelada, confirmacionTardia: await e.confirmar(p.propuestaId) }
  },
  'finanzas.movimiento_registrar: entrada con cuenta buscada': async (e) => {
    await e.llamar('finanzas.cuentas', {})
    const p = await e.proponer('finanzas.movimiento_registrar', {
      cuentaId: SEMBRADO.cuentaCaja, tipo: 'entrada', monto: '150000', fecha: '2026-11-28', descripcion: 'Anticipo prueba',
    })
    return { propuesta: p.resumen, confirmacion: await e.confirmar(p.propuestaId) }
  },
  'finanzas.movimiento_registrar: sobre el tope se rechaza': async (e) => {
    await e.llamar('finanzas.cuentas', {})
    return esperarFallo(() =>
      e.proponer('finanzas.movimiento_registrar', { cuentaId: SEMBRADO.cuentaBanco, tipo: 'salida', monto: '2000000', fecha: '2026-11-28', descripcion: 'Excede' }),
    )
  },
  'finanzas.movimiento_registrar: sin búsqueda previa se rechaza': async (e) => {
    return esperarFallo(() =>
      e.proponer('finanzas.movimiento_registrar', { cuentaId: SEMBRADO.cuentaBanco, tipo: 'salida', monto: '1000', fecha: '2026-11-28', descripcion: 'Sin buscar' }),
    )
  },

  'cotizacion.crear_completa: cliente y productos buscados, precio del modelo ignorado': async (e) => {
    await e.llamar('clientes.buscar', { texto: 'garcia' })
    await e.llamar('catalogo.productos_buscar', { texto: 'tablero' })
    await e.llamar('catalogo.productos_buscar', { texto: 'bisagra' })
    const p = await e.proponer('cotizacion.crear_completa', {
      clienteId: SEMBRADO.clienteGarcia,
      nombreProyecto: 'Closet prueba',
      espacios: [
        { tipoEspacio: 'closet', nombre: 'Closet', items: [
          { productoId: SEMBRADO.productoTablero, cantidad: '2', precioUnitario: '1' },
          { productoId: SEMBRADO.productoBisagra, cantidad: '4' },
        ] },
      ],
    })
    return { propuesta: p.resumen, confirmacion: await e.confirmar(p.propuestaId) }
  },
  'cotizacion.crear_completa: sin procedencia se rechaza al proponer': async (e) => {
    return esperarFallo(() =>
      e.proponer('cotizacion.crear_completa', {
        clienteId: SEMBRADO.clienteLopez,
        nombreProyecto: 'Sin buscar',
        espacios: [{ tipoEspacio: 'closet', nombre: 'Closet', items: [{ productoId: SEMBRADO.productoBisagra, cantidad: '1' }] }],
      }),
    )
  },
  'cotizacion.crear_completa: si el precio cambia al confirmar, la propuesta vuelve a pendiente': async (e) => {
    await e.llamar('clientes.buscar', { texto: 'lopez' })
    await e.llamar('catalogo.productos_buscar', { texto: 'tablero' })
    const p = await e.proponer('cotizacion.crear_completa', {
      clienteId: SEMBRADO.clienteLopez,
      nombreProyecto: 'Cambio de precio',
      espacios: [{ tipoEspacio: 'closet', nombre: 'Closet', items: [{ productoId: SEMBRADO.productoTablero, cantidad: '1' }] }],
    })
    await e.raw`UPDATE productos_catalogo SET precio_publico = 50000 WHERE id = ${SEMBRADO.productoTablero}`
    // El estado de la propuesta (reabierta, con datos y resumen nuevos) se compara en el volcado de efectos.
    const confirmacion = await esperarFallo(() => e.confirmar(p.propuestaId))
    return { confirmacion }
  },
  'propuestas.confirmar: segunda confirmación no escribe dos veces': async (e) => {
    const p = await e.proponer('clientes.crear', { nombre: 'Dos veces', documento: '6006' })
    const primera = await e.confirmar(p.propuestaId)
    const segunda = await e.confirmar(p.propuestaId)
    return { primera, segunda }
  },
  'propuestas.cancelar: cancelar dos veces es idempotente': async (e) => {
    const p = await e.proponer('clientes.crear', { nombre: 'Cancelar dos veces', documento: '7007' })
    const primera = await e.cancelar(p.propuestaId)
    const segunda = await e.cancelar(p.propuestaId)
    return { primera, segunda }
  },
}

const NOMBRES_CASOS = Object.keys(CASOS)

// ── Proceso hijo: corre un caso en una variante y devuelve lo observable y el volcado ──────

async function correrHijo(caso: string, variante: Variante): Promise<void> {
  const url = verificarUrlSegura(process.env.DATABASE_URL, 'DATABASE_URL')
  const nombre = NOMBRES_CASOS[Number(caso)]
  const fn = nombre === undefined ? undefined : CASOS[nombre]
  if (!fn) throw new Error(`caso desconocido: ${caso}`)
  const raw = postgres(url, { prepare: false, max: 1 })
  try {
    const ex = drizzle(raw, { schema })
    const entorno = variante === 'legacy' ? await entornoLegacy(raw, ex) : await entornoNuevo(raw, ex)
    const resultado = await fn(entorno)
    const efectos = await volcar(raw)
    console.log(MARCA_RESULTADO + JSON.stringify({ resultado, efectos }))
  } finally {
    await raw.end()
    // La versión anterior abre su propio pool (lib/db/client.ts) que no se cierra: el hijo termina explícitamente.
    process.exit(0)
  }
}

// ── Proceso padre: siembra, copia la base por caso y variante, compara ──────────────────────

/** Copia de la base sembrada (CREATE DATABASE ... TEMPLATE): cada caso y variante parte del mismo estado. */
async function crearClon(adminUrl: string, plantilla: string): Promise<{ nombre: string; url: string; destruir(): Promise<void> }> {
  const nombre = `prueba_int_m2eq_c_${randomBytes(4).toString('hex')}`
  const url = new URL(adminUrl)
  url.pathname = `/${nombre}`
  const admin = postgres(adminUrl, { prepare: false, max: 1 })
  try {
    await admin.unsafe(`CREATE DATABASE "${nombre}" TEMPLATE "${plantilla}"`)
  } finally {
    await admin.end()
  }
  const destruir = async () => {
    if (!/^prueba_int_m2eq_c_[a-f0-9]+$/.test(nombre)) throw new Error(`no se destruye una base sin prefijo de prueba: ${nombre}`)
    const a = postgres(adminUrl, { prepare: false, max: 1 })
    try {
      await a.unsafe(`DROP DATABASE IF EXISTS "${nombre}" WITH (FORCE)`)
    } finally {
      await a.end()
    }
  }
  return { nombre, url: verificarUrlSegura(url.toString()), destruir }
}

/** Los hijos reciben el caso por índice: los nombres tienen espacios y el orquestador usa shell en Windows. */
function ejecutarVariante(indice: number, variante: Variante, url: string): { resultado: unknown; efectos: Record<string, string[]> } {
  const r = spawnSync('npx', ['tsx', fileURLToPath(import.meta.url), '--caso', String(indice), '--variante', variante], {
    encoding: 'utf8',
    shell: process.platform === 'win32',
    env: { ...process.env, DATABASE_URL: url },
    maxBuffer: 64 * 1024 * 1024,
  })
  const linea = (r.stdout ?? '').split('\n').find((l) => l.startsWith(MARCA_RESULTADO))
  if (r.status !== 0 || !linea) {
    const lineas = `${r.stderr ?? ''}\n${r.stdout ?? ''}`.split('\n').filter((l) => l.trim() !== '' && !l.trim().startsWith('at ') && !l.includes('npm notice'))
    const detalle = lineas.slice(0, 12).join('\n')
    throw new Error(`la variante ${variante} no corrió: ${detalle}`)
  }
  return JSON.parse(linea.slice(MARCA_RESULTADO.length))
}

async function principal(): Promise<void> {
  const adminUrl = verificarUrlSegura(process.env.PRUEBA_INT_DATABASE_URL)
  const base = await crearBaseEfimera('m2eq')
  const siembra = postgres(base.url, { prepare: false, max: 1 })
  try {
    await sembrar(siembra)
  } finally {
    await siembra.end()
  }

  const filtro = process.env.M2_CASO
  const seleccionados = NOMBRES_CASOS.map((nombre, indice) => ({ nombre, indice })).filter((c) => !filtro || c.nombre.includes(filtro))
  let fallos = 0
  try {
    for (const { nombre: caso, indice } of seleccionados) {
      try {
        const clonLegacy = await crearClon(adminUrl, base.nombre)
        let legacy: ReturnType<typeof ejecutarVariante>
        try {
          legacy = ejecutarVariante(indice, 'legacy', clonLegacy.url)
        } finally {
          await clonLegacy.destruir()
        }
        const clonNueva = await crearClon(adminUrl, base.nombre)
        let nueva: ReturnType<typeof ejecutarVariante>
        try {
          nueva = ejecutarVariante(indice, 'nueva', clonNueva.url)
        } finally {
          await clonNueva.destruir()
        }
        assert.deepEqual(sinUuid(nueva.resultado), sinUuid(legacy.resultado), 'resultado observable distinto')
        assert.deepEqual(nueva.efectos, legacy.efectos, 'efectos en base distintos')
        console.log(`ok   equivalencia: ${caso}`)
      } catch (error) {
        fallos++
        console.log(`FALLA equivalencia: ${caso}\n     ${(error as Error).message.split('\n').join('\n     ')}`)
      }
    }
  } finally {
    await base.destruir()
  }
  console.log(`equivalencia: ${seleccionados.length - fallos}/${seleccionados.length} casos iguales`)
  if (fallos > 0) process.exit(1)
}

const esHijo = process.argv.includes('--caso')
if (esHijo) {
  const caso = process.argv[process.argv.indexOf('--caso') + 1]
  const variante = process.argv[process.argv.indexOf('--variante') + 1] as Variante
  correrHijo(caso, variante).catch((error) => {
    console.error(error)
    process.exit(1)
  })
} else {
  void principal().catch((error) => {
    console.error(error)
    process.exit(1)
  })
}
