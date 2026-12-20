// lib/ops/errores.ts
// Errores tipados del núcleo de operaciones (plan MCP axiomático §3.2). Un único mapa a código HTTP:
// ningún adaptador (UI, chat, MCP) decide códigos por su cuenta.

export const MAPA_HTTP = {
  NO_AUTENTICADO: 401,
  NO_AUTORIZADO: 403,
  ENTRADA_INVALIDA: 400,
  NO_ENCONTRADO: 404,
  PROCEDENCIA_INVALIDA: 422,
  CONFLICTO_ESTADO: 409,
  LIMITE_SUPERADO: 429,
  CONFIGURACION_INVALIDA: 500,
} as const

export type CodigoError = keyof typeof MAPA_HTTP

export class ErrorOperacion extends Error {
  readonly codigo: CodigoError
  readonly status: number

  constructor(codigo: CodigoError, mensaje: string) {
    super(mensaje)
    this.name = new.target.name
    this.codigo = codigo
    this.status = MAPA_HTTP[codigo]
  }
}

/** Llamada sin sesión de empleado válida. */
export class NoAutenticado extends ErrorOperacion {
  constructor(mensaje = 'No autenticado: se requiere sesión de empleado') {
    super('NO_AUTENTICADO', mensaje)
  }
}

/** Sesión válida, pero el rol no tiene el permiso de la operación. */
export class NoAutorizado extends ErrorOperacion {
  constructor(permiso: string) {
    super('NO_AUTORIZADO', `No autorizado: el rol de la sesión no tiene el permiso "${permiso}"`)
  }
}

/** La entrada no cumple el esquema de la operación. */
export class EntradaInvalida extends ErrorOperacion {
  constructor(mensaje: string) {
    super('ENTRADA_INVALIDA', mensaje)
  }
}

/** El recurso no existe o no es visible para esta sesión (no se revela cuál de los dos casos es). */
export class NoEncontrado extends ErrorOperacion {
  constructor(mensaje: string) {
    super('NO_ENCONTRADO', mensaje)
  }
}

/** Un id no proviene de una búsqueda reciente del mismo usuario (procedencia vencida o ajena). */
export class ProcedenciaInvalida extends ErrorOperacion {
  constructor(mensaje: string) {
    super('PROCEDENCIA_INVALIDA', mensaje)
  }
}

/** El estado actual de la propuesta o del recurso no permite la transición pedida. */
export class ConflictoEstado extends ErrorOperacion {
  constructor(mensaje: string) {
    super('CONFLICTO_ESTADO', mensaje)
  }
}

/**
 * La propuesta ya no está pendiente (ejecutada, cancelada, fallida o vencida). Es el único conflicto que
 * `propuestas.confirmar` trata como respuesta idempotente. Un ConflictoEstado de la regla de negocio (lanzado
 * dentro de `aplicar`) NO es esto: debe llegar al llamador con su motivo.
 */
export class PropuestaNoPendiente extends ConflictoEstado {}

/** Se superó un límite de uso (p. ej. peticiones por minuto de un token). */
export class LimiteSuperado extends ErrorOperacion {
  constructor(mensaje: string) {
    super('LIMITE_SUPERADO', mensaje)
  }
}

/** La definición de una operación o del registro es inválida. Se detecta al definir, no al ejecutar. */
export class ConfiguracionInvalida extends ErrorOperacion {
  constructor(mensaje: string) {
    super('CONFIGURACION_INVALIDA', mensaje)
  }
}

/** Código HTTP para cualquier error. Lo que no es un ErrorOperacion se trata como 500. */
export function estadoHttp(error: unknown): number {
  return error instanceof ErrorOperacion ? error.status : 500
}

/**
 * La revalidación al confirmar encontró que el resultado cambió (p. ej. un precio). La propuesta NO se aplica:
 * el ciclo la vuelve a `pendiente` con `datosNuevos` y `resumenNuevo` para que el empleado la revise.
 */
export class ErrorRevalidacion extends ErrorOperacion {
  readonly datosNuevos: unknown
  readonly resumenNuevo: string

  constructor(mensaje: string, datosNuevos: unknown, resumenNuevo: string) {
    super('CONFLICTO_ESTADO', mensaje)
    this.datosNuevos = datosNuevos
    this.resumenNuevo = resumenNuevo
  }
}

/** Ya existe una entidad con la misma clave única (p. ej. documento de cliente). Lleva el id existente. */
export class ErrorDuplicado extends ErrorOperacion {
  readonly idExistente: string

  constructor(mensaje: string, idExistente: string) {
    super('CONFLICTO_ESTADO', mensaje)
    this.idExistente = idExistente
  }
}

/** Código SQLSTATE de un error de Postgres, buscando también en la cadena `cause` (Drizzle lo envuelve). */
export function codigoPg(err: unknown): string | undefined {
  let actual: unknown = err
  for (let i = 0; i < 5 && actual && typeof actual === 'object'; i++) {
    const code = (actual as { code?: unknown }).code
    if (typeof code === 'string') return code
    actual = (actual as { cause?: unknown }).cause
  }
  return undefined
}
