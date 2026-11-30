/* eslint-disable @typescript-eslint/no-unused-vars, @typescript-eslint/no-explicit-any -- shim de tipos para la prueba DX-04. */
// SOLO PRUEBAS (DX-04). Shim de los tipos y de tienePermiso de lib/asistente/herramientas.ts de la rama anterior
// (commit 5aec9fe). No es el registro antiguo: solo lo que usan finanzas.ts y finanzas-lote.ts.
import type { z } from 'zod'

export type DefinicionAsistente = any

export interface ContextoPreparar {
  procedencia: { exigir(tipo: string, id: string, etiqueta: string): void }
}

export interface DefinicionEscritura<E extends z.ZodType = z.ZodType> {
  nombre: string
  dominio: string
  operacion: string
  descripcion: string
  permiso: string
  canales: string[]
  esEscritura: boolean
  esquema: E
  preparar(entrada: z.infer<E>, usuario: { rol: string }, ctx: ContextoPreparar): Promise<{ resumen: string; datos: unknown }>
  confirmar(datos: unknown, usuario: { rol: string }): Promise<unknown>
}

/** Permiso de la rama anterior, reducido a lo que prueba DX-04: el rol admin tiene finanzas:escribir. */
export function tienePermiso(usuario: { rol: string }, _def: { permiso: string }): boolean {
  return usuario.rol === 'admin'
}
