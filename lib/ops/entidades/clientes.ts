// lib/ops/entidades/clientes.ts
// Maestro de clientes (plan M4, regla B). Especificación declarativa: las operaciones clientes.buscar y clientes.crear
// se generan en especificacion.ts. Reglas portadas de la versión anterior (lib/ops/entidades/clientes.ts en 8fbdde4),
// con la misma entrada, salida y efectos (prueba de equivalencia en lib/db/__pruebas__/m4-equivalencia.integracion.ts).
import { z } from 'zod'
import { eq } from 'drizzle-orm'
import * as s from '@/lib/db/schema'
import type { Ejecutor } from '../repositorio'
import { definirOperacionesMaestro, type EspecificacionMaestro } from './especificacion'

/** Alta de cliente. Sin precio ni identidad: el documento, si viene, no puede repetirse. */
export const esquemaClienteCrear = z.object({
  nombre: z.string().trim().min(1, 'El nombre del cliente no puede estar vacío').max(120),
  documento: z.string().trim().min(1).max(30).optional(),
  telefono: z.string().trim().min(1).max(40).optional(),
  email: z.email('El correo no es válido').max(120).optional(),
  domicilio: z.string().trim().min(1).max(200).optional(),
})

const clientes = {
  entidad: 'clientes',
  dominio: 'clientes',
  campos: esquemaClienteCrear,
  permiso: { leer: 'clientes:leer', escribir: 'clientes:escribir' },
  superficies: ['chat', 'mcp'],
  buscarPor: ['nombre', 'documento'],
  mensajeTextoBuscar: 'Escribe el nombre o el documento del cliente',
  etiqueta: (c) => (c.documento ? `${c.nombre} (${c.documento})` : c.nombre),
  proyectar: (c) => ({ documento: c.documento, telefono: c.telefono }),
  salidaFila: z.object({ documento: z.string().nullable(), telefono: z.string().nullable() }),
  descripciones: {
    buscar: `Busca clientes por nombre o documento. Devuelve id y etiqueta. Usa el id en cotizacion.crear_completa; no lo inventes.`,
    crear: `Crea un cliente nuevo (nombre y, si hay, documento, teléfono, correo y domicilio). Requiere confirmación. Antes de crear, busca con clientes.buscar: si el cliente ya existe, úsalo.`,
    consultar: `Devuelve un cliente por su id (el que dio clientes.buscar): nombre, documento, teléfono, correo y domicilio.`,
  },
  resumenAlta: (e) => {
    const doc = e.documento ? ` (documento ${e.documento})` : ''
    return `Crear cliente "${e.nombre}"${doc}.`
  },
  claveIdAlta: 'clienteId',
  reglas: {
    unico: {
      campo: 'documento',
      buscar: async (ex: Ejecutor, documento: string) => {
        const [f] = await ex.select({ id: s.clientes.id }).from(s.clientes).where(eq(s.clientes.documento, documento)).limit(1)
        return f?.id ?? null
      },
      mensaje: (id: string) => `Ya existe un cliente con ese documento (id ${id}). Úsalo en la cotización en lugar de crear otro.`,
    },
  },
  insertar: async (tx: Ejecutor, e: z.infer<typeof esquemaClienteCrear>) => {
    const [f] = await tx
      .insert(s.clientes)
      .values({
        nombre: e.nombre,
        documento: e.documento ?? null,
        telefono: e.telefono ?? null,
        email: e.email ?? null,
        domicilio: e.domicilio ?? null,
      })
      .returning({ id: s.clientes.id })
    return f.id
  },
} satisfies EspecificacionMaestro<'clientes', typeof esquemaClienteCrear>

const operaciones = definirOperacionesMaestro(clientes)
export const clientesBuscar = operaciones.find((o) => o.nombre === 'clientes.buscar')!
export const clientesCrear = operaciones.find((o) => o.nombre === 'clientes.crear')!
export const clientesConsultar = operaciones.find((o) => o.nombre === 'clientes.consultar')!
export const ESPECIFICACION_CLIENTES = clientes
