'use server'
// Server Actions de lectura escopada para el sitio público y el portal cliente.
// Fix de arquitectura (auditoría 2026-08-15, arnes/lineas/demanda/auditoria_prelanzamiento_seo_20260815.md):
// antes, estas páginas leían de useDataStore()/<DataStoreProvider>, cuyo snapshot (hidratado en
// el layout raíz) contenía TODAS las tablas del ERP sin proyección — cualquier página pública
// filtraba client-side sobre datos de TODOS los clientes/proyectos, ya presentes en el HTML/RSC
// payload. Acá cada función trae por SQL solo lo que la página necesita. Mismo patrón dual
// DATA_IMPL ya establecido en lib/data/actions/portafolio.ts.
import { eq, and, or, inArray, desc, sql } from 'drizzle-orm'
import { db } from '@/lib/db/client'
import * as s from '@/lib/db/schema'
import { aplicarContenedoresAEspacios, aplicarContenedoresAGrupos, normalizarDescripcion } from '@/lib/data/contenedores'
import { publicarEspacio } from '@/lib/propuesta/publicar-espacio'
import { calcularManoObraPropuesta, type MontosManoObra } from '@/lib/propuesta/mano-obra'
import { filtrarSnapshotPublico } from '@/lib/propuesta/snapshot-publico'
import type {
  Portafolio, ProductoTienda, CatalogoAcabado, AcabadoMuestra,
  Proyecto, EspacioVariante, ItemVariante, Contrato, HitoPago,
  ObligacionPendiente, MovimientoFinanciero, ComunicacionProgreso,
  Instalacion, ActaEntrega, CasoGarantia, Modulo, Cliente,
  Testimonio, AtributoTecnico, PropuestaVersion, GrupoItem,
} from '../contracts'
import { z } from 'zod'
import type { ContenedorDescriptivo } from '../contracts'
import type { HidratacionPropuesta } from '@/lib/propuesta/componer-propuesta-publica'
import { protegerAccion } from '@/lib/auth/accion'

export interface FotoGaleriaEspacio {
  url: string
  alt: string
  esRender: boolean
}

const DATA_IMPL = () => process.env.DATA_IMPL ?? 'mock'

// --- Marketing (sin PII, sin datos financieros) ---

// H-1 (DT-10): la lista pública no lleva proyectoId. Es el secreto que abre la propuesta
// (obtenerPropuestaPublicaAction), así que exponerlo en una lista pública da acceso a la propuesta.
export type PortafolioPublico = Omit<Portafolio, 'proyectoId'>

// H-2 (DT-10): de testimonio salen clienteId y proyectoId. El enlace a la obra relacionada se
// resuelve aquí en el servidor (slugPortafolio, un slug público) en vez de cruzar ids en la página.
export type TestimonioPublico = Omit<Testimonio, 'clienteId' | 'proyectoId'> & { slugPortafolio: string | null }

function proyeccionPortafolioPublico(p: Portafolio): PortafolioPublico {
  const copia: Partial<Portafolio> = { ...p }
  delete copia.proyectoId
  return copia as PortafolioPublico
}

// Portafolio publicado en el orden de la lista pública (destacados primero, luego `orden`).
// Helper interno: no es acción, así que no sale por la superficie pública.
async function portafolioPublicadoOrdenado(): Promise<Portafolio[]> {
  if (DATA_IMPL() === 'drizzle') {
    const rows = await db.select().from(s.portafolio).where(eq(s.portafolio.publicado, true))
    return (rows as unknown as Portafolio[])
      .slice()
      .sort((a, b) => (a.destacado === b.destacado ? a.orden - b.orden : (a.destacado ? -1 : 1)))
  }
  const { getDataStore } = await import('@/lib/data/store')
  return getDataStore().portafolio.publicados()
}

export const listarPortafolioPublicadosAction = protegerAccion({ publica: true, motivo: "Sitio público: portafolio publicado (sin PII ni proyectoId)." }, async function listarPortafolioPublicadosAction(): Promise<PortafolioPublico[]> {
  return (await portafolioPublicadoOrdenado()).map(proyeccionPortafolioPublico)
});

// Testimonios publicados (Home, D-01-9). Escopado y sin PII financiera: solo los campos que ya
// expone el sitio (contenido, nombreAutor, barrio, tipoProyecto, rating, fuente, urlFuente).
// Sin clienteId ni proyectoId (H-2): el enlace a la obra viene como slugPortafolio.
export const listarTestimoniosPublicadosAction = protegerAccion({ publica: true, motivo: "Sitio público: testimonios publicados (sin clienteId ni proyectoId)." }, async function listarTestimoniosPublicadosAction(): Promise<TestimonioPublico[]> {
  let testimonios: Testimonio[]
  if (DATA_IMPL() === 'drizzle') {
    const rows = await db.select().from(s.testimonios).where(eq(s.testimonios.publicado, true))
    testimonios = rows as unknown as Testimonio[]
  } else {
    const { getDataStore } = await import('@/lib/data/store')
    testimonios = getDataStore().testimonios.publicados()
  }
  // Primera obra publicada (en orden de lista) de cada proyecto, igual que el cruce anterior en la página.
  const slugPorProyecto = new Map<string, string>()
  for (const p of await portafolioPublicadoOrdenado()) {
    if (p.proyectoId && !slugPorProyecto.has(p.proyectoId)) slugPorProyecto.set(p.proyectoId, p.slug)
  }
  return testimonios.map((t) => {
    const copia: Partial<Testimonio> = { ...t }
    delete copia.clienteId
    delete copia.proyectoId
    return { ...(copia as Omit<Testimonio, 'clienteId' | 'proyectoId'>), slugPortafolio: t.proyectoId ? (slugPorProyecto.get(t.proyectoId) ?? null) : null }
  })
});

