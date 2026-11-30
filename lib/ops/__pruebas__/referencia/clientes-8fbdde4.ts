// COPIA DE REFERENCIA (solo pruebas): lib/ops/entidades/clientes.ts en 8fbdde4, antes de M4. La prueba de equivalencia compara la versión declarativa contra esta.
// lib/ops/entidades/clientes.ts
// Operaciones de clientes (plan M2). Portadas desde lib/asistente/ops/clientes.ts con la misma entrada, salida,
// reglas y efectos (ver evidencia M2).
import { z } from 'zod'
import { eq } from 'drizzle-orm'
import * as s from '@/lib/db/schema'
import { definir } from '../../definir'
import type { Ejecutor } from '../../repositorio'
import { ErrorDuplicado } from '../../errores'
import { buscarEnLista } from '../../busqueda'
import { esquemaLimite, limiteDe } from '../../limites'

/** Alta de cliente. Sin precio ni identidad: el documento, si viene, no puede repetirse. */
export const esquemaClienteCrear = z.object({
  nombre: z.string().trim().min(1, 'El nombre del cliente no puede estar vacío').max(120),
  documento: z.string().trim().min(1).max(30).optional(),
  telefono: z.string().trim().min(1).max(40).optional(),
  email: z.email('El correo no es válido').max(120).optional(),
  domicilio: z.string().trim().min(1).max(200).optional(),
})

/** Si el documento ya existe, devuelve su id. Lo usan proponer (y de nuevo aplicar, dentro de la transacción). */
async function buscarDocumento(ex: Ejecutor, documento: string): Promise<string | null> {
  const [f] = await ex.select({ id: s.clientes.id }).from(s.clientes).where(eq(s.clientes.documento, documento)).limit(1)
  return f?.id ?? null
}

const MENSAJE_DUPLICADO = (id: string) =>
  `Ya existe un cliente con ese documento (id ${id}). Úsalo en la cotización en lugar de crear otro.`


export const clientesBuscar = definir({
  nombre: 'clientes.buscar',
  descripcion: `Busca clientes por nombre o documento. Devuelve id y etiqueta. Usa el id en cotizacion.crear_completa; no lo inventes.`,
  dominio: 'clientes',
  tipo: 'lectura',
  permiso: 'clientes:leer',
  superficies: ['chat', 'mcp'],
  produce: ['clientes'],
  entrada: z.strictObject({
    texto: z.string().trim().min(1, 'Escribe el nombre o el documento del cliente').max(80),
    limite: esquemaLimite.optional(),
  }),
  salida: z.object({
    total: z.number(),
    resultados: z.array(z.object({ id: z.string(), etiqueta: z.string(), documento: z.string().nullable(), telefono: z.string().nullable() })),
  }),
  ejecutar: async ({ texto, limite }, ctx) => {
    const clientes = await ctx.ex
      .select({ id: s.clientes.id, nombre: s.clientes.nombre, documento: s.clientes.documento, telefono: s.clientes.telefono })
      .from(s.clientes)
    const { total, resultados } = buscarEnLista(clientes, texto, (c) => [c.nombre, c.documento ?? ''], limiteDe(limite))
    for (const c of resultados) await ctx.producir('clientes', c.id)
    return {
      total,
      resultados: resultados.map((c) => ({
        id: c.id,
        etiqueta: c.documento ? `${c.nombre} (${c.documento})` : c.nombre,
        documento: c.documento,
        telefono: c.telefono,
      })),
    }
  },
})

export const clientesCrear = definir({
  nombre: 'clientes.crear',
  descripcion: `Crea un cliente nuevo (nombre y, si hay, documento, teléfono, correo y domicilio). Requiere confirmación. Antes de crear, busca con clientes.buscar: si el cliente ya existe, úsalo.`,
  dominio: 'clientes',
  tipo: 'escritura',
  permiso: 'clientes:escribir',
  superficies: ['chat', 'mcp'],
  produce: ['clientes'],
  entrada: esquemaClienteCrear,
  salida: z.object({ clienteId: z.string() }),
  proponer: async (entrada, ctx) => {
    if (entrada.documento) {
      const existente = await buscarDocumento(ctx.ex, entrada.documento)
      if (existente) {
        await ctx.producir('clientes', existente)
        throw new ErrorDuplicado(MENSAJE_DUPLICADO(existente), existente)
      }
    }
    const doc = entrada.documento ? ` (documento ${entrada.documento})` : ''
    return { resumen: `Crear cliente "${entrada.nombre}"${doc}.`, payload: { entrada } }
  },
  aplicar: async (payload, tx) => {
    const entrada = esquemaClienteCrear.parse((payload as { entrada: unknown }).entrada)
    if (entrada.documento) {
      const existente = await buscarDocumento(tx, entrada.documento)
      if (existente) throw new ErrorDuplicado(MENSAJE_DUPLICADO(existente), existente)
    }
    const [f] = await tx
      .insert(s.clientes)
      .values({
        nombre: entrada.nombre,
        documento: entrada.documento ?? null,
        telefono: entrada.telefono ?? null,
        email: entrada.email ?? null,
        domicilio: entrada.domicilio ?? null,
      })
      .returning({ id: s.clientes.id })
    return { clienteId: f.id }
  },
})
