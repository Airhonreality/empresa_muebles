// lib/ops/entidades/especificacion.ts
// Especificación declarativa de maestros (plan MCP axiomático §4 M4; regla B de AGENTS.md).
//
// Permitido aquí: campos y validación de entrada (Zod, de donde salen los tipos y el JSON Schema), permiso,
// campos de búsqueda, etiqueta, descripciones para el modelo, reglas por entidad (funciones), y helpers de escritura
// con LISTA EXPLÍCITA de entidades. Prohibido aquí: elegir tablas o columnas en tiempo de ejecución, o un almacén
// genérico sin tipos. Cada entidad tiene su propia función de escritura (`insertar`); el helper nunca escribe
// directamente.
import { z } from 'zod'
import { eq, type InferSelectModel } from 'drizzle-orm'
import * as s from '@/lib/db/schema'
import type { Permiso } from '../../auth/permisos'
import type { SesionEmpleado } from '../../auth/session'
import type { Superficie } from '../autorizar'
import { definir, type OperacionDefinida } from '../definir'
import type { Ejecutor } from '../repositorio'
import { EntradaInvalida, ErrorDuplicado, NoEncontrado } from '../errores'
import { DESCRIPCION_PAGINA_BUSQUEDA, buscarEnLista, ordenEstablePorEtiqueta } from '../busqueda'
import { esquemaLimite, limiteDe } from '../limites'

/** Entidades maestras. Lista explícita: agregar una entidad exige agregar su tabla abajo. */
export const ENTIDADES_MAESTRAS = ['clientes', 'proveedores', 'productos', 'cuentas'] as const
export type EntidadMaestro = (typeof ENTIDADES_MAESTRAS)[number]

/** Tabla de cada entidad. Lista explícita (no se elige tabla en tiempo de ejecución). */
const TABLAS = {
  clientes: s.clientes,
  proveedores: s.proveedores,
  productos: s.productosCatalogo,
  cuentas: s.cuentasFinancieras,
} as const

export type FilaDe<E extends EntidadMaestro> = InferSelectModel<(typeof TABLAS)[E]>

/** Reglas por entidad. `validar` es pura (sin base). `unico` consulta la base: lo implementa la entidad. */
export interface ReglasMaestro<T> {
  /** Devuelve el motivo si la entrada incumple la regla de la entidad; null si cumple. */
  validar?: (entrada: T) => string | null
  /** Campo que no puede repetirse entre filas (p. ej. documento de clientes). */
  unico?: {
    campo: keyof T & string
    buscar: (ex: Ejecutor, valor: string) => Promise<string | null>
    mensaje: (idExistente: string) => string
  }
}

/** Texto para el modelo y la configuración. Obligatorio por operación generada. */
export interface DescripcionesMaestro {
  buscar: string
  crear: string
  consultar: string
}

export interface EspecificacionMaestro<E extends EntidadMaestro, C extends z.ZodObject> {
  readonly entidad: E
  /** Dominio de las operaciones (prefijo del nombre). */
  readonly dominio: string
  /** Entrada de alta: validación de la entrada y tipos derivados. */
  readonly campos: C
  readonly permiso: { readonly leer: Permiso; readonly escribir: Permiso }
  readonly superficies: readonly Superficie[]
  /** Disponibilidad por sesión (p. ej. solo admin). Si devuelve false, la operación responde como inexistente. */
  readonly disponible?: (usuario: SesionEmpleado) => boolean
  /** Columnas de búsqueda: se comparan normalizadas (sin acentos, sin orden de palabras). */
  readonly buscarPor: readonly (keyof FilaDe<E> & string)[]
  /** Mensaje cuando el texto de búsqueda está vacío. */
  readonly mensajeTextoBuscar: string
  readonly etiqueta: (fila: FilaDe<E>) => string
  /** Campos de presentación extra de cada resultado de búsqueda y de consulta (además de id y etiqueta). */
  readonly proyectar: (fila: FilaDe<E>) => Record<string, unknown>
  /** Esquema de esos campos extra (sin id ni etiqueta, que el helper añade). */
  readonly salidaFila: z.ZodObject
  readonly descripciones: DescripcionesMaestro
  /** Texto del resumen que ve el empleado antes de confirmar el alta. */
  readonly resumenAlta: (entrada: z.infer<C>) => string
  /** Clave del id devuelto por el alta (p. ej. "clienteId"). */
  readonly claveIdAlta: string
  readonly reglas: ReglasMaestro<z.infer<C>>
  /** Escribe la fila. Única función de escritura de la entidad; corre dentro de la transacción de confirmación. */
  insertar(tx: Ejecutor, entrada: z.infer<C>): Promise<string>
}

/** Qué operaciones generar. Por defecto, las tres con nombre `dominio.buscar|crear|consultar`. `false` la omite. */
export interface OpcionesOperacionesMaestro {
  buscar?: string | false
  crear?: string | false
  consultar?: string | false
}

const TOPE_BUSQUEDA = 80