// F-09 (2026-08-17): galería por tipo de espacio para las landings públicas — junta las fotos
// publicadas de Portafolio con ese tipo y las imágenes cargadas en /erp/portafolio/renders,
// sin distinción visible entre unas y otras (Javier las administra libremente desde el ERP).
export const obtenerGaleriaEspacioAction = protegerAccion({ publica: true, motivo: "Landings públicas de tipo de espacio (fotos publicadas)." }, async function obtenerGaleriaEspacioAction(tipoEspacio: string): Promise<FotoGaleriaEspacio[]> {
  const fotos: FotoGaleriaEspacio[] = []

  if (DATA_IMPL() === 'drizzle') {
    // Herencia real (estado.md 2026-08-17): el tipo de espacio se toma de espacio_variantes.tipoEspacio
    // vía espacioVarianteId, NO de portafolio.categoriaEspacio (campo con datos sucios históricos:
    // "Residencial", "Cocina y Zona Social", etc.). Se acepta además categoriaEspacio === tipoEspacio
    // por si algún registro aún no tiene el FK poblado.
    const proyectosPublicados = await db.select()
      .from(s.portafolio)
      .leftJoin(s.espacioVariantes, eq(s.portafolio.espacioVarianteId, s.espacioVariantes.id))
      .where(and(
        eq(s.portafolio.publicado, true),
        or(eq(s.espacioVariantes.tipoEspacio, tipoEspacio), eq(s.portafolio.categoriaEspacio, tipoEspacio)),
      ))
    // Agrupamos las fotos por proyecto para intercalarlas (round-robin) después,
    // garantizando que al menos una foto de cada proyecto asociado aparezca en la muestra.
    const fotosPorProyecto: FotoGaleriaEspacio[][] = []
    for (const row of proyectosPublicados) {
      const p = row.portafolio
      const galeria = ((p.galeriaPortafolioUrl as string[] | null) ?? [])
      const urls = galeria.length > 0 ? galeria : (p.imagenPortafolioUrl ? [p.imagenPortafolioUrl] : [])
      if (urls.length > 0) fotosPorProyecto.push(urls.map((url) => ({ url, alt: p.titulo, esRender: false })))
    }
    // Intercalado round-robin: reparte una foto de cada proyecto por vuelta hasta agotarlas.
    const colas = fotosPorProyecto.filter((g) => g.length > 0)
    let vuelta = 0
    while (colas.some((g) => g.length > 0)) {
      const g = colas[vuelta % colas.length]
      if (g.length > 0) fotos.push(g.shift()!)
      vuelta++
    }

    const renders = await db.select().from(s.rendersConceptuales)
      .where(and(eq(s.rendersConceptuales.tipoEspacio, tipoEspacio), eq(s.rendersConceptuales.visible, true)))
    renders
      .slice()
      .sort((a, b) => a.orden - b.orden)
      .forEach((r) => fotos.push({ url: r.imagenUrl, alt: r.titulo ?? '', esRender: true }))
    return fotos
  }

  const { getDataStore } = await import('@/lib/data/store')
  const store = getDataStore()
  const fotosPorProyectoMock: FotoGaleriaEspacio[][] = []
  store.portafolio.publicados()
    .filter((p) => p.categoriaEspacio === tipoEspacio)
    .forEach((p) => {
      const urls = p.galeriaPortafolioUrl.length > 0 ? p.galeriaPortafolioUrl : (p.imagenPortafolioUrl ? [p.imagenPortafolioUrl] : [])
      if (urls.length > 0) fotosPorProyectoMock.push(urls.map((url) => ({ url, alt: p.titulo, esRender: false })))
    })
  const colasMock = fotosPorProyectoMock.filter((g) => g.length > 0)
  let vueltaMock = 0
  while (colasMock.some((g) => g.length > 0)) {
    const g = colasMock[vueltaMock % colasMock.length]
    if (g.length > 0) fotos.push(g.shift()!)
    vueltaMock++
  }
  store.renderesConceptuales.porTipoEspacio(tipoEspacio)
    .forEach((r) => fotos.push({ url: r.imagenUrl, alt: r.titulo ?? '', esRender: true }))
  return fotos
});

// Tarjetas del slider "Validación Técnica" de la landing de un tipo de espacio (2026-08-25,
// reemplaza el objeto estático ATRIBUTOS_ESPACIOS que vivía en lib/data/espacios-atributos.ts).
// Solo visible=true, ordenadas por `orden` — el componente las agrupa de a 4 por folio.
export const obtenerAtributosTecnicosAction = protegerAccion({ publica: true, motivo: "Landings públicas: atributos técnicos visibles." }, async function obtenerAtributosTecnicosAction(tipoEspacio: string): Promise<AtributoTecnico[]> {
  if (DATA_IMPL() === 'drizzle') {
    const rows = await db.select().from(s.atributosTecnicos)
      .where(and(eq(s.atributosTecnicos.tipoEspacio, tipoEspacio), eq(s.atributosTecnicos.visible, true)))
    return (rows as unknown as AtributoTecnico[]).slice().sort((a, b) => a.orden - b.orden)
  }
  const { getDataStore } = await import('@/lib/data/store')
  return getDataStore().atributosTecnicos.porTipoEspacio(tipoEspacio)
});

export const listarProductosTiendaVisiblesAction = protegerAccion({ publica: true, motivo: "Tienda pública: productos visibles." }, async function listarProductosTiendaVisiblesAction(): Promise<ProductoTienda[]> {
  if (DATA_IMPL() === 'drizzle') {
    const rows = await db.select().from(s.productosTienda).where(eq(s.productosTienda.visibleEnTienda, true))
    return rows as unknown as ProductoTienda[]
  }
  const { getDataStore } = await import('@/lib/data/store')
  return getDataStore().productosTienda.visibles()
});

export interface CatalogoPublico {
  sku: string
  descripcion: string
  imagenUrl: string | null
  categoriaComercial: string | null
}

export interface AcabadoConMuestras extends CatalogoAcabado {
  muestras: AcabadoMuestra[]
}

export interface ProductoTiendaDetalle {
  producto: ProductoTienda
  catalogoPublico: CatalogoPublico | null
  acabados: AcabadoConMuestras[]
}

