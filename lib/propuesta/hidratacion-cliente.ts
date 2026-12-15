// Hidratación de la propuesta pública (cliente, acabados y contenedores) desde la base por proyectoId.
// NO es una acción de servidor: solo la llaman Server Components (página pública y vista previa del ERP).
// Antes estaba en lib/data/actions/public.ts como acción pública, y devolvía datos de contacto del cliente
// a cualquiera que enviara un proyectoId (H-4). Ver tests/regresion/release-cero-deuda.md.
import { eq, inArray } from 'drizzle-orm'
import { z } from 'zod'
import { db } from '@/lib/db/client'
import * as s from '@/lib/db/schema'
import type { ContenedorDescriptivo } from '@/lib/data/contracts'
import type { HidratacionPropuesta } from '@/lib/propuesta/componer-propuesta-publica'
import type { CatalogoAcabado } from '@/lib/data/contracts'
import type { ClientePropuestaPublica, PropuestaPublicaData } from '@/lib/data/actions/public'
import { filtrarSnapshotPublico } from '@/lib/propuesta/snapshot-publico'
import {
  CLAVES_PARAMETROS_CONDICIONES,
  parametrosCondicionesDesdeFilas,
  resolverCondicionesComerciales,
  type AbonoCondiciones,
  type CondicionesComercialesPropuesta,
} from '@/lib/propuesta/condiciones-comerciales'

/**
 * t-167: hidrata `cliente` en un snapshot de propuesta ya construido. Se llama en el Server
 * Component, no dentro del snapshot, para que cubra los tres caminos (publicada, preview y
 * versión puntual) con una sola llamada.
 */
// Carga acabadosPorEspacio para los espacios dados. Funtea el builder (cambio 1, t-177) y la
// reparación al leer de hidratarClientePropuesta: una sola fuente de lógica para no duplicarla.
export async function cargarAcabadosPorEspacio(
  espacioVarianteIds: string[],
): Promise<PropuestaPublicaData['acabadosPorEspacio']> {
  const acabadosPorEspacio: PropuestaPublicaData['acabadosPorEspacio'] = {}
  if (espacioVarianteIds.length === 0) return acabadosPorEspacio

  const espacioAcabados = await db
    .select()
    .from(s.espacioVarianteAcabados)
    .where(inArray(s.espacioVarianteAcabados.espacioVarianteId, espacioVarianteIds))
  const acabadoIds = [...new Set(espacioAcabados.map((a) => a.acabadoId))]
  if (acabadoIds.length === 0) return acabadosPorEspacio
  const acabadoRows = await db
    .select()
    .from(s.catalogoAcabados)
    .where(inArray(s.catalogoAcabados.id, acabadoIds))
  const acabadoPorId: Record<string, CatalogoAcabado> = {}
  for (const a of acabadoRows) acabadoPorId[a.id] = a as unknown as CatalogoAcabado
  for (const enlace of espacioAcabados) {
    const acabado = acabadoPorId[enlace.acabadoId]
    if (!acabado) continue
    ;(acabadosPorEspacio[enlace.espacioVarianteId] ??= []).push({
      descripcionUso: enlace.descripcionUso,
      acabado,
    })
  }
  return acabadosPorEspacio
}

// D-N1-2 (evidencia G1) y DT-01: el filtro de campos internos y la conversión de tarifas a montos viven en
// lib/propuesta/snapshot-publico.ts (sin 'use server', para que el script de regeneración de DT-02 use lo mismo).
export function quitarCamposInternos(p: PropuestaPublicaData | null): PropuestaPublicaData | null {
  if (!p) return null
  return filtrarSnapshotPublico(p)
}

// G2: clienteId del proyecto tal como está en la base (no del objeto que llega del caller).
async function clienteIdDelProyectoEnBase(proyectoId: string): Promise<string | null> {
  const [fila] = await db
    .select({ clienteId: s.proyectos.clienteId })
    .from(s.proyectos)
    .where(eq(s.proyectos.id, proyectoId))
    .limit(1)
  return fila?.clienteId ?? null
}

// H-4 (decisión del director, opción 1): la hidratación recibe ÚNICAMENTE { proyectoId }. Lee de la
// base lo que el snapshot no debe congelar (cliente, acabados, contenedores descriptivos) y devuelve
// esos datos. La unión con el snapshot (incluido ?version=N) la hace componerPropuestaPublica.
const ENTRADA_HIDRATACION = z.object({ proyectoId: z.string().uuid() }).strict()

