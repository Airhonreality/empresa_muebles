// lib/asistente/bucle.ts
// Turno del asistente (plan §2 pieza 2): topes de gasto, rotación de claves, registro de uso y el bucle de
// herramientas de lib/ops (adaptadores/chat.ts). No conoce operaciones concretas. Todo lo externo entra por `deps`.
import type { SesionEmpleado } from '../auth/session'
import type { ProveedorAsistente } from './modelo'
import type { LanguageModel, ModelMessage } from 'ai'
import { ejecutarConRotacion, type RepositorioClaves } from './claves'
import { bucleChat, construirSistema, dominiosDelTurno, type ContextoChat } from '../ops/adaptadores/chat'
import type { DepsOps } from '../ops/ejecutar'
import { indiceProcedimientos, type Documento } from './conocimiento'

/** Propuesta de escritura creada en el turno (la UI la muestra como tarjeta). */
export interface PropuestaCreada {
  id: string
  herramienta: string
  resumen: string
  venceEn: string
}

/** Caracteres máximos de resúmenes guardados en el registro de llamadas. */
const RESUMEN_REGISTRO = 300

export interface Mensaje {
  rol: 'usuario' | 'asistente' | 'herramienta'
  contenido: string
}

/** Configuración del asistente (tabla configuracion_asistente, ver repositorio.ts). Sin valores ocultos. */
export interface ConfiguracionTurno {
  modelo: { proveedor: ProveedorAsistente; modelo: string }
  /** Valores cerrados por el panel (configuracion-esquema.ts). No hay texto libre que llegue al prompt. */
  temperatura: number
  maxTokensRespuesta: number
  pasosMaximos: number
  /** Solo puede reducir las herramientas que el permiso ya permite. Vacía = ninguna. */
  herramientasHabilitadas: string[]
  /** Topes de gasto en USD por día. alertaFraccion: p. ej. 0.8 para avisar al 80%. Opcional a propósito: si falta, el turno se rechaza (ErrorTopesNoConfigurados). */
  topes?: { usuarioDiaUsd: number; globalDiaUsd: number; alertaFraccion: number }
  /** Precio por millón de tokens, USD. */
  precios: { entradaPorMillon: number; salidaPorMillon: number }
}

export const MENSAJE_TOPES_NO_CONFIGURADOS = 'Configura los topes de gasto en Configuración del asistente'

/** Sin topes en configuracion_asistente el asistente no llama al modelo (no hay uso sin límite). */
export class ErrorTopesNoConfigurados extends Error {
  constructor() {
    super(MENSAJE_TOPES_NO_CONFIGURADOS)
    this.name = 'ErrorTopesNoConfigurados'
  }
}

/** Falta un valor obligatorio de configuracion_asistente (precios). Mensaje apto para el usuario. */
export class ErrorConfiguracionIncompleta extends Error {
  constructor(mensaje: string) {
    super(mensaje)
    this.name = 'ErrorConfiguracionIncompleta'
  }
}

export interface LlamadaRegistro {
  usuarioId: string
  tipo: 'herramienta' | 'modelo'
  herramienta?: string
  proveedorClaveId?: string
  modelo?: string
  entradaResumen?: string
  resultadoResumen?: string
  tokensEntrada?: number
  tokensSalida?: number
  costoEstimado?: number
  duracionMs?: number
}

export interface RepositorioUso {
  /** Suma de costo_estimado del día (zona horaria del servidor). usuarioId null = global. */
  gastoDelDia(usuarioId: string | null): Promise<number>
  registrarLlamada(llamada: LlamadaRegistro): Promise<void>
}

export interface DepsTurno {
  claves: RepositorioClaves
  uso: RepositorioUso
  descifrar: (claveCifrada: string) => string
  construirModelo: (clave: string, proveedor: ProveedorAsistente, modelo: string) => LanguageModel
  /** Núcleo de operaciones (lib/ops): base, transacciones, propuestas y procedencia. */
  nucleo: DepsOps
  /** Devuelve (creando si hace falta) la conversación del turno. Solo se llama al crear una propuesta. */
  asegurarConversacion?: () => Promise<string>
  /** Base de conocimiento ya cargada y validada (ver conocimiento.ts). Vacía por defecto. */
  documentos?: Documento[]
  ahora: () => Date
  esperar: (ms: number) => Promise<void>
}

export interface ResultadoTurno {
  respuesta: string
  mensajesNuevos: Mensaje[]
  /** Aviso cuando el gasto ya superó alertaFraccion de un tope (el turno sí se ejecutó). */
  alerta?: string
  /** Propuestas de escritura creadas en este turno (la UI las muestra como tarjeta). */
  propuestas?: PropuestaCreada[]
}

function aMensajesModelo(historial: Mensaje[], mensaje: string): ModelMessage[] {
  const previos: ModelMessage[] = historial
    .filter((m) => m.rol === 'usuario' || m.rol === 'asistente')
    .map((m) => ({ role: m.rol === 'usuario' ? 'user' : 'assistant', content: m.contenido }))
  return [...previos, { role: 'user', content: mensaje }]
}

function costoDe(tokensEntrada: number, tokensSalida: number, precios: ConfiguracionTurno['precios']): number {
  return (tokensEntrada * precios.entradaPorMillon + tokensSalida * precios.salidaPorMillon) / 1_000_000
}