// R3 (colecciones/[id]): proyección segura del catálogo — sin precioDirecto/stockActual/proveedorId.
export const obtenerProductoTiendaConDetalleAction = protegerAccion({ publica: true, motivo: "Página pública /colecciones/[id]." }, async function obtenerProductoTiendaConDetalleAction(id: string): Promise<ProductoTiendaDetalle | null> {
  if (DATA_IMPL() === 'drizzle') {
    const [producto] = await db.select().from(s.productosTienda).where(eq(s.productosTienda.id, id)).limit(1)
    if (!producto || !producto.visibleEnTienda) return null

    const [catalogo] = await db.select().from(s.productosCatalogo).where(eq(s.productosCatalogo.id, producto.catalogoId)).limit(1)
    const relaciones = await db.select().from(s.catalogoProductoAcabados).where(eq(s.catalogoProductoAcabados.productoCatalogoId, producto.catalogoId))
    const acabadoIds = relaciones.map((r) => r.acabadoId)

    const acabadosRows = acabadoIds.length
      ? await db.select().from(s.catalogoAcabados).where(inArray(s.catalogoAcabados.id, acabadoIds))
      : []
    const muestrasRows = acabadoIds.length
      ? await db.select().from(s.acabadosMuestras).where(and(inArray(s.acabadosMuestras.acabadoId, acabadoIds), eq(s.acabadosMuestras.disponibleWeb, true)))
      : []

    return {
      producto: producto as unknown as ProductoTienda,
      catalogoPublico: catalogo
        ? { sku: catalogo.sku, descripcion: catalogo.descripcion, imagenUrl: catalogo.imagenUrl, categoriaComercial: catalogo.categoriaComercial }
        : null,
      acabados: (acabadosRows as unknown as CatalogoAcabado[]).map((a) => ({
        ...a,
        muestras: (muestrasRows as unknown as AcabadoMuestra[]).filter((m) => m.acabadoId === a.id),
      })),
    }
  }

  const { getDataStore } = await import('@/lib/data/store')
  const store = getDataStore()
  const producto = store.productosTienda.obtenerPorId(id)
  if (!producto || !producto.visibleEnTienda) return null
  const catalogo = store.catalogo.obtenerPorId(producto.catalogoId)
  const acabadosRelacion = catalogo ? store.catalogoProductoAcabados.porProducto(catalogo.id) : []
  const acabados = acabadosRelacion
    .map((r) => store.catalogoAcabados.listar().find((a) => a.id === r.acabadoId))
    .filter((a): a is CatalogoAcabado => Boolean(a))
    .map((a) => ({ ...a, muestras: store.acabadosMuestras.porAcabado(a.id).filter((m) => m.disponibleWeb) }))

  return {
    producto,
    catalogoPublico: catalogo
      ? { sku: catalogo.sku, descripcion: catalogo.descripcion, imagenUrl: catalogo.imagenUrl, categoriaComercial: catalogo.categoriaComercial }
      : null,
    acabados,
  }
});

// --- Propuesta pública (F-08, /propuesta/[proyectoId]) ---
// R2 (disenio_F08_propuesta_publica.md §4): snapshot proyecta solo campos públicos — sin id
// interno/costo/margen/proveedorId del catálogo, sin traer clientes/personas/movimientosFinancieros/
// proveedores (a diferencia del snapshot completo que este fix reemplaza).

export interface CatalogoItemPublico {
  descripcion: string
  unidadMedida: string | null
  imagenUrl: string | null
  galeriaImagenesUrl: string[]
  sku: string
  camposPersonalizados?: Array<{ clave: string; valor: string }>
}

/**
 * t-167: datos del contratante que-travela en la propuesta.
 *
 * Deliberadamenteprojection mínima — NO es `Cliente` completo. La propuesta vive en una URL
 * sin sesión (solo UUID no adivinable), así que cada campo que se suma es un campo que
 * queda detrás de un bearer token. Se incluye lo que el documento necesita para ser válido
 * (a nombre de quién está y a dónde se entrega) y nada más.
 */
export interface ClientePropuestaPublica {
  nombre: string
  documento: string | null
  telefono: string | null
  email: string | null
  domicilio: string | null
}

export interface PropuestaPublicaData {
  proyecto: Proyecto
  espacios: EspacioVariante[]
  items: ItemVariante[]
  catalogoPorId: Record<string, CatalogoItemPublico>
  contrato: Contrato | null
  hitos: HitoPago[]
  /** DT-01 (2026-11-30): total de mano de obra de la selección contractual (sin tarifas por hora). */
  manoObra: MontosManoObra
  /** DT-01: mano de obra por variante (`espacio_variantes.id`), para la proyección de variantes del cliente. */
  manoObraPorVariante: Record<string, MontosManoObra>
  /** t-157 (2026-09-10): grupos/subgrupos de todos los espacios del proyecto — permite
   * renderizar los ítems de "Qué incluye" agrupados por su grupoItemId con nombre legible. */
  gruposItem: GrupoItem[]
  /** t-172/t-175: acabados reales de cada espacio, indexados por `espacio_variantes.id`.
   * Reemplaza al campo fantasma `colores` (jsonb) que nunca se llenaba tras la migración del
   * cotizador a `espacio_variante_acabados`. `CatalogoAcabado` trae `imagenTexturaUrl`/
   * `colorHex`/`marca`, y `descripcionUso` es el texto libre destino ("fachadas módulo X").
   * `?? {}` en el lector: snapshots publicados ANTES de t-172 no traen esta clave. */
  acabadosPorEspacio: Record<string, { descripcionUso: string; acabado: CatalogoAcabado }[]>
  /**
   * t-167: el contratante. Va FUERA del snapshot congelado a propósito, y se hidrata en cada
   * request desde `clientes`. Razón: `snapshotJson` es inmutable por diseño — si el cliente se
   * cambia el domicilio o se le corrige un nombre, la versión ya publicada seguiría mostrando
   * el dato viejo para siempre, y un documento contractual con el domicilio equivocado es peor
   * que un documento sin domicilio. Al no congelarlo, las versiones publicadas en el pasado
   * siguen funcionando: este campo simplemente llega `undefined` y se llena en el read.
   */
  cliente?: ClientePropuestaPublica | null
}

/**
 * t-167: hidrata `cliente` en un snapshot de propuesta ya construido. Se llama en el Server
 * Component, no dentro del snapshot, para que cubra los tres caminos (publicada, preview y
 * versión puntual) con una sola llamada.
 */
