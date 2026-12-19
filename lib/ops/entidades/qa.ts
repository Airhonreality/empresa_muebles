// lib/ops/entidades/qa.ts
// Datos de prueba (QA) desde el MCP. Orden del Supervisor (2026-12-19): la IA genera pruebas en producción y las
// borra después con el mismo MCP. Reglas duras:
//   - Solo se borra lo que lleva la marca `QA-IA-` al inicio de su nombre (proyecto: nombre_proyecto; cliente: nombre).
//     La comprobación va en proponer Y en aplicar (dentro de la transacción), así que no depende de la propuesta.
//   - El borrado es una escritura con propuesta: se confirma con propuestas.confirmar, como cualquier otra escritura.
//   - El borrado pasa por esta función (AGENTS.md: nada de escribir tablas saltándose la entidad). Solo borra las
//     tablas que la cotización escribe: espacio_variantes, items_variante, proyectos_estados_historial y proyectos.
import { z } from 'zod'
import { and, eq, inArray, like } from 'drizzle-orm'
import * as s from '@/lib/db/schema'
import { definir } from '../definir'
import { ConflictoEstado, NoEncontrado } from '../errores'

/** Prefijo de todo dato creado para pruebas. Nunca se borra nada que no lo lleve. */
export const MARCA_QA = 'QA-IA-'

export function esMarcaQa(nombre: string | null | undefined): boolean {
  return typeof nombre === 'string' && nombre.startsWith(MARCA_QA)
}

const MENSAJE_NO_ES_PRUEBA = `Solo se borran datos de prueba: el nombre debe empezar por "${MARCA_QA}".`

/** Inventario de datos de prueba: proyectos y clientes cuyo nombre lleva la marca. Solo lectura. */
export const qaListar = definir({
  nombre: 'qa.listar',
  descripcion: `Lista los datos de prueba (QA) que existen: proyectos y clientes cuyo nombre empieza por "${MARCA_QA}". Sirve para encontrar qué borrar al terminar las pruebas.`,
  dominio: 'qa',
  tipo: 'lectura',
  permiso: 'cotizador:leer',
  superficies: ['chat', 'mcp'],
  produce: ['cotizaciones', 'clientes'],
  entrada: z.strictObject({}),
  salida: z.object({
    proyectos: z.array(z.object({ id: z.string(), codigo: z.string(), nombre: z.string(), estado: z.string() })),
    clientes: z.array(z.object({ id: z.string(), nombre: z.string() })),
  }),
  ejecutar: async (_entrada, ctx) => {
    const proyectos = await ctx.ex
      .select({ id: s.proyectos.id, codigo: s.proyectos.codigo, nombre: s.proyectos.nombreProyecto, estado: s.proyectos.estado })
      .from(s.proyectos)
      .where(like(s.proyectos.nombreProyecto, `${MARCA_QA}%`))
    const clientes = await ctx.ex
      .select({ id: s.clientes.id, nombre: s.clientes.nombre })
      .from(s.clientes)
      .where(like(s.clientes.nombre, `${MARCA_QA}%`))
    for (const p of proyectos) await ctx.producir('cotizaciones', p.id)
    for (const c of clientes) await ctx.producir('clientes', c.id)
    return { proyectos, clientes }
  },
})

