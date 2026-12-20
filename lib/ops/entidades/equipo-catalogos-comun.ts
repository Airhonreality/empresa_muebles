// lib/ops/entidades/equipo-catalogos-comun.ts
// Piezas compartidas por las operaciones de equipo, marketing y catálogo de espacios (equipo-catalogos.ts y
// equipo-catalogos-plantillas.ts). Aquí vive lo que se repite: la auditoría con el actor del MCP, los identificadores
// y los textos de búsqueda. Sin reglas de negocio: esas están en lib/modules/*.
import { z } from 'zod'
import * as s from '@/lib/db/schema'
import type { SesionEmpleado } from '@/lib/auth/session'
import type { Ejecutor } from '../repositorio'
import { esquemaLimite } from '../limites'

/** Identificador uuid de una entrada. */
export const UUID = z.uuid('debe ser un identificador válido')

/** Texto de búsqueda (una o varias palabras). */
export const TEXTO_BUSCAR = z.string().trim().min(1, 'Escribe un texto para buscar').max(80)

/** Límite de resultados de búsqueda (5, 10 o 20). */
export const LIMITE = esquemaLimite.optional()

/** Auditoría de una escritura hecha por el MCP: el actor es el empleado dueño del token, dentro de la transacción. */
export async function auditar(
  tx: Ejecutor,
  usuario: SesionEmpleado,
  accion: string,
  entidadTipo: string,
  entidadId: string,
  cambios?: Record<string, unknown>,
): Promise<void> {
  await tx.insert(s.auditLogs).values({
    actorId: usuario.usuarioId,
    actorRol: usuario.rol,
    accion,
    entidadTipo,
    entidadId,
    cambiosJson: cambios ?? null,
  })
}

/** Etiquetas de los roles canónicos del equipo (en español, como las ve el empleado). */
export const ETIQUETA_ROL: Readonly<Record<string, string>> = {
  admin: 'Administrador',
  comercial: 'Comercial',
  desarrollador: 'Desarrollador',
  compras: 'Compras',
  taller: 'Taller',
  finanzas: 'Finanzas',
  supervisora_qa: 'Supervisora QA',
}

/** Roles canónicos, tomados del enum de la base (una sola fuente). */
export const ROLES_CANONICOS = s.rolCanonico.enumValues