// Carga acabadosPorEspacio para los espacios dados. Funtea el builder (cambio 1, t-177) y la
// reparación al leer de hidratarClientePropuesta: una sola fuente de lógica para no duplicarla.
async function cargarAcabadosPorEspacio(
  espacioVarianteIds: string[],
): Promise<PropuestaPublicaData['acabadosPorEspacio']> {
  const acabadosPorEspacio: PropuestaPublicaData['acabadosPorEspacio'] = {}
  if (espacioVarianteIds.length === 0) return acabadosPorEspacio

  if (DATA_IMPL() === 'drizzle') {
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

  const { getDataStore } = await import('@/lib/data/store')
  const catalogoDisponible = getDataStore().catalogoAcabados.listar()
  for (const id of espacioVarianteIds) {
    const enlaces = getDataStore().espacioVarianteAcabados.porEspacio(id)
    if (enlaces.length === 0) continue
    const lista: { descripcionUso: string; acabado: CatalogoAcabado }[] = []
    for (const enlace of enlaces) {
      const acabado = catalogoDisponible.find((c) => c.id === enlace.acabadoId)
      if (acabado) lista.push({ descripcionUso: enlace.descripcionUso, acabado })
    }
    if (lista.length > 0) acabadosPorEspacio[id] = lista
  }
  return acabadosPorEspacio
}

// D-N1-2 (evidencia G1) y DT-01: el filtro de campos internos y la conversión de tarifas a montos viven en
// lib/propuesta/snapshot-publico.ts (sin 'use server', para que el script de regeneración de DT-02 use lo mismo).
function quitarCamposInternos(p: PropuestaPublicaData | null): PropuestaPublicaData | null {
  if (!p) return null
  return filtrarSnapshotPublico(p)
}

// G2: clienteId del proyecto tal como está en la base (no del objeto que llega del caller).
async function clienteIdDelProyectoEnBase(proyectoId: string): Promise<string | null> {
  if (DATA_IMPL() === 'drizzle') {
    const [fila] = await db
      .select({ clienteId: s.proyectos.clienteId })
      .from(s.proyectos)
      .where(eq(s.proyectos.id, proyectoId))
      .limit(1)
    return fila?.clienteId ?? null
  }
  const { getDataStore } = await import('@/lib/data/store')
  return getDataStore().proyectos.obtenerPorId(proyectoId)?.clienteId ?? null
}

// H-4 (decisión del director, opción 1): la hidratación recibe ÚNICAMENTE { proyectoId }. Lee de la
// base lo que el snapshot no debe congelar (cliente, acabados, contenedores descriptivos) y devuelve
// esos datos. La unión con el snapshot (incluido ?version=N) la hace componerPropuestaPublica.
const ENTRADA_HIDRATACION = z.object({ proyectoId: z.string().uuid() }).strict()

async function clienteDelProyectoEnBase(proyectoId: string): Promise<ClientePropuestaPublica | null> {
  const clienteId = await clienteIdDelProyectoEnBase(proyectoId)
  if (!clienteId) return null

  if (DATA_IMPL() === 'drizzle') {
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

  const { getDataStore } = await import('@/lib/data/store')
  const c = getDataStore().clientes.obtenerPorId(clienteId)
  return c ? { nombre: c.nombre, documento: c.documento ?? null, telefono: c.telefono ?? null, email: c.email ?? null, domicilio: c.domicilio ?? null } : null
}

async function hidratarPorProyecto(proyectoId: string): Promise<HidratacionPropuesta> {
  const cliente = await clienteDelProyectoEnBase(proyectoId)

  if (DATA_IMPL() === 'drizzle') {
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
      acabadosPorEspacio,
      contenedoresEspacios: contenedoresEspacios as unknown as ContenedorDescriptivo[],
      contenedoresGrupos: contenedoresGrupos as unknown as ContenedorDescriptivo[],
    }
  }

  const { getDataStore } = await import('@/lib/data/store')
  const espacioIds = getDataStore().espacios.porProyecto(proyectoId).map((e) => e.id)
  return {
    cliente,
    acabadosPorEspacio: await cargarAcabadosPorEspacio(espacioIds),
    contenedoresEspacios: null,
    contenedoresGrupos: null,
  }
}

export const hidratarClientePropuesta = protegerAccion({ publica: true, motivo: "Propuesta pública: hidrata cliente, acabados y contenedores por proyectoId (UUID, sin snapshot de entrada). Revisión H-4 cerrada: entrada estricta." }, async function hidratarClientePropuesta(
  entrada: { proyectoId: string },
): Promise<HidratacionPropuesta> {
  const { proyectoId } = ENTRADA_HIDRATACION.parse(entrada)
  return hidratarPorProyecto(proyectoId)
});

// Lectura de la versión publicada (o en vivo si no hay versiones), por id y número opcional. Sigue
// el filtro G2 (sin campos internos) porque es una acción pública; no hidrata nada: eso lo hace
// hidratarClientePropuesta y la unión la hace componerPropuestaPublica.
export const leerVersionPublica = protegerAccion({ publica: true, motivo: "Propuesta pública: lectura de snapshot publicado o versión por número (?version=N), filtrado G2." }, async function leerVersionPublica(
  proyectoId: string,
  version?: number,
): Promise<PropuestaPublicaData | null> {
  if (version !== undefined) {
    const fila = (await leerVersionesPropuesta(proyectoId)).find((v) => v.version === version) ?? null
    return fila ? quitarCamposInternos(fila.snapshotJson as PropuestaPublicaData) : null
  }
  const ultima = await obtenerUltimaVersionPropuesta(proyectoId)
  if (ultima) return quitarCamposInternos(ultima.snapshotJson as PropuestaPublicaData)
  return quitarCamposInternos(await construirSnapshotPropuestaPublica(proyectoId))
});


// Arma los datos de la propuesta pública — extraído de obtenerPropuestaPublicaAction (decisión
// axiomática 2026-09-10, Decisión 2, FR5/DP5) para que publicarPropuestaAction reutilice
// EXACTAMENTE la misma lógica de cálculo/query al congelar un snapshot: cero lógica de negocio
// nueva, misma regla que hoy sirve la vista en vivo.
// Preview sin publicar (2026-09-11, control de versiones amigable): abre exactamente el
// mismo cálculo que "Publicar" construiría, pero SIN insertar ninguna fila en
// propuestas_versiones — para que el empleado vea cómo quedaría antes de decidir si vale la
// pena crear una versión nueva (y evita ensuciar el histórico con versiones de prueba).
export const previsualizarPropuestaPublicaAction = protegerAccion({ permiso: "cotizador:leer" }, async function previsualizarPropuestaPublicaAction(proyectoId: string): Promise<PropuestaPublicaData | null> {
  return construirSnapshotPropuestaPublica(proyectoId)
});

async function construirSnapshotPropuestaPublica(proyectoId: string): Promise<PropuestaPublicaData | null> {
  if (DATA_IMPL() === 'drizzle') {
    // Ronda 1: queries independientes
    const [proyectoResult, espaciosResult, contratoRowResult, parametrosRowsResult] = await Promise.all([
      db.select().from(s.proyectos).where(eq(s.proyectos.id, proyectoId)).limit(1),
      db.select().from(s.espacioVariantes).where(eq(s.espacioVariantes.proyectoId, proyectoId)),
      db.select().from(s.contratos).where(eq(s.contratos.proyectoId, proyectoId)).limit(1),
      db.select().from(s.parametros).where(inArray(s.parametros.clave, ['valor_hora_desarrollador', 'valor_hora_carpintero', 'valor_hora_auxiliar'])),
    ])

    const [proyecto] = proyectoResult
    if (!proyecto) return null

    const varianteIds = espaciosResult.map((e) => e.id)
    const [contratoRow] = contratoRowResult
    const parametrosRows = parametrosRowsResult

    // Ronda 2: queries que dependen de Ronda 1
    const [itemsResult, gruposItemResult, hitosResult, contenedoresResult] = await Promise.all([
      varianteIds.length
        ? db.select().from(s.itemsVariante).where(and(inArray(s.itemsVariante.varianteId, varianteIds), eq(s.itemsVariante.anulado, false)))
        : Promise.resolve([]),
      varianteIds.length
        ? db.select().from(s.gruposItem).where(inArray(s.gruposItem.espacioVarianteId, varianteIds))
        : Promise.resolve([]),
      contratoRow
        ? db.select().from(s.hitosPago).where(eq(s.hitosPago.contratoId, contratoRow.id))
        : Promise.resolve([]),
      // 2026-10-29: descripción/fotos viven en contenedores_descriptivos. Sin esta proyección,
      // la propuesta pública (y sus snapshots publicados) sale sin descripción ni fotos.
      varianteIds.length
        ? db.select().from(s.contenedoresDescriptivos).where(inArray(s.contenedoresDescriptivos.espacioVarianteId, varianteIds))
        : Promise.resolve([]),
    ])

    const items = itemsResult
    const hitos = hitosResult
    const espacios = aplicarContenedoresAEspacios(espaciosResult, contenedoresResult).map(publicarEspacio) as unknown as EspacioVariante[]

    // Descripción de grupos: comparten contenedores_descriptivos con los espacios, indexados
    // por grupoItemId. Sin esto, un grupo con descripción salía sin texto en la propuesta.
    const grupoIds = gruposItemResult.map((g) => g.id)
    const gruposContenedores = grupoIds.length
      ? await db.select().from(s.contenedoresDescriptivos).where(inArray(s.contenedoresDescriptivos.grupoItemId, grupoIds))
      : []
    const gruposItem = aplicarContenedoresAGrupos(gruposItemResult, gruposContenedores).map((g) => ({
      ...g,
      descripcion: normalizarDescripcion(g.descripcion),
    })) as unknown as GrupoItem[]

    // Ronda 3: query de catálogo (depende de items de Ronda 2)
    const catalogoIds = [...new Set(items.map((it) => it.catalogoId).filter((id): id is string => Boolean(id)))]
    const catalogoRows = catalogoIds.length
      ? await db.select().from(s.productosCatalogo).where(inArray(s.productosCatalogo.id, catalogoIds))
      : []

    // Ronda 3b: acabados de catálogo referenciados por los espacios (t-172) + mapa por espacio
    const acabadosPorEspacio = await cargarAcabadosPorEspacio(varianteIds)

    const catalogoPorId: Record<string, CatalogoItemPublico> = {}
    for (const c of catalogoRows) {
      catalogoPorId[c.id] = {
        descripcion: c.descripcion,
        unidadMedida: c.unidadMedida,
        imagenUrl: c.imagenUrl,
        galeriaImagenesUrl: (c.galeriaImagenesUrl as string[] | null) ?? [],
        sku: c.sku,
        camposPersonalizados: (c.camposPersonalizados as Array<{ clave: string; valor: string }> | null) ?? [],
      }
    }

    const valorPorClave = (clave: string): number => {
      const p = parametrosRows.find((r) => r.clave === clave)
      const n = Number(p?.valorNumeric ?? p?.valorTexto)
      return Number.isFinite(n) ? n : 0
    }
    // Mismos defaults que PARAMETROS_DEFAULT (lib/modules/finanzas) si el parámetro no existe.
    const { PARAMETROS_DEFAULT } = await import('@/lib/modules/finanzas')
    const valorDev = valorPorClave('valor_hora_desarrollador') || Number(PARAMETROS_DEFAULT.jornadas.valorHoraPorRol.desarrollador)
    const valorCarp = valorPorClave('valor_hora_carpintero') || Number(PARAMETROS_DEFAULT.jornadas.valorHoraPorRol.carpintero)
    const valorAux = valorPorClave('valor_hora_auxiliar') || Number(PARAMETROS_DEFAULT.jornadas.valorHoraPorRol.auxiliar)

    const manoObra = calcularManoObraPropuesta(espacios as unknown as EspacioVariante[], {
      tarifaDev: valorDev,
      tarifaAssembly: valorCarp,
      tarifaInstall: valorAux,
    })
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
    }
  }

  const { getDataStore } = await import('@/lib/data/store')
  const { PARAMETROS_DEFAULT } = await import('@/lib/modules/finanzas')
  const store = getDataStore()
  const proyecto = store.proyectos.obtenerPorId(proyectoId)
  if (!proyecto) return null

  const espacios = store.espacios.porProyecto(proyectoId)
  const items = espacios.flatMap((e) => store.items.porVariante(e.id))
  const gruposItem = espacios.flatMap((e) => store.gruposItem.porEspacio(e.id))
  const catalogoPorId: Record<string, CatalogoItemPublico> = {}
  for (const it of items) {
    if (!it.catalogoId || catalogoPorId[it.catalogoId]) continue
    const c = store.catalogo.obtenerPorId(it.catalogoId)
    if (c) {
      catalogoPorId[it.catalogoId] = {
        descripcion: c.descripcion, unidadMedida: c.unidadMedida, imagenUrl: c.imagenUrl,
        galeriaImagenesUrl: c.galeriaImagenesUrl ?? [], sku: c.sku,
        camposPersonalizados: c.camposPersonalizados ?? [],
      }
    }
  }
  const contrato = store.contratos.porProyecto(proyectoId) ?? null
  const hitos = contrato ? store.hitos.porContrato(contrato.id) : []
  const acabadosPorEspacio = await cargarAcabadosPorEspacio(espacios.map((e) => e.id))
  const p = (clave: string) => store.parametros.obtenerPorClave(clave)?.valorTexto ?? store.parametros.obtenerPorClave(clave)?.valorNumeric ?? null
  const valorDev = Number(p('valor_hora_desarrollador')) || Number(PARAMETROS_DEFAULT.jornadas.valorHoraPorRol.desarrollador)
  const valorCarp = Number(p('valor_hora_carpintero')) || Number(PARAMETROS_DEFAULT.jornadas.valorHoraPorRol.carpintero)
  const valorAux = Number(p('valor_hora_auxiliar')) || Number(PARAMETROS_DEFAULT.jornadas.valorHoraPorRol.auxiliar)

  const manoObra = calcularManoObraPropuesta(espacios, {
    tarifaDev: valorDev,
    tarifaAssembly: valorCarp,
    tarifaInstall: valorAux,
  })
  return {
    proyecto, espacios, items, catalogoPorId, contrato, hitos,
    acabadosPorEspacio,
    manoObra: manoObra.manoObra,
    manoObraPorVariante: manoObra.manoObraPorVariante,
    gruposItem,
  }
}

