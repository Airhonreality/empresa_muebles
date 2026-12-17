'use server'
// Server Actions del cluster F5 que siguen en uso: pedidos web y garantía. Las de calidad, instalación y entrega
// salieron del producto (decisión del director).
// Porta 1:1 la lógica de lib/data/mock-store.ts. Ver plan_f10_migracion.md §3.1d.
import { eq, and, desc } from 'drizzle-orm'
import { db } from '@/lib/db/client'
import * as s from '@/lib/db/schema'
import { sanitizarUrlsFotos } from '@/lib/r2/sanitize'
import { sanitizarGuardadas } from '@/lib/imagen/persistencia'
import type { FotoRaw } from '@/lib/imagen/tipos'
import { dentroGarantiaContractual } from '@/lib/modules/garantia/gates'
import type { PedidoWeb, CasoGarantia, CitaGarantia } from '../contracts'
import { protegerAccion } from '@/lib/auth/accion'

/** Fotos de caso: acepta URLs u objetos con alt y pie; la URL pasa por la whitelist de R2. */
function fotosGuardadas(raw: unknown) {
  return sanitizarGuardadas(raw, (u) => sanitizarUrlsFotos([u])?.[0] ?? null)
}

export const crearPedidoWebAction = protegerAccion({ permiso: "comercial:escribir" }, async function crearPedidoWebAction(data: { clienteId: string; totalPedido: string }): Promise<PedidoWeb> {
  const [nuevo] = await db.insert(s.pedidosWeb).values({
    clienteId: data.clienteId, proyectoId: null, estado: 'nuevo', totalPedido: data.totalPedido,
  }).returning()
  return nuevo as unknown as PedidoWeb
});

export const actualizarEstadoPedidoWebAction = protegerAccion({ permiso: "comercial:escribir" }, async function actualizarEstadoPedidoWebAction(id: string, estado: string): Promise<PedidoWeb | null> {
  const [actualizado] = await db.update(s.pedidosWeb).set({ estado }).where(eq(s.pedidosWeb.id, id)).returning()
  return (actualizado as unknown as PedidoWeb) ?? null
});

export const engancharPedidoWebAction = protegerAccion({ permiso: "comercial:escribir" }, async function engancharPedidoWebAction(id: string, proyectoId: string): Promise<PedidoWeb | null> {
  if (!proyectoId) return null
  return db.transaction(async (tx) => {
    const [actual] = await tx.select().from(s.pedidosWeb).where(eq(s.pedidosWeb.id, id))
    if (!actual) return null
    if (actual.estado === 'enganchado') return actual as unknown as PedidoWeb
    const [actualizado] = await tx.update(s.pedidosWeb).set({ estado: 'enganchado', proyectoId }).where(eq(s.pedidosWeb.id, id)).returning()
    await tx.insert(s.ordenesTrabajo).values({
      proyectoId, pedidoWebId: id, tipo: 'produccion', estado: 'abierta', codigoOrden: `OT-${Date.now()}`,
    })
    return actualizado as unknown as PedidoWeb
  })
});

export const reportarCasoGarantiaAction = protegerAccion({ permiso: "garantia:escribir" }, async function reportarCasoGarantiaAction(data: { proyectoId: string; moduloId?: string | null; clienteId?: string | null; descripcion: string; fotos?: FotoRaw[] }): Promise<CasoGarantia | null> {
  return db.transaction(async (tx) => {
    const [proyecto] = await tx.select().from(s.proyectos).where(eq(s.proyectos.id, data.proyectoId))
    if (!proyecto || proyecto.estado !== 'entregado') return null
    const fotos = fotosGuardadas(data.fotos)
    if (fotos.length > 5) return null
    const historial = await tx.select().from(s.proyectosEstadosHistorial).where(and(
      eq(s.proyectosEstadosHistorial.proyectoId, data.proyectoId), eq(s.proyectosEstadosHistorial.estadoNuevo, 'entregado'),
    )).orderBy(desc(s.proyectosEstadosHistorial.createdAt)).limit(1)
    const fechaEntrega = historial[0]?.createdAt ?? proyecto.updatedAt
    const now = new Date().toISOString()
    const [nuevo] = await tx.insert(s.casosGarantia).values({
      proyectoId: data.proyectoId, moduloId: data.moduloId ?? null, clienteId: data.clienteId ?? proyecto.clienteId,
      descripcion: data.descripcion, fotos, estado: 'reportado',
      dentroGarantiaContractual: dentroGarantiaContractual(fechaEntrega, now, proyecto.garantiaAnios ?? 2),
      fechaReporte: now,
    }).returning()
    return nuevo as unknown as CasoGarantia
  })
});