/** Borra un proyecto de prueba con sus espacios e ítems. Escritura: propuesta → propuestas.confirmar. */
export const qaCotizacionBorrar = definir({
  nombre: 'qa.cotizacion_borrar',
  descripcion: `Borra una cotización de PRUEBA (nombre que empieza por "${MARCA_QA}") con sus espacios e ítems. Requiere confirmación (propuestas.confirmar). Nunca borra datos reales.`,
  dominio: 'qa',
  tipo: 'escritura',
  permiso: 'cotizador:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['cotizaciones'],
  entrada: z.strictObject({ cotizacionId: z.uuid('El id de la cotización no es válido') }),
  salida: z.object({ cotizacionId: z.string(), codigo: z.string(), espaciosBorrados: z.number(), itemsBorrados: z.number() }),
  proponer: async ({ cotizacionId: proyectoId }, ctx) => {
    const [p] = await ctx.ex
      .select({ codigo: s.proyectos.codigo, nombre: s.proyectos.nombreProyecto })
      .from(s.proyectos)
      .where(eq(s.proyectos.id, proyectoId))
    if (!p) throw new NoEncontrado('No existe ese proyecto.')
    if (!esMarcaQa(p.nombre)) throw new ConflictoEstado(MENSAJE_NO_ES_PRUEBA)
    const espacios = await ctx.ex.select({ id: s.espacioVariantes.id }).from(s.espacioVariantes).where(eq(s.espacioVariantes.proyectoId, proyectoId))
    const ids = espacios.map((e) => e.id)
    const items = ids.length ? await ctx.ex.select({ id: s.itemsVariante.id }).from(s.itemsVariante).where(inArray(s.itemsVariante.varianteId, ids)) : []
    return {
      resumen: `Borrar la cotización de prueba ${p.codigo} ("${p.nombre}"): ${espacios.length} espacio(s), ${items.length} ítem(s).`,
      payload: { cotizacionId: proyectoId },
    }
  },
  aplicar: async (payload, tx) => {
    const { cotizacionId: proyectoId } = payload as { cotizacionId: string }
    const [p] = await tx.select({ codigo: s.proyectos.codigo, nombre: s.proyectos.nombreProyecto }).from(s.proyectos).where(eq(s.proyectos.id, proyectoId))
    if (!p) throw new NoEncontrado('El proyecto ya no existe.')
    if (!esMarcaQa(p.nombre)) throw new ConflictoEstado(MENSAJE_NO_ES_PRUEBA)
    const espacios = await tx.select({ id: s.espacioVariantes.id }).from(s.espacioVariantes).where(eq(s.espacioVariantes.proyectoId, proyectoId))
    const ids = espacios.map((e) => e.id)
    let itemsBorrados = 0
    if (ids.length) {
      const borrados = await tx.delete(s.itemsVariante).where(inArray(s.itemsVariante.varianteId, ids)).returning({ id: s.itemsVariante.id })
      itemsBorrados = borrados.length
      await tx.delete(s.espacioVariantes).where(eq(s.espacioVariantes.proyectoId, proyectoId))
    }
    await tx.delete(s.proyectosEstadosHistorial).where(eq(s.proyectosEstadosHistorial.proyectoId, proyectoId))
    await tx.delete(s.proyectos).where(and(eq(s.proyectos.id, proyectoId), like(s.proyectos.nombreProyecto, `${MARCA_QA}%`)))
    return { cotizacionId: proyectoId, codigo: p.codigo, espaciosBorrados: espacios.length, itemsBorrados }
  },
})

/** Borra un cliente de prueba. Si tiene proyectos (de cualquier tipo), no se borra. */
export const qaClienteBorrar = definir({
  nombre: 'qa.cliente_borrar',
  descripcion: `Borra un cliente de PRUEBA (nombre que empieza por "${MARCA_QA}") que no tenga proyectos. Requiere confirmación (propuestas.confirmar).`,
  dominio: 'qa',
  tipo: 'escritura',
  permiso: 'clientes:escribir',
  superficies: ['chat', 'mcp'],
  consume: ['clientes'],
  entrada: z.strictObject({ clienteId: z.uuid('El id del cliente no es válido') }),
  salida: z.object({ clienteId: z.string(), nombre: z.string() }),
  proponer: async ({ clienteId }, ctx) => {
    const [c] = await ctx.ex.select({ nombre: s.clientes.nombre }).from(s.clientes).where(eq(s.clientes.id, clienteId))
    if (!c) throw new NoEncontrado('No existe ese cliente.')
    if (!esMarcaQa(c.nombre)) throw new ConflictoEstado(MENSAJE_NO_ES_PRUEBA)
    const proyectos = await ctx.ex.select({ id: s.proyectos.id }).from(s.proyectos).where(eq(s.proyectos.clienteId, clienteId))
    if (proyectos.length) throw new ConflictoEstado(`El cliente de prueba tiene ${proyectos.length} proyecto(s). Bórralos primero con qa.cotizacion_borrar.`)
    return { resumen: `Borrar el cliente de prueba "${c.nombre}".`, payload: { clienteId } }
  },
  aplicar: async (payload, tx) => {
    const { clienteId } = payload as { clienteId: string }
    const [c] = await tx.select({ nombre: s.clientes.nombre }).from(s.clientes).where(eq(s.clientes.id, clienteId))
    if (!c) throw new NoEncontrado('El cliente ya no existe.')
    if (!esMarcaQa(c.nombre)) throw new ConflictoEstado(MENSAJE_NO_ES_PRUEBA)
    const proyectos = await tx.select({ id: s.proyectos.id }).from(s.proyectos).where(eq(s.proyectos.clienteId, clienteId))
    if (proyectos.length) throw new ConflictoEstado('El cliente de prueba ya tiene proyectos; no se borra.')
    await tx.delete(s.clientes).where(and(eq(s.clientes.id, clienteId), like(s.clientes.nombre, `${MARCA_QA}%`)))
    return { clienteId, nombre: c.nombre }
  },
})