// --- Propuestas versionadas (decisión axiomática 2026-09-10, Decisión 2 — cierra t-156) ---
// Insert-only, nunca update — ver comentario de lib/db/schema.ts sobre por qué esto NO repite
// el bug del legacy (snapshot_json mutable desincronizado entre sí).

async function obtenerUltimaVersionPropuesta(proyectoId: string): Promise<PropuestaVersion | null> {
  if (DATA_IMPL() === 'drizzle') {
    const [row] = await db.select().from(s.propuestasVersiones)
      .where(eq(s.propuestasVersiones.proyectoId, proyectoId))
      .orderBy(desc(s.propuestasVersiones.version))
      .limit(1)
    return (row as unknown as PropuestaVersion) ?? null
  }
  const { getDataStore } = await import('@/lib/data/store')
  return getDataStore().propuestasVersiones.obtenerUltima(proyectoId)
}

// Histórico completo de versiones de un proyecto, orden ascendente (v1, v2, v3...). Lectura interna
// sin comprobación de acceso: solo la llaman acciones que ya la decidieron (ver abajo).
async function leerVersionesPropuesta(proyectoId: string): Promise<PropuestaVersion[]> {
  if (DATA_IMPL() === 'drizzle') {
    const rows = await db.select().from(s.propuestasVersiones).where(eq(s.propuestasVersiones.proyectoId, proyectoId))
    return (rows as unknown as PropuestaVersion[]).slice().sort((a, b) => a.version - b.version)
  }
  const { getDataStore } = await import('@/lib/data/store')
  return getDataStore().propuestasVersiones.listarPorProyecto(proyectoId)
}

