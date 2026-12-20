// Propuesta pública en el servidor: snapshot en vivo, versiones insert-only y reglas de publicar/eliminar.
//
// Fuente ÚNICA de esta lógica. La usan las acciones del ERP (lib/data/actions/public.ts) y las operaciones MCP
// (lib/ops/entidades/propuestas-ia.ts), así la IA y el empleado publican y revisan exactamente lo mismo.
// NO es un módulo 'use server': nada de aquí queda expuesto como endpoint. Cada función recibe el ejecutor
// (base o transacción) y no abre transacciones propias: el llamador decide el alcance de la escritura.
import { desc, eq, inArray, and, sql } from 'drizzle-orm'
import type { db } from '@/lib/db/client'
import * as s from '@/lib/db/schema'
import type { Contrato, EspacioVariante, GrupoItem, HitoPago, ItemVariante, Proyecto, PropuestaVersion } from '@/lib/data/contracts'
import { aplicarContenedoresAEspacios, aplicarContenedoresAGrupos, normalizarDescripcion } from '@/lib/data/contenedores'
import type { CatalogoItemPublico, PropuestaPublicaData } from '@/lib/data/actions/public'
import { urlsDe } from '@/lib/imagen/persistencia'
import { publicarEspacio } from './publicar-espacio'
import { cargarAcabadosPorEspacio } from './hidratacion-cliente'
import { calcularManoObraPropuesta } from './mano-obra'
import {
  CLAVES_PARAMETROS_CONDICIONES,
  parametrosCondicionesDesdeFilas,
  resolverCondicionesComerciales,
  type AbonoCondiciones,
} from './condiciones-comerciales'
import { resolverTarifasPublicas } from './tarifas-publicas'
import { filtrarSnapshotPublico } from './snapshot-publico'

/** Ejecutor de consultas: la base o una transacción. */
export type EjecutorPropuesta = Pick<typeof db, 'select' | 'insert' | 'update' | 'delete'>

/**
 * Snapshot de la propuesta tal como se vería hoy (vista en vivo y base de "Publicar"). Lanza si una tarifa por
 * hora está mal formada: la propuesta no se publica con una tarifa inválida. Devuelve null si el proyecto no existe.
 */
