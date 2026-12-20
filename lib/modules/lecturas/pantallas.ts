// lib/modules/lecturas/pantallas.ts
// Lecturas de pantalla del ERP (snapshots de proyecto, cotizador, calidad y desarrollo) como funciones que reciben el
// ejecutor. Las usan las server actions de lib/data/actions/lecturas-*.ts (con `db`) y las operaciones MCP de
// lib/ops/entidades/lecturas-ia.ts (con el ejecutor del núcleo): la IA lee exactamente lo que lee la pantalla.
// Solo lectura: ninguna función de este archivo escribe.
import { eq, inArray } from 'drizzle-orm'
import * as s from '@/lib/db/schema'
import type { Ejecutor } from '@/lib/ops/repositorio'
import { PROYECTO_VACIO, type ProyectoSnapshot } from '@/lib/data/queries/proyecto-types'
import type { CalidadSnapshot, DesarrolloSnapshot } from '@/lib/data/queries/proyecto-detalle-types'
import type { CotizadorSnapshot } from '@/lib/data/queries/types'
import { aplicarContenedoresAEspacios } from '@/lib/data/contenedores'
import { num, numOrNull } from '@/lib/data/actions/mappers'

/** Snapshot del proyecto para la pantalla de proyecto. Id inexistente: PROYECTO_VACIO (con proyecto: null). */
export async function leerSnapshotProyecto(ex: Ejecutor, proyectoId: string): Promise<ProyectoSnapshot> {
  const [proyecto] = await ex.select().from(s.proyectos).where(eq(s.proyectos.id, proyectoId))
  if (!proyecto) return PROYECTO_VACIO

  const [cliente] = proyecto.clienteId
    ? await ex.select().from(s.clientes).where(eq(s.clientes.id, proyecto.clienteId))
    : []

  const [
    espacios,
    modulos,
    cronogramas,
    desfases,
    verificaciones,
    recepciones,
    citaciones,
    reprocesos,
    instalaciones,
    actas,
    obligaciones,
    ordenesCompra,
    notas,
    catalogo,
    cuentas,
    checks,
    novedades,
    comunicaciones,
    documentos,
  ] = await Promise.all([
    ex.select().from(s.espacioVariantes).where(eq(s.espacioVariantes.proyectoId, proyectoId)),
    ex.select().from(s.modulos).where(eq(s.modulos.proyectoId, proyectoId)),
    ex.select().from(s.cronogramas).where(eq(s.cronogramas.proyectoId, proyectoId)),
    ex.select().from(s.desfasesCronograma).where(eq(s.desfasesCronograma.proyectoId, proyectoId)),
    ex.select().from(s.verificaciones).where(eq(s.verificaciones.proyectoId, proyectoId)),
    ex.select().from(s.recepcionesMaterial).where(eq(s.recepcionesMaterial.proyectoId, proyectoId)),
    ex.select().from(s.citacionesCalidad).where(eq(s.citacionesCalidad.proyectoId, proyectoId)),
    ex.select().from(s.reprocesos).where(eq(s.reprocesos.proyectoId, proyectoId)),
    ex.select().from(s.instalaciones).where(eq(s.instalaciones.proyectoId, proyectoId)),
    ex.select().from(s.actasEntrega).where(eq(s.actasEntrega.proyectoId, proyectoId)),
    ex.select().from(s.obligacionesPendientes),
    ex.select().from(s.ordenesCompra).where(eq(s.ordenesCompra.proyectoId, proyectoId)),
    ex.select().from(s.notasReunion).where(eq(s.notasReunion.proyectoId, proyectoId)),
    ex.select().from(s.productosCatalogo),
    ex.select().from(s.cuentasFinancieras),
    ex.select().from(s.checksProduccion).where(eq(s.checksProduccion.proyectoId, proyectoId)),
    ex.select().from(s.novedadesCriticas).where(eq(s.novedadesCriticas.proyectoId, proyectoId)),
    ex.select().from(s.comunicacionesProgreso).where(eq(s.comunicacionesProgreso.proyectoId, proyectoId)),
    ex.select().from(s.documentosProyecto).where(eq(s.documentosProyecto.proyectoId, proyectoId)),
  ])

  const espacioIds = espacios.map((e) => e.id)
  const moduloIds = modulos.map((m) => m.id)
  const cronogramaId = cronogramas[0]?.id

  const [items, artefactos, cronogramaEtapas, modulosArtefactos] = await Promise.all([
    espacioIds.length
      ? ex.select().from(s.itemsVariante).where(inArray(s.itemsVariante.varianteId, espacioIds))
      : [],
    espacioIds.length
      ? ex.select().from(s.espaciosArtefactos).where(inArray(s.espaciosArtefactos.espacioVarianteId, espacioIds))
      : [],
    cronogramaId
      ? ex.select().from(s.cronogramaEtapas).where(eq(s.cronogramaEtapas.cronogramaId, cronogramaId))
      : [],
    moduloIds.length
      ? ex.select().from(s.modulosArtefactos).where(inArray(s.modulosArtefactos.moduloId, moduloIds))
      : [],
  ])

  return {
    proyecto: proyecto as unknown as ProyectoSnapshot['proyecto'],
    cliente: (cliente as unknown as ProyectoSnapshot['cliente']) ?? null,
    espacios: espacios as unknown as ProyectoSnapshot['espacios'],
    items: items as unknown as ProyectoSnapshot['items'],
    artefactos: artefactos as unknown as ProyectoSnapshot['artefactos'],
    modulos: modulos as unknown as ProyectoSnapshot['modulos'],
    cronograma: (cronogramas[0] as unknown as ProyectoSnapshot['cronograma']) ?? null,
    cronogramaEtapas: cronogramaEtapas as unknown as ProyectoSnapshot['cronogramaEtapas'],
    desfases: desfases as unknown as ProyectoSnapshot['desfases'],
    verificaciones: verificaciones as unknown as ProyectoSnapshot['verificaciones'],
    recepciones: recepciones as unknown as ProyectoSnapshot['recepciones'],
    citaciones: citaciones as unknown as ProyectoSnapshot['citaciones'],
    reprocesos: reprocesos as unknown as ProyectoSnapshot['reprocesos'],
    instalaciones: instalaciones as unknown as ProyectoSnapshot['instalaciones'],
    acta: (actas[0] as unknown as ProyectoSnapshot['acta']) ?? null,
    obligaciones: obligaciones as unknown as ProyectoSnapshot['obligaciones'],
    ordenesCompra: ordenesCompra as unknown as ProyectoSnapshot['ordenesCompra'],
    notas: notas as unknown as ProyectoSnapshot['notas'],
    modulosArtefactos: modulosArtefactos as unknown as ProyectoSnapshot['modulosArtefactos'],
    catalogo: catalogo as unknown as ProyectoSnapshot['catalogo'],
    cuentas: cuentas as unknown as ProyectoSnapshot['cuentas'],
    checks: checks.map((c) => ({
      ...c,
      ratioInsumos: num(c.ratioInsumos),
      ratioPagos: num(c.ratioPagos),
      ratioProduccion: num(c.ratioProduccion),
      comisionesReducidasPct: numOrNull(c.comisionesReducidasPct),
    })) as unknown as ProyectoSnapshot['checks'],
    novedades: novedades as unknown as ProyectoSnapshot['novedades'],
    comunicaciones: comunicaciones as unknown as ProyectoSnapshot['comunicaciones'],
    documentos: documentos as unknown as ProyectoSnapshot['documentos'],
  }
}