export const diagnosticarCasoGarantiaAction = protegerAccion({ permiso: "garantia:escribir" }, async function diagnosticarCasoGarantiaAction(id: string, diagnostico: string): Promise<CasoGarantia | null> {
  if (diagnostico.trim().length === 0) return null
  const [actualizado] = await db.update(s.casosGarantia).set({ diagnostico, estado: 'diagnosticado', updatedAt: new Date().toISOString() }).where(eq(s.casosGarantia.id, id)).returning()
  return (actualizado as unknown as CasoGarantia) ?? null
});

export const crearOrdenReparacionAction = protegerAccion({ permiso: "garantia:escribir" }, async function crearOrdenReparacionAction(id: string): Promise<CasoGarantia | null> {
  return db.transaction(async (tx) => {
    const [caso] = await tx.select().from(s.casosGarantia).where(eq(s.casosGarantia.id, id))
    if (!caso) return null
    await tx.insert(s.ordenesTrabajo).values({ proyectoId: caso.proyectoId, tipo: 'garantia', estado: 'abierta', codigoOrden: `OT-${Date.now()}` })
    const [actualizado] = await tx.update(s.casosGarantia).set({ estado: 'en_reparacion', updatedAt: new Date().toISOString() }).where(eq(s.casosGarantia.id, id)).returning()
    return actualizado as unknown as CasoGarantia
  })
});

export const dispararReprocesoGarantiaAction = protegerAccion({ permiso: "garantia:escribir" }, async function dispararReprocesoGarantiaAction(id: string): Promise<CasoGarantia | null> {
  return db.transaction(async (tx) => {
    const [caso] = await tx.select().from(s.casosGarantia).where(eq(s.casosGarantia.id, id))
    if (!caso || !caso.dentroGarantiaContractual) return null
    await tx.insert(s.reprocesos).values({
      proyectoId: caso.proyectoId, origen: 'garantia', moduloId: caso.moduloId,
      granularidad: caso.moduloId ? 'modulo' : null, descripcion: caso.descripcion, estado: 'abierto',
    })
    const [actualizado] = await tx.update(s.casosGarantia).set({ estado: 'en_reparacion', updatedAt: new Date().toISOString() }).where(eq(s.casosGarantia.id, id)).returning()
    return actualizado as unknown as CasoGarantia
  })
});

export const resolverCasoGarantiaAction = protegerAccion({ permiso: "garantia:escribir" }, async function resolverCasoGarantiaAction(id: string, solucionAplicada: string): Promise<CasoGarantia | null> {
  if (solucionAplicada.trim().length === 0) return null
  const [actualizado] = await db.update(s.casosGarantia).set({ solucionAplicada, estado: 'resuelto', updatedAt: new Date().toISOString() }).where(eq(s.casosGarantia.id, id)).returning()
  return (actualizado as unknown as CasoGarantia) ?? null
});

export const cerrarCasoGarantiaAction = protegerAccion({ permiso: "garantia:escribir" }, async function cerrarCasoGarantiaAction(id: string): Promise<CasoGarantia | null> {
  const [actualizado] = await db.update(s.casosGarantia).set({ estado: 'cerrado', updatedAt: new Date().toISOString() }).where(eq(s.casosGarantia.id, id)).returning()
  return (actualizado as unknown as CasoGarantia) ?? null
});

export const agendarCitaGarantiaAction = protegerAccion({ permiso: "garantia:escribir" }, async function agendarCitaGarantiaAction(data: { casoId: string; proyectoId: string; fecha: string }): Promise<CitaGarantia> {
  const [nuevo] = await db.insert(s.citasGarantia).values(data).returning()
  return nuevo as unknown as CitaGarantia
});
