// lib/ops/entidades/lecturas-ia.ts
// Lecturas de pantalla por MCP (área LECTURAS): el mismo snapshot que lee la pantalla del ERP, leído con las funciones
// de lib/modules/lecturas/pantallas.ts (las mismas que usan las server actions). Solo lectura: ninguna escribe.
// Id inexistente: NO_ENCONTRADO (la pantalla lo muestra vacío). Lo que no se expone y por qué: docs/paridad/lecturas.md.
import { z } from 'zod'
import { definir } from '../definir'
import { NoEncontrado } from '../errores'
import {
  leerSnapshotCalidad,
  leerSnapshotCotizador,
  leerSnapshotDesarrollo,
  leerSnapshotProyecto,
} from '@/lib/modules/lecturas/pantallas'

// La salida de un snapshot la fija su función compartida (tipada por ProyectoSnapshot, CotizadorSnapshot, etc.);
// el esquema solo la deja pasar. Se valida la forma de la entrada, que es lo que la IA escribe.
// Snapshot: un objeto con las secciones de la pantalla. El ejecutor valida la salida y devuelve el valor tal cual
// (passthrough): el esquema solo exige que sea un objeto, y así el modelo ve un tipo definido.
const salidaSnapshot: z.ZodType<object> = z.object({}).passthrough()

export const lecturasProyecto = definir({
  nombre: 'lecturas.proyecto',
  descripcion:
    'Snapshot completo de un proyecto, el mismo que lee la pantalla de proyecto: datos y cliente, espacios, ítems, artefactos, módulos, cronograma y etapas, desfases, verificaciones, recepciones, citaciones, reprocesos, instalaciones, acta de entrega, obligaciones pendientes, órdenes de compra, notas, cuentas, checks de producción, novedades, comunicaciones y documentos. Trae también los catálogos globales de productos, cuentas y obligaciones que la pantalla carga. Registra los ids de proyecto, cliente, espacios, obligaciones del proyecto y órdenes de compra para usarlos en otras operaciones.',
  dominio: 'lecturas',
  tipo: 'lectura',
  permiso: 'proyectos:leer',
  superficies: ['chat', 'mcp'],
  produce: ['proyectos', 'clientes', 'espacios', 'obligaciones', 'ordenes_compra'],
  entrada: z.strictObject({ proyectoId: z.uuid('El id del proyecto no es válido') }),
  salida: salidaSnapshot,
  ejecutar: async ({ proyectoId }, ctx) => {
    const snap = await leerSnapshotProyecto(ctx.ex, proyectoId)
    if (!snap.proyecto) throw new NoEncontrado(`No existe el proyecto ${proyectoId}`)
    await ctx.producir('proyectos', snap.proyecto.id)
    if (snap.cliente) await ctx.producir('clientes', snap.cliente.id)
    for (const espacio of snap.espacios) await ctx.producir('espacios', espacio.id)
    for (const obligacion of snap.obligaciones.filter((o) => o.proyectoId === proyectoId)) {
      await ctx.producir('obligaciones', obligacion.id)
    }
    for (const orden of snap.ordenesCompra) await ctx.producir('ordenes_compra', orden.id)
    return snap
  },
})

export const lecturasCotizador = definir({
  nombre: 'lecturas.cotizador',
  descripcion:
    'Datos de la pantalla del cotizador para una cotización (el id de la cotización es el id del proyecto, igual que en la ficha): proyecto, espacios, ítems, grupos de ítems, artefactos, acabados por espacio, contrato con sus hitos de pago, y los catálogos que usa el cotizador (clientes, parámetros, productos, acabados y proveedores). Los catálogos completos también se consultan con sus búsquedas, que devuelven menos datos. Registra cotización, espacios, ítems y grupos para usarlos en la ficha.',
  dominio: 'lecturas',
  tipo: 'lectura',
  permiso: 'cotizador:leer',
  superficies: ['chat', 'mcp'],
  produce: ['cotizaciones', 'espacios', 'items', 'grupos'],
  entrada: z.strictObject({ cotizacionId: z.uuid('El id de la cotización no es válido') }),
  salida: salidaSnapshot,
  ejecutar: async ({ cotizacionId }, ctx) => {
    const snap = await leerSnapshotCotizador(ctx.ex, cotizacionId)
    if (!snap.proyecto) throw new NoEncontrado(`No existe la cotización ${cotizacionId}`)
    await ctx.producir('cotizaciones', snap.proyecto.id)
    for (const espacio of snap.espacios) await ctx.producir('espacios', espacio.id)
    for (const item of snap.items) await ctx.producir('items', item.id)
    for (const grupo of snap.gruposItem) await ctx.producir('grupos', grupo.id)
    return snap
  },
})

