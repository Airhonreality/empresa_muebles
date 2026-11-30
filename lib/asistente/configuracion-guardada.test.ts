// Pruebas de la configuración leída de la base (F3, decisión D-J): valores inválidos no llegan al modelo.
import assert from 'node:assert/strict'
import { MockLanguageModelV4 } from 'ai/test'
import type { SesionEmpleado } from '../auth/session'
import { ErrorTopesNoConfigurados, type DepsTurno } from './bucle'
import { ErrorConfiguracionInvalida, validarConfiguracionGuardada } from './configuracion-guardada'
import type { ClaveRegistro, RepositorioClaves } from './claves'
import type { ModeloConfigurado } from './modelo'
import { atenderMensaje, type RepositorioConversaciones } from './servicio'

const MODELO_DEFECTO: ModeloConfigurado = { proveedor: 'openrouter', modelo: 'modelo-defecto' }

/** Valores tal como quedan en configuracion_asistente tras guardar desde el panel (ruta.ts valoresAGuardar). */
function filasValidas(): Record<string, unknown> {
  return {
    modelo: { proveedor: 'openrouter', modelo: 'modelo-prueba' },
    temperatura: 0.2,
    maxTokensRespuesta: 1024,
    pasosMaximos: 8,
    herramientasHabilitadas: [],
    topes: { usuarioDiaUsd: 5, globalDiaUsd: 50, alertaFraccion: 0.8 },
    precios: { entradaPorMillon: 1, salidaPorMillon: 2 },
  }
}

function sesion(): SesionEmpleado {
  return { usuarioId: 'u-1', personaId: null, nombre: 'Prueba', email: 'p@prueba.test', rol: 'admin' }
}

function respuestaTexto(texto: string) {
  return {
    content: [{ type: 'text' as const, text: texto }],
    finishReason: { unified: 'stop' as const, raw: undefined },
    usage: {
      inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
      outputTokens: { total: 1, text: 1, reasoning: undefined },
    },
    warnings: [],
  }
}

function conversacionesEnMemoria(): RepositorioConversaciones {
  return {
    async historial() { return [] },
    async crear() { return 'conv-1' },
    async guardarMensajes() {},
    async listar() { return [] },
  }
}

/** Dependencias del turno con modelo simulado: el modelo solo se "usa" si el turno llega a generar. */
function turnoCon(modelo: MockLanguageModelV4): DepsTurno {
  const claves: RepositorioClaves = {
    listarClaves: async (): Promise<ClaveRegistro[]> => [
      { id: 'k1', proveedor: 'openrouter', etiqueta: 'k1', claveCifrada: 'c', orden: 1, estado: 'activa', enfriadaHasta: null },
    ],
    enfriar: async () => {},
    invalidar: async () => {},
    registrarRotacion: async () => {},
  }
  return {
    claves,
    uso: { gastoDelDia: async () => 0, registrarLlamada: async () => {} },
    descifrar: () => 'clave-prueba',
    construirModelo: () => modelo,
    herramientas: [],
    propuestas: { insertar: async () => 'p-x', obtener: async () => null, cambiarEstado: async () => false, reabrir: async () => false, listarDeUsuario: async () => [] },
    ahora: () => new Date('2026-11-29T15:00:00.000Z'),
    esperar: async () => {},
  }
}

/** Ejecuta un turno completo con la configuración leída y validada, como hace cargarConfiguracion. */
async function turnoConFilas(filas: Record<string, unknown>, modelo: MockLanguageModelV4) {
  return atenderMensaje(
    { usuario: sesion(), mensaje: 'hola' },
    {
      conversaciones: conversacionesEnMemoria(),
      cargarConfiguracion: async () => ({ ...validarConfiguracionGuardada(filas, () => MODELO_DEFECTO), precios: { entradaPorMillon: 1, salidaPorMillon: 2 } }),
      turno: turnoCon(modelo),
    },
  )
}

const casos: Array<[string, () => void | Promise<void>]> = [
  ['configuración válida pasa la validación y el turno llama al modelo', async () => {
    const modelo = new MockLanguageModelV4({ doGenerate: [respuestaTexto('hola')] })
    const r = await turnoConFilas(filasValidas(), modelo)
    assert.equal(r.respuesta, 'hola')
    assert.equal(modelo.doGenerateCalls.length, 1)
  }],
  ['temperatura fuera de la lista cerrada -> "configuración inválida: temperatura", modelo no llamado', async () => {
    const modelo = new MockLanguageModelV4({ doGenerate: [respuestaTexto('no debe salir')] })
    await assert.rejects(turnoConFilas({ ...filasValidas(), temperatura: 0.3 }, modelo), (err: Error) =>
      err instanceof ErrorConfiguracionInvalida && err.message === 'configuración inválida: temperatura')
    assert.equal(modelo.doGenerateCalls.length, 0)
  }],
  ['proveedor desconocido guardado -> campo proveedor, modelo no llamado', async () => {
    const modelo = new MockLanguageModelV4({ doGenerate: [respuestaTexto('no debe salir')] })
    await assert.rejects(turnoConFilas({ ...filasValidas(), modelo: { proveedor: 'otro', modelo: 'x' } }, modelo), (err: Error) =>
      err.message === 'configuración inválida: proveedor')
    assert.equal(modelo.doGenerateCalls.length, 0)
  }],
  ['tope global menor que el de usuario -> campo topeDiarioGlobalUsd', () => {
    assert.throws(
      () => validarConfiguracionGuardada({ ...filasValidas(), topes: { usuarioDiaUsd: 50, globalDiaUsd: 10, alertaFraccion: 0.8 } }, () => MODELO_DEFECTO),
      (err: Error) => err.message === 'configuración inválida: topeDiarioGlobalUsd',
    )
  }],
  ['herramientas guardadas que no son lista -> campo herramientasHabilitadas', () => {
    assert.throws(
      () => validarConfiguracionGuardada({ ...filasValidas(), herramientasHabilitadas: 'todas' }, () => MODELO_DEFECTO),
      (err: Error) => err.message === 'configuración inválida: herramientasHabilitadas',
    )
  }],
  ['topes ausentes -> ErrorTopesNoConfigurados (el turno se rechaza, como antes)', () => {
    const sinTopes = filasValidas()
    delete sinTopes.topes
    assert.throws(() => validarConfiguracionGuardada(sinTopes, () => MODELO_DEFECTO), ErrorTopesNoConfigurados)
  }],
  ['modelo ausente usa ASISTENTE_MODELO_DEFECTO validado', () => {
    const sinModelo = filasValidas()
    delete sinModelo.modelo
    const cfg = validarConfiguracionGuardada(sinModelo, () => MODELO_DEFECTO)
    assert.deepEqual(cfg.modelo, MODELO_DEFECTO)
  }],
]

async function main(): Promise<void> {
  let fallos = 0
  for (const [nombre, fn] of casos) {
    try {
      await fn()
      console.log(`ok - ${nombre}`)
    } catch (err) {
      fallos++
      console.error(`FALLO - ${nombre}:`, err)
    }
  }
  if (fallos > 0) process.exit(1)
  console.log(`${casos.length} casos ok`)
}

void main()
