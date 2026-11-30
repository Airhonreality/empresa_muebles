// lib/asistente/configuracion-guardada.ts
// Valida la configuración LEÍDA de configuracion_asistente con el MISMO esquema cerrado que usa el
// guardado (configuracion-esquema.ts), decisión D-J: no se confía en lo que quedó en la base.
// Lógica pura: la lectura desde Drizzle está en repositorio.ts (cargarConfiguracion).
import { ErrorTopesNoConfigurados } from './bucle'
import { esquemaConfiguracion } from './configuracion-esquema'
import type { ModeloConfigurado } from './modelo'

/** Valor guardado que no cumple el esquema. El mensaje nombra el campo y nunca contiene el valor. */
export class ErrorConfiguracionInvalida extends Error {
  readonly campo: string
  constructor(campo: string) {
    super(`configuración inválida: ${campo}`)
    this.name = 'ErrorConfiguracionInvalida'
    this.campo = campo
  }
}

export interface ConfiguracionValidada {
  modelo: ModeloConfigurado
  temperatura: number
  maxTokensRespuesta: number
  pasosMaximos: number
  herramientasHabilitadas: string[]
  topes: { usuarioDiaUsd: number; globalDiaUsd: number; alertaFraccion: number }
}

const comoRegistro = (v: unknown): Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {}

/**
 * Valida el mapa clave→valor de configuracion_asistente. Lanza ErrorTopesNoConfigurados si faltan los
 * topes (se rechaza el turno, como antes) y ErrorConfiguracionInvalida("<campo>") si un valor no cumple.
 * `modeloPorDefecto` se llama solo si no hay fila `modelo` (ASISTENTE_MODELO_DEFECTO).
 */
export function validarConfiguracionGuardada(
  crudo: Record<string, unknown>,
  modeloPorDefecto: () => ModeloConfigurado,
): ConfiguracionValidada {
  if (crudo.topes === undefined) throw new ErrorTopesNoConfigurados()
  const topes = comoRegistro(crudo.topes)
  const modelo = comoRegistro(crudo.modelo ?? modeloPorDefecto())

  // Forma de guardado del panel (ruta.ts valoresAGuardar): nombres de la UI -> claves de la base.
  const cuerpo = {
    proveedor: modelo.proveedor,
    modelo: modelo.modelo,
    temperatura: crudo.temperatura,
    maxTokensRespuesta: crudo.maxTokensRespuesta,
    pasosMaximos: crudo.pasosMaximos,
    topeDiarioUsuarioUsd: topes.usuarioDiaUsd,
    topeDiarioGlobalUsd: topes.globalDiaUsd,
    alertaFraccion: topes.alertaFraccion,
    herramientasHabilitadas: crudo.herramientasHabilitadas,
  }

  const validada = esquemaConfiguracion.safeParse(cuerpo)
  if (!validada.success) {
    const primero = validada.error.issues[0]
    const campo = primero?.path[0] !== undefined ? String(primero.path[0]) : 'configuración'
    throw new ErrorConfiguracionInvalida(campo)
  }
  const v = validada.data
  return {
    modelo: { proveedor: v.proveedor, modelo: v.modelo },
    temperatura: v.temperatura,
    maxTokensRespuesta: v.maxTokensRespuesta,
    pasosMaximos: v.pasosMaximos,
    herramientasHabilitadas: v.herramientasHabilitadas,
    topes: { usuarioDiaUsd: v.topeDiarioUsuarioUsd, globalDiaUsd: v.topeDiarioGlobalUsd, alertaFraccion: v.alertaFraccion },
  }
}
