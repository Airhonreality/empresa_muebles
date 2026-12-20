// lib/ops/definir.ts
// definir(): la única forma de declarar una operación. Valida la definición al crearla y congela el
// resultado. Tres tipos (plan MCP axiomático §3.1, decisión D1 de docs/mision_fase2.md):
//  - lectura: ejecuta directo y no escribe.
//  - accion: ejecuta directo, sin propuesta (p. ej. confirmar o cancelar una propuesta). Requiere permiso y sesión
//    como cualquier operación; no declara consume, proponer ni aplicar.
//  - escritura: proponer y aplicar. Nunca escribe sin una propuesta confirmada.
import { z } from 'zod'
import { PERMISOS, type Permiso } from '../auth/permisos'
import type { SesionEmpleado } from '../auth/session'
import { SUPERFICIES, type Superficie } from './autorizar'
import { esTipoDeProcedencia } from './procedencia'
import { ConfiguracionInvalida } from './errores'
import type { Ejecutor } from './repositorio'
import type { DepsEscrituras } from './escrituras'
import type { AlmacenArchivos } from '../archivos/subida'

/** Contexto común a lecturas y escrituras: quién pide, la conexión (base o transacción) y el reloj. */
interface ContextoBase {
  readonly usuario: SesionEmpleado
  /** Conexión a la base fuera de transacción. Las escrituras escriben SOLO dentro de `aplicar`, con su `tx`. */
  readonly ex: Ejecutor
  readonly ahora: () => Date
  /**
   * Registra un id producido por esta operación (procedencia de 60 minutos). El tipo debe estar en `produce`.
   * Se guarda al momento, también si la operación después rechaza (p. ej. cliente duplicado).
   */
  producir(tipo: string, valor: string): Promise<void>
}

/** Contexto de una lectura: solo lo común. Las lecturas no pueden cambiar el estado de las propuestas. */
export type ContextoLectura = ContextoBase

/**
 * Contexto de una acción. `ciclo` expone el ciclo de propuestas (confirmar/cancelar) SOLO a las acciones que lo
 * necesitan (propuestas.*). `superficie` es la que hizo la llamada, para que el núcleo revise el permiso de la
 * escritura propuesta con la misma superficie.
 */
export interface ContextoAccion extends ContextoBase {
  readonly superficie: Superficie
  readonly ciclo: DepsEscrituras
  /** Almacén de archivos (R2 en producción). Solo lo usan las acciones que suben archivos (archivos.subir). */
  readonly archivos?: AlmacenArchivos
}

/** Contexto de `proponer`: prepara y valida, NO escribe. */
export type ContextoEscritura = ContextoBase

/** Contexto de `aplicar`: corre dentro de la transacción de la confirmación; no tiene `producir`. */
export interface ContextoAplicar {
  readonly usuario: SesionEmpleado
  readonly ahora: () => Date
}

interface Base<E extends z.ZodType, S extends z.ZodType> {
  readonly nombre: string
  readonly dominio: string
  /** Texto para el modelo y para la configuración del asistente. Obligatorio: sin descripción no hay operación. */
  readonly descripcion: string
  readonly permiso: Permiso
  readonly superficies: readonly Superficie[]
  readonly entrada: E
  /** Entrada que depende del usuario (p. ej. temas que puede leer). Si existe, reemplaza a `entrada` para esa sesión. */
  readonly entradaPara?: (usuario: SesionEmpleado) => z.ZodType
  /** Si devuelve false, la operación no está disponible para esa sesión (responde como inexistente). */
  readonly disponible?: (usuario: SesionEmpleado) => boolean
  readonly salida: S
  /** Tipos de id que esta operación devuelve para procedencia (lecturas, y escrituras al rechazar por duplicado). */
  readonly produce?: readonly string[]
  /** Tipos de id que esta escritura exige haber obtenido antes por búsqueda. Solo escrituras. */
  readonly consume?: readonly string[]
}

export interface Lectura<E extends z.ZodType, S extends z.ZodType> extends Base<E, S> {
  readonly tipo: 'lectura'
  ejecutar(entrada: z.output<E>, ctx: ContextoLectura): Promise<z.input<S>>
}

/** Acción: ejecuta directo, sin propuesta. Para cambios de estado de la propia sesión (confirmar, cancelar). */
export interface Accion<E extends z.ZodType, S extends z.ZodType> extends Base<E, S> {
  readonly tipo: 'accion'
  ejecutar(entrada: z.output<E>, ctx: ContextoAccion): Promise<z.input<S>>
}

export interface Escritura<E extends z.ZodType, S extends z.ZodType> extends Base<E, S> {
  readonly tipo: 'escritura'
  /**
   * Si Postgres rechaza la transacción con un código repetido (23505), el ciclo la reintenta completa (hasta 5
   * intentos). Solo para operaciones cuya lógica tolera el reintento (p. ej. numeración por día).
   */
  readonly reintentaCodigoRepetido?: boolean
  /** Valida la regla de negocio y devuelve el resumen para el empleado y el payload a guardar. */
  proponer(entrada: z.output<E>, ctx: ContextoEscritura): Promise<{ resumen: string; payload: unknown }>
  /** Escribe. Corre dentro de la transacción de la confirmación, con el payload ya guardado. */
  aplicar(payload: unknown, tx: Ejecutor, ctx: ContextoAplicar): Promise<z.input<S>>
}

export type Operacion<E extends z.ZodType = z.ZodType, S extends z.ZodType = z.ZodType> = Lectura<E, S> | Accion<E, S> | Escritura<E, S>

/** Cualquier operación, para registros y colecciones. */
export type OperacionDefinida = Operacion<z.ZodType, z.ZodType>