export async function ejecutarTurno(
  params: { usuario: SesionEmpleado; historial: Mensaje[]; mensaje: string; configuracion: ConfiguracionTurno },
  deps: DepsTurno,
): Promise<ResultadoTurno> {
  const { usuario, historial, mensaje, configuracion } = params
  const pares = (respuesta: string, alerta?: string, propuestas: PropuestaCreada[] = []): ResultadoTurno => ({
    respuesta,
    mensajesNuevos: [
      { rol: 'usuario', contenido: mensaje },
      { rol: 'asistente', contenido: respuesta },
    ],
    ...(alerta ? { alerta } : {}),
    ...(propuestas.length > 0 ? { propuestas } : {}),
  })

  // Sin topes no hay turno: se rechaza ANTES de tocar el uso o el modelo.
  if (!configuracion.topes) throw new ErrorTopesNoConfigurados()

  // Tope de gasto: se verifica ANTES de llamar al modelo.
  const gastoUsuario = await deps.uso.gastoDelDia(usuario.usuarioId)
  const gastoGlobal = await deps.uso.gastoDelDia(null)
  const { usuarioDiaUsd, globalDiaUsd, alertaFraccion } = configuracion.topes
  if (gastoUsuario >= usuarioDiaUsd) {
    return pares(`Alcanzaste el tope diario de gasto del asistente (USD ${usuarioDiaUsd}). Intenta mañana o pide a un administrador que lo ajuste.`)
  }
  if (gastoGlobal >= globalDiaUsd) {
    return pares('Se alcanzó el tope diario global de gasto del asistente. Intenta mañana o pide a un administrador que lo ajuste.')
  }
  const alerta =
    gastoUsuario >= usuarioDiaUsd * alertaFraccion || gastoGlobal >= globalDiaUsd * alertaFraccion
      ? `Gasto del día cerca del tope (${Math.round(alertaFraccion * 100)}% o más).`
      : undefined

  const resumenes: Array<{ nombre: string; salida: string }> = []
  const propuestasCreadas: PropuestaCreada[] = []
  const ctx: ContextoChat = {
    sesion: usuario,
    nucleo: deps.nucleo,
    conversacion: async () => {
      if (!deps.asegurarConversacion) throw new Error('Este turno no tiene conversación donde guardar una propuesta.')
      return deps.asegurarConversacion()
    },
    habilitadas: configuracion.herramientasHabilitadas,
    observar: {
      llamada: async (l) => {
        resumenes.push({ nombre: l.nombre, salida: l.salida })
        await deps.uso.registrarLlamada({
          usuarioId: usuario.usuarioId,
          tipo: 'herramienta',
          herramienta: l.nombre,
          entradaResumen: JSON.stringify(l.entrada ?? null).slice(0, RESUMEN_REGISTRO),
          resultadoResumen: l.salida.slice(0, RESUMEN_REGISTRO),
          duracionMs: l.duracionMs,
        })
      },
      propuesta: (p) => propuestasCreadas.push(p),
    },
  }

  const docs = deps.documentos ?? []
  const system = construirSistema(dominiosDelTurno(ctx), indiceProcedimientos(docs, usuario, deps.ahora()))
  const messages = aMensajesModelo(historial, mensaje)
  const { modelo, proveedor } = configuracion.modelo

  const { resultado, claveId } = await ejecutarConRotacion(
    { proveedor, usuarioId: usuario.usuarioId },
    (clave) =>
      bucleChat({
        modelo: deps.construirModelo(clave, proveedor, modelo),
        system,
        mensajes: messages,
        pasosMaximos: configuracion.pasosMaximos,
        ctx,
        // Los reintentos y la rotación los controla claves.ts; el SDK no debe reintentar por su cuenta (lo fija bucleChat).
        opciones: { maxOutputTokens: configuracion.maxTokensRespuesta, temperature: configuracion.temperatura },
      }),
    {
      repo: deps.claves,
      descifrar: deps.descifrar,
      ahora: deps.ahora,
      esperar: deps.esperar,
    },
  )

  const tokensEntrada = resultado.usage.inputTokens ?? 0
  const tokensSalida = resultado.usage.outputTokens ?? 0
  await deps.uso.registrarLlamada({
    usuarioId: usuario.usuarioId,
    tipo: 'modelo',
    proveedorClaveId: claveId,
    modelo,
    tokensEntrada,
    tokensSalida,
    costoEstimado: costoDe(tokensEntrada, tokensSalida, configuracion.precios),
  })

  const texto = resultado.text.trim()
  if (texto) return pares(texto, alerta, propuestasCreadas)

  // Sin texto final: el bucle se detuvo en el límite de pasos (o el modelo no respondió).
  if (resultado.finishReason === 'tool-calls' && resumenes.length > 0) {
    const detalle = resumenes.map((r) => `- ${r.nombre}: ${r.salida.slice(0, 300)}`).join('\n')
    return pares(`Alcancé el límite de ${configuracion.pasosMaximos} pasos de herramientas. Esto es lo que obtuve:\n${detalle}`, alerta, propuestasCreadas)
  }
  return pares('No obtuve una respuesta del modelo. Intenta de nuevo.', alerta, propuestasCreadas)
}
