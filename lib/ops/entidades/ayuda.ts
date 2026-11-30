// lib/ops/entidades/ayuda.ts
// Operación ayuda.procedimiento (plan M2). Portada desde lib/asistente/ops/ayuda.ts con la misma regla: el tema es
// un enum generado desde el índice de procedimientos, y CADA SESIÓN solo ve los temas que puede leer (entradaPara
// y disponible). Así el modelo no ve nombres de documentos que su rol no puede leer.
import { z } from 'zod'
import { consultarProcedimiento, documentosPermitidos, type Documento } from '../../asistente/conocimiento'
import { definir } from '../definir'

/** Rutas enlazadas en el índice (`[titulo](ruta.md)`), en el orden del índice, sin repetidas. */
export function rutasDeIndice(indice: string): string[] {
  const rutas = [...indice.matchAll(/\]\(([^)\s]+\.md)\)/g)].map((m) => m[1])
  return [...new Set(rutas)]
}

/** Rutas del índice que además son documentos válidos y cargables. Nunca inventa rutas. */
export function temasDeIndice(indice: string, documentos: readonly Documento[]): string[] {
  const cargables = new Set(documentos.map((d) => d.ruta))
  return rutasDeIndice(indice).filter((r) => cargables.has(r))
}

/** Lista de operaciones de ayuda: vacía si el índice no enlaza ningún documento cargable. */
export function ayudaProcedimiento(documentos: readonly Documento[], indice: string) {
  const temas = temasDeIndice(indice, documentos)
  if (temas.length === 0) return []
  const esquemaDeTemas = (lista: string[]) => z.strictObject({ tema: z.enum(lista as [string, ...string[]]) })

  return [
    definir({
      nombre: 'ayuda.procedimiento',
      descripcion: 'Lee un procedimiento de la empresa (cómo se hace algo) completo. El tema es la ruta del índice de procedimientos del prompt.',
      dominio: 'ayuda',
      tipo: 'lectura',
      permiso: 'erp:acceso',
      superficies: ['chat', 'mcp'],
      entrada: esquemaDeTemas(temas),
      entradaPara: (usuario) => {
        const visibles = new Set(documentosPermitidos(documentos, usuario).map((d) => d.ruta))
        return esquemaDeTemas(temas.filter((t) => visibles.has(t)))
      },
      disponible: (usuario) => documentosPermitidos(documentos, usuario).length > 0,
      salida: z.object({ texto: z.string() }),
      ejecutar: async ({ tema }, ctx) => ({ texto: consultarProcedimiento(tema, ctx.usuario, documentos) }),
    }),
  ]
}