/** Búsqueda, alta y consulta de un maestro, generadas desde su especificación. */
export function definirOperacionesMaestro<E extends EntidadMaestro, C extends z.ZodObject>(
  spec: EspecificacionMaestro<E, C>,
  opciones: OpcionesOperacionesMaestro = {},
): OperacionDefinida[] {
  const tabla = TABLAS[spec.entidad] as typeof s.clientes
  const itemSalida = z.object({ id: z.string(), etiqueta: z.string() }).extend(spec.salidaFila.shape)
  const nombre = (verbo: 'buscar' | 'crear' | 'consultar', elegido: string | false | undefined): string | null => {
    if (elegido === false) return null
    return `${spec.dominio}.${elegido ?? verbo}`
  }
  const ops: OperacionDefinida[] = []

  const nombreBuscar = nombre('buscar', opciones.buscar)
  if (nombreBuscar) {
    ops.push(
      definir({
        nombre: nombreBuscar,
        descripcion: `${spec.descripciones.buscar} ${DESCRIPCION_PAGINA_BUSQUEDA}`,
        dominio: spec.dominio,
        tipo: 'lectura',
        permiso: spec.permiso.leer,
        superficies: spec.superficies,
        disponible: spec.disponible,
        produce: [spec.entidad],
        entrada: z.strictObject({
          texto: z.string().trim().min(1, spec.mensajeTextoBuscar).max(TOPE_BUSQUEDA).optional(),
          limite: esquemaLimite.optional(),
          desde: z.number().int().min(0).max(100000).optional(),
        }),
        salida: z.object({
          total: z.number(),
          resultados: z.array(itemSalida),
        }),
        ejecutar: async ({ texto, limite, desde }, ctx) => {
          // Orden estable antes de filtrar o paginar: sin él, dos páginas pueden repetir o saltar filas.
          const filas = ((await ctx.ex.select().from(tabla)) as FilaDe<E>[]).slice().sort(ordenEstablePorEtiqueta<FilaDe<E>>((f) => spec.etiqueta(f), (f) => String((f as { id: string }).id)))
          const { total, resultados } = buscarEnLista(
            filas,
            texto,
            (f) => spec.buscarPor.map((k) => String(f[k] ?? '')),
            limiteDe(limite),
            desde ?? 0,
          )
          for (const f of resultados) await ctx.producir(spec.entidad, (f as { id: string }).id)
          return {
            total,
            resultados: resultados.map((f) => ({ id: (f as { id: string }).id, etiqueta: spec.etiqueta(f), ...spec.proyectar(f) })),
          }
        },
      }),
    )
  }

  const nombreCrear = nombre('crear', opciones.crear)
  if (nombreCrear) {
    ops.push(
      definir({
        nombre: nombreCrear,
        descripcion: spec.descripciones.crear,
        dominio: spec.dominio,
        tipo: 'escritura',
        permiso: spec.permiso.escribir,
        superficies: spec.superficies,
        disponible: spec.disponible,
        produce: [spec.entidad],
        entrada: spec.campos,
        salida: z.object({ [spec.claveIdAlta]: z.string() }),
        proponer: async (entrada, ctx) => {
          const motivo = spec.reglas.validar?.(entrada)
          if (motivo) throw new EntradaInvalida(motivo)
          const unico = spec.reglas.unico
          if (unico) {
            const valor = (entrada as Record<string, unknown>)[unico.campo]
            if (typeof valor === 'string' && valor !== '') {
              const existente = await unico.buscar(ctx.ex, valor)
              if (existente) {
                await ctx.producir(spec.entidad, existente)
                throw new ErrorDuplicado(unico.mensaje(existente), existente)
              }
            }
          }
          return { resumen: spec.resumenAlta(entrada as z.infer<C>), payload: { entrada } }
        },
        aplicar: async (payload, tx) => {
          const entrada = spec.campos.parse((payload as { entrada: unknown }).entrada) as z.infer<C>
          const motivo = spec.reglas.validar?.(entrada)
          if (motivo) throw new EntradaInvalida(motivo)
          const unico = spec.reglas.unico
          if (unico) {
            const valor = (entrada as Record<string, unknown>)[unico.campo]
            if (typeof valor === 'string' && valor !== '') {
              const existente = await unico.buscar(tx, valor)
              if (existente) throw new ErrorDuplicado(unico.mensaje(existente), existente)
            }
          }
          const id = await spec.insertar(tx, entrada)
          return { [spec.claveIdAlta]: id }
        },
      }),
    )
  }

  const nombreConsultar = nombre('consultar', opciones.consultar)
  if (nombreConsultar) {
    ops.push(
      definir({
        nombre: nombreConsultar,
        descripcion: spec.descripciones.consultar,
        dominio: spec.dominio,
        tipo: 'lectura',
        permiso: spec.permiso.leer,
        superficies: spec.superficies,
        disponible: spec.disponible,
        entrada: z.strictObject({ id: z.uuid('id debe ser un identificador válido') }),
        salida: itemSalida,
        ejecutar: async ({ id }, ctx) => {
          const [fila] = await ctx.ex.select().from(tabla).where(eq(tabla.id, id)).limit(1)
          if (!fila) throw new NoEncontrado('No existe un registro con ese id.')
          const f = fila as FilaDe<E>
          return { id: (f as { id: string }).id, etiqueta: spec.etiqueta(f), ...spec.proyectar(f) }
        },
      }),
    )
  }

  return ops
}