export async function construirSnapshotPropuesta(ex: EjecutorPropuesta, proyectoId: string): Promise<PropuestaPublicaData | null> {
  // Ronda 1: queries independientes
  const [proyectoResult, espaciosResult, contratoRowResult, parametrosRowsResult] = await Promise.all([
    ex.select().from(s.proyectos).where(eq(s.proyectos.id, proyectoId)).limit(1),
    ex.select().from(s.espacioVariantes).where(eq(s.espacioVariantes.proyectoId, proyectoId)),
    ex.select().from(s.contratos).where(eq(s.contratos.proyectoId, proyectoId)).limit(1),
    ex.select().from(s.parametros).where(inArray(s.parametros.clave, ['valor_hora_desarrollador', 'valor_hora_carpintero', 'valor_hora_auxiliar', ...Object.values(CLAVES_PARAMETROS_CONDICIONES)])),
  ])

  const [proyecto] = proyectoResult
  if (!proyecto) return null

  const varianteIds = espaciosResult.map((e) => e.id)
  const [contratoRow] = contratoRowResult
  const parametrosRows = parametrosRowsResult

  // Ronda 2: queries que dependen de Ronda 1
  const [itemsResult, gruposItemResult, hitosResult, contenedoresResult] = await Promise.all([
    varianteIds.length
      ? ex.select().from(s.itemsVariante).where(and(inArray(s.itemsVariante.varianteId, varianteIds), eq(s.itemsVariante.anulado, false)))
      : Promise.resolve([]),
    varianteIds.length
      ? ex.select().from(s.gruposItem).where(inArray(s.gruposItem.espacioVarianteId, varianteIds))
      : Promise.resolve([]),
    contratoRow
      ? ex.select().from(s.hitosPago).where(eq(s.hitosPago.contratoId, contratoRow.id))
      : Promise.resolve([]),
    // 2026-10-29: descripción/fotos viven en contenedores_descriptivos. Sin esta proyección,
    // la propuesta pública (y sus snapshots publicados) sale sin descripción ni fotos.
    varianteIds.length
      ? ex.select().from(s.contenedoresDescriptivos).where(inArray(s.contenedoresDescriptivos.espacioVarianteId, varianteIds))
      : Promise.resolve([]),
  ])

  const items = itemsResult
  const hitos = hitosResult
  const espacios = aplicarContenedoresAEspacios(espaciosResult, contenedoresResult).map(publicarEspacio) as unknown as EspacioVariante[]

  // Descripción de grupos: comparten contenedores_descriptivos con los espacios, indexados
  // por grupoItemId. Sin esto, un grupo con descripción salía sin texto en la propuesta.
  const grupoIds = gruposItemResult.map((g) => g.id)
  const gruposContenedores = grupoIds.length
    ? await ex.select().from(s.contenedoresDescriptivos).where(inArray(s.contenedoresDescriptivos.grupoItemId, grupoIds))
    : []
  const gruposItem = aplicarContenedoresAGrupos(gruposItemResult, gruposContenedores).map((g) => ({
    ...g,
    descripcion: normalizarDescripcion(g.descripcion),
  })) as unknown as GrupoItem[]

  // Ronda 3: query de catálogo (depende de items de Ronda 2)
  const catalogoIds = [...new Set(items.map((it) => it.catalogoId).filter((id): id is string => Boolean(id)))]
  const catalogoRows = catalogoIds.length
    ? await ex.select().from(s.productosCatalogo).where(inArray(s.productosCatalogo.id, catalogoIds))
    : []

  // Ronda 3b: acabados de catálogo referenciados por los espacios (t-172) + mapa por espacio
  const acabadosPorEspacio = await cargarAcabadosPorEspacio(varianteIds)

  const catalogoPorId: Record<string, CatalogoItemPublico> = {}
  for (const c of catalogoRows) {
    catalogoPorId[c.id] = {
      descripcion: c.descripcion,
      unidadMedida: c.unidadMedida,
      imagenUrl: c.imagenUrl,
      galeriaImagenesUrl: urlsDe(c.galeriaImagenesUrl),
      sku: c.sku,
      camposPersonalizados: (c.camposPersonalizados as Array<{ clave: string; valor: string }> | null) ?? [],
    }
  }

  // Tarifas por hora: parámetro ausente => default legítimo; presente e inválido => error explícito
  // (la propuesta no se publica). Ver lib/propuesta/tarifas-publicas.ts.
  const filasTarifa: Record<string, { valorNumeric: string | null; valorTexto: string | null }> = {}
  for (const r of parametrosRows) filasTarifa[r.clave] = r
  const tarifas = resolverTarifasPublicas(filasTarifa)
  if (!tarifas.ok) {
    throw new Error(`Propuesta no publicable, tarifa por hora inválida: ${tarifas.errores.join('; ')}. Corríjala en el panel de Finanzas.`)
  }

  const manoObra = calcularManoObraPropuesta(espacios as unknown as EspacioVariante[], tarifas.tarifas)
  return {
    proyecto: proyecto as unknown as Proyecto,
    espacios: espacios as unknown as EspacioVariante[],
    items: items as unknown as ItemVariante[],
    catalogoPorId,
    contrato: (contratoRow as unknown as Contrato) ?? null,
    hitos: hitos as unknown as HitoPago[],
    acabadosPorEspacio,
    manoObra: manoObra.manoObra,
    manoObraPorVariante: manoObra.manoObraPorVariante,
    gruposItem: gruposItem as unknown as GrupoItem[],
    // Condiciones comerciales congeladas en la versión (garantía, plazo, abonos, textos). Se resuelven
    // UNA vez, aquí, con la jerarquía de lib/propuesta/condiciones-comerciales.ts. Las versiones
    // publicadas ya no cambian si después se edita el contrato o el proyecto.
    condiciones: resolverCondicionesComerciales(
      contratoRow ? { garantiaAnios: contratoRow.garantiaAnios ?? 0, plazoSemanas: contratoRow.plazoSemanas } : null,
      {
        garantiaAnios: proyecto.garantiaAnios ?? 0,
        diasEntregaEstimados: proyecto.diasEntregaEstimados ?? null,
        condiciones: proyecto.condicionesComerciales ?? null,
      },
      hitos as unknown as AbonoCondiciones[],
      parametrosCondicionesDesdeFilas(parametrosRows),
    ),
  }
}

// --- Propuestas versionadas (decisión axiomática 2026-09-10, Decisión 2 — cierra t-156) ---
// Insert-only, nunca update — ver comentario de lib/db/schema.ts sobre por qué esto NO repite
// el bug del legacy (snapshot_json mutable desincronizado entre sí).

