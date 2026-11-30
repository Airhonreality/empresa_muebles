// lib/ops/entidades/proveedores.ts
// Maestro de proveedores (plan M4, regla B). Reglas de la acción vigente lib/data/actions/f6.ts (crearProveedorAction,
// permiso compras:escribir): el único requisito de código es el nombre. No se agregan validaciones que el código no tenga.
import { z } from 'zod'
import * as s from '@/lib/db/schema'
import type { Ejecutor } from '../repositorio'
import { definirOperacionesMaestro, type EspecificacionMaestro } from './especificacion'

/** Alta de proveedor. Solo el nombre es obligatorio (como en crearProveedorAction). */
export const esquemaProveedorCrear = z.object({
  nombre: z.string().trim().min(1, 'El nombre del proveedor no puede estar vacío'),
  nit: z.string().optional(),
  categoria: z.string().optional(),
  contactoNombre: z.string().optional(),
  email: z.string().optional(),
  telefonoComercial: z.string().optional(),
  ciudad: z.string().optional(),
})

const proveedores = {
  entidad: 'proveedores',
  dominio: 'proveedores',
  campos: esquemaProveedorCrear,
  permiso: { leer: 'compras:leer', escribir: 'compras:escribir' },
  superficies: ['chat', 'mcp'],
  buscarPor: ['nombre', 'nit'],
  mensajeTextoBuscar: 'Escribe el nombre o el NIT del proveedor',
  etiqueta: (p) => (p.nit ? `${p.nombre} (${p.nit})` : p.nombre),
  proyectar: (p) => ({ nit: p.nit, ciudad: p.ciudad }),
  salidaFila: z.object({ nit: z.string().nullable(), ciudad: z.string().nullable() }),
  descripciones: {
    buscar: `Busca proveedores por nombre o NIT. Devuelve id y etiqueta. Usa el id como proveedorId; no lo inventes.`,
    crear: `Crea un proveedor nuevo (nombre y, si hay, NIT, categoría, contacto, correo, teléfono y ciudad). Requiere confirmación. Antes de crear, busca con proveedores.buscar: si ya existe, úsalo.`,
    consultar: `Devuelve un proveedor por su id (el que dio proveedores.buscar): nombre, NIT y ciudad.`,
  },
  resumenAlta: (e) => `Crear proveedor "${e.nombre}"${e.nit ? ` (NIT ${e.nit})` : ''}.`,
  claveIdAlta: 'proveedorId',
  reglas: {},
  insertar: async (tx: Ejecutor, e: z.infer<typeof esquemaProveedorCrear>) => {
    const [f] = await tx
      .insert(s.proveedores)
      .values({
        nombre: e.nombre,
        nit: e.nit ?? null,
        categoria: e.categoria ?? null,
        contactoNombre: e.contactoNombre ?? null,
        email: e.email ?? null,
        telefonoComercial: e.telefonoComercial ?? null,
        ciudad: e.ciudad ?? null,
      })
      .returning({ id: s.proveedores.id })
    return f.id
  },
} satisfies EspecificacionMaestro<'proveedores', typeof esquemaProveedorCrear>

const operaciones = definirOperacionesMaestro(proveedores)
export const proveedoresBuscar = operaciones.find((o) => o.nombre === 'proveedores.buscar')!
export const proveedoresCrear = operaciones.find((o) => o.nombre === 'proveedores.crear')!
export const proveedoresConsultar = operaciones.find((o) => o.nombre === 'proveedores.consultar')!
export const ESPECIFICACION_PROVEEDORES = proveedores