async function clienteDelProyectoEnBase(proyectoId: string): Promise<ClientePropuestaPublica | null> {
  const clienteId = await clienteIdDelProyectoEnBase(proyectoId)
  if (!clienteId) return null

  const [fila] = await db
    .select({
      nombre: s.clientes.nombre,
      documento: s.clientes.documento,
      telefono: s.clientes.telefono,
      email: s.clientes.email,
      domicilio: s.clientes.domicilio,
    })
    .from(s.clientes)
    .where(eq(s.clientes.id, clienteId))
    .limit(1)
  return fila ? { ...fila, documento: fila.documento ?? null, telefono: fila.telefono ?? null, email: fila.email ?? null, domicilio: fila.domicilio ?? null } : null
}

// Condiciones comerciales EN VIVO (contrato > proyecto > parámetros > código). Solo se usan para snapshots
// publicados antes de que la versión congelara su propio bloque `condiciones`; las versiones nuevas ya
// lo traen resuelto desde publicarPropuestaAction y no se recalculan (ver componerPropuestaPublica).
async function condicionesDelProyectoEnBase(proyectoId: string): Promise<CondicionesComercialesPropuesta> {
  const [proyecto] = await db
    .select({
      garantiaAnios: s.proyectos.garantiaAnios,
      diasEntregaEstimados: s.proyectos.diasEntregaEstimados,
      condicionesComerciales: s.proyectos.condicionesComerciales,
    })
    .from(s.proyectos)
    .where(eq(s.proyectos.id, proyectoId))
    .limit(1)
  const filasParametros = await db
    .select()
    .from(s.parametros)
    .where(inArray(s.parametros.clave, Object.values(CLAVES_PARAMETROS_CONDICIONES)))
  const [contrato] = await db
    .select({ id: s.contratos.id, garantiaAnios: s.contratos.garantiaAnios, plazoSemanas: s.contratos.plazoSemanas })
    .from(s.contratos)
    .where(eq(s.contratos.proyectoId, proyectoId))
    .limit(1)
  const abonos = contrato
    ? await db
        .select({ orden: s.hitosPago.orden, tipo: s.hitosPago.tipo, montoOPorcentaje: s.hitosPago.montoOPorcentaje, razon: s.hitosPago.razon })
        .from(s.hitosPago)
        .where(eq(s.hitosPago.contratoId, contrato.id))
    : []
  return resolverCondicionesComerciales(
    contrato ? { garantiaAnios: contrato.garantiaAnios ?? 0, plazoSemanas: contrato.plazoSemanas } : null,
    {
      garantiaAnios: proyecto?.garantiaAnios ?? 0,
      diasEntregaEstimados: proyecto?.diasEntregaEstimados ?? null,
      condiciones: proyecto?.condicionesComerciales ?? null,
    },
    abonos as AbonoCondiciones[],
    parametrosCondicionesDesdeFilas(filasParametros),
  )
}

async function hidratarPorProyecto(proyectoId: string): Promise<HidratacionPropuesta> {
  const cliente = await clienteDelProyectoEnBase(proyectoId)
  const condiciones = await condicionesDelProyectoEnBase(proyectoId)
  const espacioRows = await db
    .select({ id: s.espacioVariantes.id })
    .from(s.espacioVariantes)
    .where(eq(s.espacioVariantes.proyectoId, proyectoId))
  const espacioIds = espacioRows.map((e) => e.id)
  const grupoRows = espacioIds.length
    ? await db.select({ id: s.gruposItem.id }).from(s.gruposItem).where(inArray(s.gruposItem.espacioVarianteId, espacioIds))
    : []
  const grupoIds = grupoRows.map((g) => g.id)
  const [contenedoresEspacios, contenedoresGrupos, acabadosPorEspacio] = await Promise.all([
    espacioIds.length
      ? db.select().from(s.contenedoresDescriptivos).where(inArray(s.contenedoresDescriptivos.espacioVarianteId, espacioIds))
      : Promise.resolve([]),
    grupoIds.length
      ? db.select().from(s.contenedoresDescriptivos).where(inArray(s.contenedoresDescriptivos.grupoItemId, grupoIds))
      : Promise.resolve([]),
    cargarAcabadosPorEspacio(espacioIds),
  ])
  return {
    cliente,
    condiciones,
    acabadosPorEspacio,
    contenedoresEspacios: contenedoresEspacios as unknown as ContenedorDescriptivo[],
    contenedoresGrupos: contenedoresGrupos as unknown as ContenedorDescriptivo[],
  }
}

export async function hidratarClientePropuestaPorId(entrada: { proyectoId: string }): Promise<HidratacionPropuesta> {
  const { proyectoId } = ENTRADA_HIDRATACION.parse(entrada)
  return hidratarPorProyecto(proyectoId)
}