/** Versión vigente (la de MAX(version)): la que muestra la página pública sin ?version=. */
export async function ultimaVersionPropuesta(ex: EjecutorPropuesta, proyectoId: string): Promise<PropuestaVersion | null> {
  const [row] = await ex
    .select()
    .from(s.propuestasVersiones)
    .where(eq(s.propuestasVersiones.proyectoId, proyectoId))
    .orderBy(desc(s.propuestasVersiones.version))
    .limit(1)
  return (row as unknown as PropuestaVersion) ?? null
}

/** Histórico completo de versiones de un proyecto, orden ascendente (v1, v2, v3...). Sin comprobación de acceso. */
export async function versionesPropuesta(ex: EjecutorPropuesta, proyectoId: string): Promise<PropuestaVersion[]> {
  const rows = await ex.select().from(s.propuestasVersiones).where(eq(s.propuestasVersiones.proyectoId, proyectoId))
  return (rows as unknown as PropuestaVersion[]).slice().sort((a, b) => a.version - b.version)
}

/** Número que tendrá la próxima versión (MAX+1, o 1 si no hay ninguna). */
export async function siguienteVersionPropuesta(ex: EjecutorPropuesta, proyectoId: string): Promise<number> {
  const [{ maxVersion }] = await ex
    .select({ maxVersion: sql<number | null>`max(${s.propuestasVersiones.version})` })
    .from(s.propuestasVersiones)
    .where(eq(s.propuestasVersiones.proyectoId, proyectoId))
  return (maxVersion ?? 0) + 1
}

/** Intento de eliminar la versión vigente. El mensaje y el código se conservan: la UI los muestra tal cual. */
export class VersionVigenteNoEliminableError extends Error {
  readonly codigo = 'VERSION_VIGENTE_NO_ELIMINABLE' as const
  constructor(version: number) {
    super(`No se puede eliminar la versión vigente (v${version}): es la más reciente publicada. Publica una versión nueva antes de retirar esta.`)
    this.name = 'VersionVigenteNoEliminableError'
  }
}

/**
 * Congela un snapshot nuevo como la siguiente versión. Reusa construirSnapshotPropuesta (el MISMO cálculo que la
 * vista en vivo) y filtra los campos internos antes de guardar. La numeración es MAX+1 dentro de `ex`.
 */
export async function publicarVersionPropuesta(
  ex: EjecutorPropuesta,
  entrada: { proyectoId: string; nombre?: string | null; publicadaPorId: string | null },
): Promise<PropuestaVersion> {
  const construido = await construirSnapshotPropuesta(ex, entrada.proyectoId)
  if (!construido) throw new Error(`No se pudo publicar: el proyecto ${entrada.proyectoId} no existe`)
  // DT-02: lo que se congela ya no lleva campos internos (el filtro se aplica también al leer).
  const snapshot = filtrarSnapshotPublico(construido)
  const version = await siguienteVersionPropuesta(ex, entrada.proyectoId)
  const [nueva] = await ex
    .insert(s.propuestasVersiones)
    .values({
      proyectoId: entrada.proyectoId,
      version,
      nombre: entrada.nombre?.trim() || null,
      snapshotJson: snapshot as unknown as Record<string, unknown>,
      publicadaPorId: entrada.publicadaPorId ?? null,
    })
    .returning()
  return nueva as unknown as PropuestaVersion
}

/**
 * Elimina una versión que NO sea la vigente (D7). La comprobación y el borrado van en el mismo `ex`: el llamador
 * debe envolverlo en una transacción para no retirar la vigente por una carrera.
 */
export async function eliminarVersionPropuesta(ex: EjecutorPropuesta, id: string): Promise<boolean> {
  const [fila] = await ex
    .select({ proyectoId: s.propuestasVersiones.proyectoId, version: s.propuestasVersiones.version })
    .from(s.propuestasVersiones)
    .where(eq(s.propuestasVersiones.id, id))
    .limit(1)
  if (!fila) return false
  const [{ maxVersion }] = await ex
    .select({ maxVersion: sql<number | null>`max(${s.propuestasVersiones.version})` })
    .from(s.propuestasVersiones)
    .where(eq(s.propuestasVersiones.proyectoId, fila.proyectoId))
  if (fila.version === maxVersion) throw new VersionVigenteNoEliminableError(fila.version)
  const eliminadas = await ex.delete(s.propuestasVersiones).where(eq(s.propuestasVersiones.id, id)).returning()
  return eliminadas.length > 0
}