/** Snapshot de calidad de un proyecto (pantalla de calidad). Id inexistente: proyecto: null y listas vacías. */
export async function leerSnapshotCalidad(ex: Ejecutor, proyectoId: string): Promise<CalidadSnapshot> {
  const [proyecto, citaciones, modulos, verificaciones, reprocesos] = await Promise.all([
    ex.select().from(s.proyectos).where(eq(s.proyectos.id, proyectoId)),
    ex.select().from(s.citacionesCalidad).where(eq(s.citacionesCalidad.proyectoId, proyectoId)),
    ex.select().from(s.modulos).where(eq(s.modulos.proyectoId, proyectoId)),
    ex.select().from(s.verificaciones).where(eq(s.verificaciones.proyectoId, proyectoId)),
    ex.select().from(s.reprocesos).where(eq(s.reprocesos.proyectoId, proyectoId)),
  ])
  return {
    proyecto: (proyecto[0] ?? null) as unknown as CalidadSnapshot['proyecto'],
    citaciones: citaciones as unknown as CalidadSnapshot['citaciones'],
    modulos: modulos as unknown as CalidadSnapshot['modulos'],
    verificaciones: verificaciones as unknown as CalidadSnapshot['verificaciones'],
    reprocesos: reprocesos as unknown as CalidadSnapshot['reprocesos'],
  }
}

/** Snapshot de desarrollo de un proyecto (esquemas, verificaciones y BOM). Id inexistente: proyecto: null. */
export async function leerSnapshotDesarrollo(ex: Ejecutor, proyectoId: string): Promise<DesarrolloSnapshot> {
  const [proyecto, schemas, verificaciones] = await Promise.all([
    ex.select().from(s.proyectos).where(eq(s.proyectos.id, proyectoId)),
    ex.select().from(s.schemasProyecto).where(eq(s.schemasProyecto.proyectoId, proyectoId)),
    ex.select().from(s.verificaciones).where(eq(s.verificaciones.proyectoId, proyectoId)),
  ])
  const schemaIds = schemas.map((sc) => sc.id)
  const bom = schemaIds.length
    ? await ex.select().from(s.bomMaterial).where(inArray(s.bomMaterial.schemaId, schemaIds))
    : []
  return {
    proyecto: (proyecto[0] ?? null) as unknown as DesarrolloSnapshot['proyecto'],
    schemas: schemas as unknown as DesarrolloSnapshot['schemas'],
    verificaciones: verificaciones as unknown as DesarrolloSnapshot['verificaciones'],
    bom: bom as unknown as DesarrolloSnapshot['bom'],
  }
}