const IDENTIFICADOR = /^[a-z][a-z0-9_]*$/

function fallo(nombre: string, motivo: string): never {
  throw new ConfiguracionInvalida(`Operación "${nombre}": ${motivo}`)
}

function sinRepetidos(valores: readonly string[]): boolean {
  return new Set(valores).size === valores.length
}

/** Valida la definición completa. Lanza ConfiguracionInvalida con el motivo exacto. */
function validar(def: Operacion<z.ZodType, z.ZodType>): void {
  const nombre = def.nombre ?? '(sin nombre)'
  if (typeof def.nombre !== 'string' || !IDENTIFICADOR.test(def.dominio ?? '') || !def.nombre.startsWith(`${def.dominio}.`)) {
    fallo(nombre, 'el nombre debe ser "dominio.operacion" con el dominio en minúsculas')
  }
  const operacion = def.nombre.slice(def.dominio.length + 1)
  if (!IDENTIFICADOR.test(operacion)) fallo(nombre, 'el nombre de la operación debe estar en minúsculas, con guion bajo')
  if (!(PERMISOS as readonly string[]).includes(def.permiso)) fallo(nombre, `el permiso "${def.permiso}" no existe en lib/auth/permisos.ts`)
  if (typeof def.descripcion !== 'string' || def.descripcion.trim() === '') fallo(nombre, 'debe tener una descripción no vacía')
  if (!Array.isArray(def.superficies) || def.superficies.length === 0) fallo(nombre, 'debe declarar al menos una superficie')
  if (!def.superficies.every((s) => (SUPERFICIES as readonly string[]).includes(s)) || !sinRepetidos(def.superficies)) {
    fallo(nombre, 'superficies inválidas o repetidas (usa ui, chat o mcp)')
  }
  if (typeof def.entrada?.safeParse !== 'function') fallo(nombre, 'entrada debe ser un esquema Zod')
  if (def.entradaPara !== undefined && typeof def.entradaPara !== 'function') fallo(nombre, 'entradaPara debe ser una función')
  if (def.disponible !== undefined && typeof def.disponible !== 'function') fallo(nombre, 'disponible debe ser una función')
  if (typeof def.salida?.safeParse !== 'function') fallo(nombre, 'salida debe ser un esquema Zod')

  const produce = def.produce ?? []
  const consume = def.consume ?? []
  for (const tipo of [...produce, ...consume]) {
    if (!esTipoDeProcedencia(tipo)) fallo(nombre, `tipo de procedencia desconocido "${tipo}"`)
  }
  if (!sinRepetidos(produce) || !sinRepetidos(consume)) fallo(nombre, 'produce o consume repiten tipos')

  if (def.tipo === 'lectura') {
    if (typeof def.ejecutar !== 'function') fallo(nombre, 'una lectura exige ejecutar')
    if (consume.length > 0) fallo(nombre, 'una lectura no puede declarar consume')
    if ('proponer' in def || 'aplicar' in def) fallo(nombre, 'una lectura no puede declarar proponer ni aplicar')
    if ('reintentaCodigoRepetido' in def) fallo(nombre, 'una lectura no puede declarar reintentaCodigoRepetido')
  } else if (def.tipo === 'accion') {
    if (typeof def.ejecutar !== 'function') fallo(nombre, 'una acción exige ejecutar')
    if (consume.length > 0) fallo(nombre, 'una acción no puede declarar consume')
    if ('proponer' in def || 'aplicar' in def) fallo(nombre, 'una acción no puede declarar proponer ni aplicar')
    if ('reintentaCodigoRepetido' in def) fallo(nombre, 'una acción no puede declarar reintentaCodigoRepetido')
  } else if (def.tipo === 'escritura') {
    if (typeof def.proponer !== 'function' || typeof def.aplicar !== 'function') {
      fallo(nombre, 'una escritura exige proponer y aplicar')
    }
    if ('ejecutar' in def) fallo(nombre, 'una escritura no puede declarar ejecutar')
  } else {
    fallo(nombre, 'tipo debe ser "lectura", "accion" o "escritura"')
  }
}

/** Declara una operación. Valida, copia y congela. Cualquier inconsistencia lanza ConfiguracionInvalida. */
/**
 * Entrada estricta: una clave que el esquema no declara se RECHAZA, igual que anuncia el esquema JSON que ve el
 * modelo (additionalProperties: false). Zod, por defecto, la descartaría en silencio y la operación se ejecutaría
 * con una entrada que el llamador no entiende. Así una operación con todos los campos opcionales también rechaza
 * lo que no existe.
 */
function estricta<E extends z.ZodType>(entrada: E): E {
  return entrada instanceof z.ZodObject ? (entrada.strict() as unknown as E) : entrada
}

export function definir<E extends z.ZodType, S extends z.ZodType>(def: Lectura<E, S> | Accion<E, S> | Escritura<E, S>): Readonly<Operacion<E, S>> {
  const normalizada = {
    ...def,
    entrada: estricta(def.entrada),
    // La entrada que depende del usuario (ayuda.ts) obedece la misma regla que la entrada fija.
    ...(def.entradaPara ? { entradaPara: (usuario: SesionEmpleado) => estricta(def.entradaPara!(usuario)) } : {}),
  }
  validar(normalizada as unknown as Operacion<z.ZodType, z.ZodType>)
  return Object.freeze({
    ...normalizada,
    superficies: Object.freeze([...def.superficies]),
    produce: def.produce ? Object.freeze([...def.produce]) : undefined,
    consume: def.consume ? Object.freeze([...def.consume]) : undefined,
  }) as Readonly<Operacion<E, S>>
}