// Uso interno del cotizador (empleados). El portal cliente NO la llama: recibe sus versiones dentro de
// obtenerProyectoClienteAction, que ya verificó que el proyecto es del cliente de la sesión.
export const listarVersionesPropuestaAction = protegerAccion({ permiso: "cotizador:leer" }, async function listarVersionesPropuestaAction(proyectoId: string): Promise<PropuestaVersion[]> {
  return leerVersionesPropuesta(proyectoId)
});

// "Ver" una versión puntual del histórico (2026-09-11, control de versiones) — a diferencia de
// obtenerPropuestaPublicaAction (siempre la última), esto sirve cualquier versión pasada por su
// número, para que el empleado pueda revisar/comparar antes de decidir si la elimina.
export const obtenerVersionPropuestaPorNumeroAction = protegerAccion({ publica: true, motivo: "Link público de propuesta, versión por número (?version=N)." }, async function obtenerVersionPropuestaPorNumeroAction(proyectoId: string, version: number): Promise<PropuestaVersion | null> {
  const todas = await leerVersionesPropuesta(proyectoId)
  const fila = todas.find((v) => v.version === version) ?? null
  // G2: el snapshot se devuelve sin campos internos (clienteId, ids de personal), como la vista en vivo.
  return fila ? { ...fila, snapshotJson: quitarCamposInternos(fila.snapshotJson as PropuestaPublicaData) } : null
});

// Elimina una versión puntual (2026-09-11, control de versiones amigable): las versiones de
// prueba pueden contaminar el histórico que ve el cliente final — se permite retirarlas. No
// reescribe ninguna otra fila (insert-only sigue intacto para las que quedan); "la vigente"
// vuelve a ser MAX(version) de lo que sobreviva (DP6), o el fallback en vivo si se borran todas.
export const eliminarVersionPropuestaAction = protegerAccion({ permiso: "cotizador:escribir" }, async function eliminarVersionPropuestaAction(id: string): Promise<boolean> {
  if (DATA_IMPL() === 'drizzle') {
    const eliminadas = await db.delete(s.propuestasVersiones).where(eq(s.propuestasVersiones.id, id)).returning()
    return eliminadas.length > 0
  }
  const { getDataStore } = await import('@/lib/data/store')
  return getDataStore().propuestasVersiones.eliminar(id)
});

export interface EstadoPublicacionPropuesta {
  /** false si nunca se publicó bajo este mecanismo — el botón del cotizador debe decir "Publicar". */
  tieneVersionPublicada: boolean
  ultimaVersion: number | null
  /** ISO timestamp de la última publicación, para mostrar la fecha humana junto al botón. */
  publicadaEn: string | null
  /** Nombre de la última versión, si el empleado le puso uno (2026-09-11). */
  ultimoNombre: string | null
}

// Estado para el botón dinámico del cotizador (punto 8 del encargo): label "Publicar" vs.
// "Crear nueva versión" + timestamp humano de la última publicación.
export const obtenerEstadoPublicacionPropuestaAction = protegerAccion({ permiso: "cotizador:leer" }, async function obtenerEstadoPublicacionPropuestaAction(proyectoId: string): Promise<EstadoPublicacionPropuesta> {
  const ultima = await obtenerUltimaVersionPropuesta(proyectoId)
  return {
    tieneVersionPublicada: ultima !== null,
    ultimaVersion: ultima?.version ?? null,
    publicadaEn: ultima?.publicadaEn ?? null,
    ultimoNombre: ultima?.nombre ?? null,
  }
});

// Congela un snapshot nuevo (botón "Publicar"/"Crear nueva versión" del cotizador). Reusa
// construirSnapshotPropuestaPublica — el MISMO cálculo que la vista en vivo — y calcula
// version = MAX(version)+1 (o 1 si es la primera), igual al patrón ya usado en
// lib/data/actions/f3.ts (crearSchemaAction) para otras tablas versionadas del repo.
// publicadaPorId se resuelve SIEMPRE de la sesión de empleado (no del cliente): el parámetro fue
// retirado a propósito (auditoría de seguridad). Un id mandado por el cliente permitía atribuir
// una publicación a cualquier usuario.
export const publicarPropuestaAction = protegerAccion({ permiso: "cotizador:escribir" }, async function publicarPropuestaAction(proyectoId: string, nombre?: string | null): Promise<PropuestaVersion> {
  const construido = await construirSnapshotPropuestaPublica(proyectoId)
  if (!construido) throw new Error(`No se pudo publicar: el proyecto ${proyectoId} no existe`)
  // DT-02: lo que se congela ya no lleva campos internos (el filtro se aplica también al leer).
  const snapshot = filtrarSnapshotPublico(construido)

  const { requireSesionEmpleado } = await import('@/lib/auth/session')
  const publicadaPorId = (await requireSesionEmpleado())?.usuarioId ?? null

  const nombreLimpio = nombre?.trim() || null

  if (DATA_IMPL() === 'drizzle') {
    return db.transaction(async (tx) => {
      const [{ maxVersion }] = await tx
        .select({ maxVersion: sql<number | null>`max(${s.propuestasVersiones.version})` })
        .from(s.propuestasVersiones)
        .where(eq(s.propuestasVersiones.proyectoId, proyectoId))
      const version = (maxVersion ?? 0) + 1
      const [nueva] = await tx.insert(s.propuestasVersiones).values({
        proyectoId,
        version,
        nombre: nombreLimpio,
        snapshotJson: snapshot as unknown as Record<string, unknown>,
        publicadaPorId: publicadaPorId ?? null,
      }).returning()
      return nueva as unknown as PropuestaVersion
    })
  }

  const { getDataStore } = await import('@/lib/data/store')
  return getDataStore().propuestasVersiones.crear(proyectoId, snapshot, publicadaPorId ?? null, nombreLimpio)
});