export const lecturasCalidad = definir({
  nombre: 'lecturas.calidad',
  descripcion:
    'Snapshot de calidad de un proyecto, el mismo que lee la pantalla de calidad: proyecto, módulos, citaciones de calidad, verificaciones y reprocesos.',
  dominio: 'lecturas',
  tipo: 'lectura',
  permiso: 'produccion:leer',
  superficies: ['chat', 'mcp'],
  produce: ['proyectos'],
  entrada: z.strictObject({ proyectoId: z.uuid('El id del proyecto no es válido') }),
  salida: salidaSnapshot,
  ejecutar: async ({ proyectoId }, ctx) => {
    const snap = await leerSnapshotCalidad(ctx.ex, proyectoId)
    if (!snap.proyecto) throw new NoEncontrado(`No existe el proyecto ${proyectoId}`)
    await ctx.producir('proyectos', snap.proyecto.id)
    return snap
  },
})

export const lecturasDesarrollo = definir({
  nombre: 'lecturas.desarrollo',
  descripcion:
    'Snapshot de desarrollo de un proyecto, el mismo que lee la pantalla de desarrollo: proyecto, esquemas de proyecto, verificaciones y lista de materiales (BOM) de cada esquema.',
  dominio: 'lecturas',
  tipo: 'lectura',
  permiso: 'produccion:leer',
  superficies: ['chat', 'mcp'],
  produce: ['proyectos'],
  entrada: z.strictObject({ proyectoId: z.uuid('El id del proyecto no es válido') }),
  salida: salidaSnapshot,
  ejecutar: async ({ proyectoId }, ctx) => {
    const snap = await leerSnapshotDesarrollo(ctx.ex, proyectoId)
    if (!snap.proyecto) throw new NoEncontrado(`No existe el proyecto ${proyectoId}`)
    await ctx.producir('proyectos', snap.proyecto.id)
    return snap
  },
})

export const lecturasUsuarioActual = definir({
  nombre: 'lecturas.usuario_actual',
  descripcion:
    'Identidad del empleado con el que se conecta la IA: id, email, nombre y rol. Sirve para saber con qué permisos actúa.',
  dominio: 'lecturas',
  tipo: 'lectura',
  permiso: 'erp:acceso',
  superficies: ['chat', 'mcp'],
  entrada: z.strictObject({}),
  salida: z.object({
    id: z.string(),
    email: z.string(),
    nombre: z.string(),
    rol: z.string(),
  }),
  ejecutar: async (_entrada, ctx) => ({
    id: ctx.usuario.usuarioId,
    email: ctx.usuario.email,
    nombre: ctx.usuario.nombre,
    rol: ctx.usuario.rol,
  }),
})

export const OPERACIONES_LECTURAS_IA = [
  lecturasProyecto,
  lecturasCotizador,
  lecturasCalidad,
  lecturasDesarrollo,
  lecturasUsuarioActual,
] as const

export const DOMINIO_LECTURAS_IA = {
  nombre: 'Lecturas de pantalla',
  descripcion:
    'Las mismas lecturas que las pantallas del ERP usan para mostrar un proyecto, una cotización, calidad, desarrollo y la sesión actual. Solo lectura.',
}