/**
 * Datos de la pantalla del cotizador para una cotización (el id de la cotización es el id del proyecto).
 * Id inexistente: proyecto: null y listas vacías, igual que la pantalla.
 */
export async function leerSnapshotCotizador(ex: Ejecutor, proyectoId: string): Promise<CotizadorSnapshot> {
  const [proyecto] = await ex.select().from(s.proyectos).where(eq(s.proyectos.id, proyectoId))
  if (!proyecto) {
    return {
      proyecto: null, clientes: [], parametros: [], espacios: [], items: [],
      artefactos: [], catalogo: [], catalogoAcabados: [], proveedores: [], contrato: null, hitos: [],
      gruposItem: [], espacioVarianteAcabados: [],
    }
  }

  const [espacios, contratosRows, catalogo, parametros, clientes, catalogoAcabados, proveedores] = await Promise.all([
    ex.select().from(s.espacioVariantes).where(eq(s.espacioVariantes.proyectoId, proyectoId)).orderBy(s.espacioVariantes.orden),
    ex.select().from(s.contratos).where(eq(s.contratos.proyectoId, proyectoId)),
    ex.select().from(s.productosCatalogo),
    ex.select().from(s.parametros),
    ex.select().from(s.clientes),
    ex.select().from(s.catalogoAcabados),
    ex.select().from(s.proveedores),
  ])
  const contrato = contratosRows[0] ?? null

  // Escope de los hijos por los ids de este proyecto — nunca un select global.
  const espacioIds = espacios.map((e) => e.id)
  const [items, artefactos, hitos, gruposItem, espacioVarianteAcabados, contenedores] = await Promise.all([
    espacioIds.length
      ? ex.select().from(s.itemsVariante).where(inArray(s.itemsVariante.varianteId, espacioIds)).orderBy(s.itemsVariante.createdAt)
      : [],
    espacioIds.length
      ? ex.select().from(s.espaciosArtefactos).where(inArray(s.espaciosArtefactos.espacioVarianteId, espacioIds))
      : [],
    contrato ? ex.select().from(s.hitosPago).where(eq(s.hitosPago.contratoId, contrato.id)) : [],
    // t-157 (2026-09-10): grupos de ítems de cotización, escopados a los espacios de este proyecto.
    espacioIds.length
      ? ex.select().from(s.gruposItem).where(inArray(s.gruposItem.espacioVarianteId, espacioIds))
      : [],
    // t-172 (2026-09-30): acabados asociados a cada espacio, escopados a los espacios de este proyecto.
    espacioIds.length
      ? ex.select().from(s.espacioVarianteAcabados).where(inArray(s.espacioVarianteAcabados.espacioVarianteId, espacioIds))
      : [],
    // 2026-10-29 (Fase 2): descripción/fotos viven en contenedores_descriptivos. Se leen acá y se
    // proyectan sobre cada espacio para no romper a todos los consumidores que usan
    // espacio.descripcion / espacio.fotos* (cotizador, propuesta, contrato, presentación).
    espacioIds.length
      ? ex.select().from(s.contenedoresDescriptivos).where(inArray(s.contenedoresDescriptivos.espacioVarianteId, espacioIds))
      : [],
  ])

  return {
    proyecto: proyecto as unknown as CotizadorSnapshot['proyecto'],
    clientes: clientes as unknown as CotizadorSnapshot['clientes'],
    parametros: parametros as unknown as CotizadorSnapshot['parametros'],
    espacios: aplicarContenedoresAEspacios(espacios, contenedores) as unknown as CotizadorSnapshot['espacios'],
    items: items as unknown as CotizadorSnapshot['items'],
    artefactos: artefactos as unknown as CotizadorSnapshot['artefactos'],
    catalogo: catalogo as unknown as CotizadorSnapshot['catalogo'],
    catalogoAcabados: catalogoAcabados as unknown as CotizadorSnapshot['catalogoAcabados'],
    proveedores: proveedores as unknown as CotizadorSnapshot['proveedores'],
    contrato: contrato as unknown as CotizadorSnapshot['contrato'],
    hitos: hitos as unknown as CotizadorSnapshot['hitos'],
    gruposItem: gruposItem as unknown as CotizadorSnapshot['gruposItem'],
    espacioVarianteAcabados: espacioVarianteAcabados as unknown as CotizadorSnapshot['espacioVarianteAcabados'],
  }
}