// Reescrita (decisión axiomática 2026-09-10, Decisión 2): antes consultaba el proyecto EN VIVO
// en cada request. Ahora sirve siempre el último snapshot publicado.
// FALLBACK OBLIGATORIO a la consulta en vivo cuando no existe ninguna fila en
// propuestas_versiones para este proyecto: hay links de propuesta pública YA COMPARTIDOS con
// clientes reales que nunca van a tener una versión bajo este mecanismo nuevo (nadie le dio
// "Publicar" porque no existía). Sin este fallback esos links existentes se romperían el día
// que este código se despliegue (requisito de negocio explícito del encargo de t-156, mismo
// patrón de riesgo que el incidente de atributos_tecnicos sin datos, 2026-08-28). Una vez que
// exista al menos una versión publicada para un proyecto, se sirve siempre esa última versión
// — nunca más en vivo para ese proyecto.
export const obtenerPropuestaPublicaAction = protegerAccion({ publica: true, motivo: "Link público de propuesta por proyectoId (el UUID es el secreto compartido con el cliente)." }, async function obtenerPropuestaPublicaAction(proyectoId: string): Promise<PropuestaPublicaData | null> {
  const ultima = await obtenerUltimaVersionPropuesta(proyectoId)
  // G2: la respuesta pública no lleva clienteId ni ids de personal, igual que hidratarClientePropuesta.
  if (ultima) return quitarCamposInternos(ultima.snapshotJson as PropuestaPublicaData)
  return quitarCamposInternos(await construirSnapshotPropuestaPublica(proyectoId))
});

// --- Portal cliente (F-07, /cuenta/**) — escopado por clienteId/proyectoId, no el snapshot global ---

export interface ProyectoClienteResumen {
  proyecto: Proyecto
  espaciosCount: number
  contrato: Contrato | null
  obligaciones: ObligacionPendiente[]
}

export interface ProyectosClienteData {
  cliente: Cliente | null
  proyectos: ProyectoClienteResumen[]
}

// Portal cliente: clienteId llega siempre de la sesión de cliente (regla { cliente: true }), nunca del llamador.
export const obtenerProyectosClienteAction = protegerAccion({ cliente: true }, async function obtenerProyectosClienteAction(clienteId: string): Promise<ProyectosClienteData> {
  if (DATA_IMPL() === 'drizzle') {
    const [cliente] = await db.select().from(s.clientes).where(eq(s.clientes.id, clienteId)).limit(1)
    const proyectosRows = await db.select().from(s.proyectos).where(eq(s.proyectos.clienteId, clienteId))
    const proyectos: ProyectoClienteResumen[] = []
    for (const proyecto of proyectosRows) {
      const espacios = await db.select().from(s.espacioVariantes).where(eq(s.espacioVariantes.proyectoId, proyecto.id))
      const [contrato] = await db.select().from(s.contratos).where(eq(s.contratos.proyectoId, proyecto.id)).limit(1)
      const obligaciones = await db.select().from(s.obligacionesPendientes).where(eq(s.obligacionesPendientes.proyectoId, proyecto.id))
      proyectos.push({
        proyecto: proyecto as unknown as Proyecto,
        espaciosCount: espacios.length,
        contrato: (contrato as unknown as Contrato) ?? null,
        obligaciones: obligaciones as unknown as ObligacionPendiente[],
      })
    }
    return { cliente: (cliente as unknown as Cliente) ?? null, proyectos }
  }

  const { getDataStore } = await import('@/lib/data/store')
  const store = getDataStore()
  const cliente = store.clientes.obtenerPorId(clienteId) ?? null
  const proyectos = store.proyectos.listar()
    .filter((p) => p.clienteId === clienteId)
    .map((proyecto) => ({
      proyecto,
      espaciosCount: store.espacios.porProyecto(proyecto.id).length,
      contrato: store.contratos.porProyecto(proyecto.id) ?? null,
      obligaciones: store.obligacionesPendientes.porProyecto(proyecto.id),
    }))
  return { cliente, proyectos }
});

export interface ProyectoClienteDetalle {
  proyecto: Proyecto
  espacios: EspacioVariante[]
  contrato: Contrato | null
  obligaciones: ObligacionPendiente[]
  movimientos: MovimientoFinanciero[]
  comunicaciones: ComunicacionProgreso[]
  instalaciones: Instalacion[]
  actaEntrega: ActaEntrega | null
  casosGarantia: CasoGarantia[]
  modulos: Modulo[]
  /** Histórico de propuesta del proyecto (solo llega si el proyecto es del cliente de la sesión). */
  versionesPropuesta: PropuestaVersion[]
}

// Portal cliente: clienteId viene de la sesión (regla { cliente: true }). El ownership se verifica aquí
// dentro: si el proyecto no es de ese cliente devuelve null, y las versiones de propuesta solo se leen después.
export const obtenerProyectoClienteAction = protegerAccion({ cliente: true }, async function obtenerProyectoClienteAction(clienteId: string, proyectoId: string): Promise<ProyectoClienteDetalle | null> {
  if (DATA_IMPL() === 'drizzle') {
    const [proyecto] = await db.select().from(s.proyectos).where(eq(s.proyectos.id, proyectoId)).limit(1)
    if (!proyecto || proyecto.clienteId !== clienteId) return null

    const [espacios, contratoRows, obligaciones, movimientos, comunicacionesRows, instalacionesRows, actaEntregaRows, casosGarantiaRows, modulosRows] = await Promise.all([
      db.select().from(s.espacioVariantes).where(eq(s.espacioVariantes.proyectoId, proyectoId)),
      db.select().from(s.contratos).where(eq(s.contratos.proyectoId, proyectoId)).limit(1),
      db.select().from(s.obligacionesPendientes).where(eq(s.obligacionesPendientes.proyectoId, proyectoId)),
      db.select().from(s.movimientosFinancieros).where(eq(s.movimientosFinancieros.proyectoId, proyectoId)),
      db.select().from(s.comunicacionesProgreso).where(and(eq(s.comunicacionesProgreso.proyectoId, proyectoId), eq(s.comunicacionesProgreso.visibleAlCliente, true))),
      db.select().from(s.instalaciones).where(eq(s.instalaciones.proyectoId, proyectoId)),
      db.select().from(s.actasEntrega).where(eq(s.actasEntrega.proyectoId, proyectoId)).limit(1),
      db.select().from(s.casosGarantia).where(eq(s.casosGarantia.proyectoId, proyectoId)),
      db.select().from(s.modulos).where(eq(s.modulos.proyectoId, proyectoId)),
    ])

    return {
      proyecto: proyecto as unknown as Proyecto,
      espacios: espacios as unknown as EspacioVariante[],
      contrato: (contratoRows[0] as unknown as Contrato) ?? null,
      obligaciones: obligaciones as unknown as ObligacionPendiente[],
      movimientos: movimientos as unknown as MovimientoFinanciero[],
      comunicaciones: comunicacionesRows as unknown as ComunicacionProgreso[],
      instalaciones: instalacionesRows as unknown as Instalacion[],
      actaEntrega: (actaEntregaRows[0] as unknown as ActaEntrega) ?? null,
      casosGarantia: casosGarantiaRows as unknown as CasoGarantia[],
      modulos: modulosRows as unknown as Modulo[],
      versionesPropuesta: await leerVersionesPropuesta(proyectoId),
    }
  }

  const { getDataStore } = await import('@/lib/data/store')
  const store = getDataStore()
  const proyecto = store.proyectos.obtenerPorId(proyectoId)
  if (!proyecto || proyecto.clienteId !== clienteId) return null

  return {
    proyecto,
    espacios: store.espacios.porProyecto(proyectoId),
    contrato: store.contratos.porProyecto(proyectoId) ?? null,
    obligaciones: store.obligacionesPendientes.porProyecto(proyectoId),
    movimientos: store.movimientosFinancieros.porProyecto(proyectoId),
    comunicaciones: store.comunicaciones.visiblesAlCliente(proyectoId),
    instalaciones: store.instalaciones.porProyecto(proyectoId),
    actaEntrega: store.actasEntrega.porProyecto(proyectoId) ?? null,
    casosGarantia: store.casosGarantia.porProyecto(proyectoId),
    modulos: store.modulos.porProyecto(proyectoId),
    versionesPropuesta: await leerVersionesPropuesta(proyectoId),
  }
});

export interface GarantiasClienteData {
  casos: CasoGarantia[]
  proyectos: Proyecto[]
}

export const obtenerGarantiasClienteAction = protegerAccion({ cliente: true }, async function obtenerGarantiasClienteAction(clienteId: string): Promise<GarantiasClienteData> {
  if (DATA_IMPL() === 'drizzle') {
    const [casos, proyectos] = await Promise.all([
      db.select().from(s.casosGarantia).where(eq(s.casosGarantia.clienteId, clienteId)),
      db.select().from(s.proyectos).where(eq(s.proyectos.clienteId, clienteId)),
    ])
    return { casos: casos as unknown as CasoGarantia[], proyectos: proyectos as unknown as Proyecto[] }
  }

  const { getDataStore } = await import('@/lib/data/store')
  const store = getDataStore()
  return {
    casos: store.casosGarantia.porCliente(clienteId),
    proyectos: store.proyectos.listar().filter((p) => p.clienteId === clienteId),
  }
});

// --- Precios Parametrizados (Fase 1 - Plan B3) ---

export const obtenerPrecioAsesoria3dAction = protegerAccion({ publica: true, motivo: "Precio público de asesoría 3D." }, async function obtenerPrecioAsesoria3dAction(): Promise<number | null> {
  if (DATA_IMPL() === 'drizzle') {
    const [param] = await db.select().from(s.parametros).where(eq(s.parametros.clave, 'precio_asesoria_3d')).limit(1)
    if (!param || !param.valorNumeric) return null
    const valor = Number(param.valorNumeric)
    return Number.isNaN(valor) ? null : valor
  }

  const { getDataStore } = await import('@/lib/data/store')
  const param = getDataStore().parametros.obtenerPorClave('precio_asesoria_3d')
  if (!param || !param.valorNumeric) return null
  const valor = Number(param.valorNumeric)
  return Number.isNaN(valor) ? null : valor
});

export const obtenerHeroCarouselImagesAction = protegerAccion({ publica: true, motivo: "Hero público del sitio." }, async function obtenerHeroCarouselImagesAction(categoriaEspacio?: string): Promise<{src: string, alt: string}[]> {
  const limit = 5;
  const fotos: {src: string, alt: string}[] = [];

  if (DATA_IMPL() === 'drizzle') {
    let query = db.select().from(s.portafolio).where(eq(s.portafolio.publicado, true));
    if (categoriaEspacio) {
      query = db.select().from(s.portafolio).where(and(eq(s.portafolio.publicado, true), eq(s.portafolio.categoriaEspacio, categoriaEspacio)));
    }
    
    const rows = await query;
    // Ordenamos por orden (los más recientes/destacados)
    const sorted = (rows as unknown as Portafolio[]).sort((a, b) => a.orden - b.orden);
    
    for (const p of sorted) {
      if (p.imagenPortafolioUrl) {
        // Evitar duplicados de la misma URL
        if (!fotos.find(f => f.src === p.imagenPortafolioUrl)) {
          fotos.push({ src: p.imagenPortafolioUrl, alt: p.titulo });
        }
      }
      if (fotos.length >= limit) break;
    }
  } else {
    const { getDataStore } = await import('@/lib/data/store')
    const store = getDataStore()
    let proyectos = store.portafolio.publicados();
    if (categoriaEspacio) {
      proyectos = proyectos.filter(p => p.categoriaEspacio === categoriaEspacio);
    }
    proyectos.sort((a, b) => a.orden - b.orden);
    for (const p of proyectos) {
      if (p.imagenPortafolioUrl) {
        if (!fotos.find(f => f.src === p.imagenPortafolioUrl)) {
          fotos.push({ src: p.imagenPortafolioUrl, alt: p.titulo });
        }
      }
      if (fotos.length >= limit) break;
    }
  }

  return fotos;
});
