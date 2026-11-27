'use client'

import { useState, useCallback, useEffect, useMemo } from 'react'
import { useSearchParams } from 'next/navigation'
import { Suspense } from 'react'
import { Badge } from '@/components/veta/badge'
import { Button } from '@/components/veta/button'
import { EntityHeader } from '@/components/veta/entity-header'
import { EntityActionsBar, type EntityAction } from '@/components/veta/entity-actions-bar'
import { BarraFiltros, FiltroChip } from '@/components/veta/filtros'
import { SmartSearch } from '@/components/veta/smart-search'
import { ProductoFormModal } from '@/components/veta/producto-form-modal'
import { Package } from 'lucide-react'
import { type ProductoCatalogo, type PlantillaEspacio } from '@/lib/data'
import { useCatalogoCompat } from '@/lib/data/queries/catalogo-compat'
import { eliminarPlantillaEspacioAction, listarPlantillasEspacioAction } from '@/lib/data/actions/core'
import { PlantillaEditorModal } from '@/components/veta/PlantillaEditorModal'
import { formatRelativeDate } from '@/lib/utils/format'

function formatCOP(amount: number): string {
  return new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount)
}

function parseNum(s: string | null | undefined): number {
  if (!s) return 0
  const n = Number(s)
  return Number.isFinite(n) ? n : 0
}

/** Una plantilla = las filas con el mismo `nombre`; cada fila es una variante. */
interface GrupoPlantilla {
  nombre: string
  /** Fila de referencia (la que abre el editor). */
  representante: PlantillaEspacio
  variantes: PlantillaEspacio[]
}

function agruparPlantillas(filas: PlantillaEspacio[]): GrupoPlantilla[] {
  const porNombre = new Map<string, PlantillaEspacio[]>()
  for (const f of filas) {
    const lista = porNombre.get(f.nombre) ?? []
    lista.push(f)
    porNombre.set(f.nombre, lista)
  }
  return [...porNombre.entries()]
    .map(([nombre, variantes]) => {
      const ordenadas = [...variantes].sort((a, b) => a.nombreVariante.localeCompare(b.nombreVariante))
      return { nombre, representante: ordenadas[0], variantes: ordenadas }
    })
    .sort((a, b) => a.nombre.localeCompare(b.nombre))
}

function CatalogoPageContent() {
  const { store } = useCatalogoCompat()
  const searchParams = useSearchParams()
  const productos = store.catalogo.listar()

  // Universo compras/cotización (≥200 componentes) vs. universo tienda (diseños
  // consolidados) son conceptualmente distintos — ver disenio_p27 §6.2. Un
  // componente "está en la tienda" si es el representativo (catalogoId) de un
  // ProductoTienda o si integra la composición real (ProductoTiendaComponente)
  // de alguno — nunca el flag productos_catalogo.publicadoWeb (no alimenta
  // /colecciones — ver F-02, store.productosTienda.visibles()).
  const productosTiendaTodos = store.productosTienda.listar()
  const catalogoIdsEnTienda = new Set(
    productosTiendaTodos.flatMap((pt) => [
      pt.catalogoId,
      ...store.productosTiendaComponentes.porProductoTienda(pt.id).map((c) => c.catalogoId),
    ])
  )

  const [vista, setVista] = useState<'productos' | 'plantillas'>('productos')
  const [filtroId, setFiltroId] = useState<string | null>(null)
  const [soloTienda, setSoloTienda] = useState(false)
  const [modalAbierto, setModalAbierto] = useState(false)
  const [editando, setEditando] = useState<ProductoCatalogo | null>(null)
  const [proyectoOrigenId, setProyectoOrigenId] = useState<string | null>(null)
  const [yaAbiertoDesdeLaURL, setYaAbiertoDesdeLaURL] = useState(false)
  const [plantillas, setPlantillas] = useState<PlantillaEspacio[]>([])
  // Editor de plantilla existente (PlantillaEditorModal). Se conserva hasta que el editor de
  // estancia compartido (fase 2.B) lo reemplace: sin él no hay forma de editar plantillas.
  const [plantillaEditorAbierto, setPlantillaEditorAbierto] = useState(false)
  const [plantillaEditandoId, setPlantillaEditandoId] = useState<string | undefined>(undefined)

  const productosVisibles = (filtroId ? productos.filter((p) => p.id === filtroId) : productos)
    .filter((p) => !soloTienda || catalogoIdsEnTienda.has(p.id))

  const grupos = useMemo(() => agruparPlantillas(plantillas), [plantillas])

  const abrirNuevo = useCallback(() => {
    setEditando(null)
    setProyectoOrigenId(null)
    setModalAbierto(true)
  }, [])

  // Detectar si venimos desde cotizador y abrir automáticamente el modal
  useEffect(() => {
    if (!yaAbiertoDesdeLaURL) {
      const source = searchParams.get('source')
      const proyectoId = searchParams.get('proyectoId')

      if (source === 'cotizador' && proyectoId) {
        setEditando(null)
        setProyectoOrigenId(proyectoId)
        setModalAbierto(true)
        setYaAbiertoDesdeLaURL(true)
      }
    }
  }, [searchParams, yaAbiertoDesdeLaURL])

  const abrirEdicion = useCallback((producto: ProductoCatalogo) => {
    setEditando(producto)
    setProyectoOrigenId(null)
    setModalAbierto(true)
  }, [])

  const cerrarModal = useCallback(() => {
    setModalAbierto(false)
    setEditando(null)
    setProyectoOrigenId(null)
  }, [])

  const cargarPlantillas = useCallback(async () => {
    try {
      const ps = await listarPlantillasEspacioAction()
      setPlantillas(ps)
    } catch (err) {
      console.error('No se pudo cargar plantillas:', err)
    }
  }, [])

  useEffect(() => {
    void cargarPlantillas()
  }, [cargarPlantillas])

  const abrirEditorPlantilla = (id?: string) => {
    setPlantillaEditandoId(id)
    setPlantillaEditorAbierto(true)
  }

  const guardarPlantillaEditor = async () => {
    void cargarPlantillas()
    setPlantillaEditorAbierto(false)
    setPlantillaEditandoId(undefined)
  }

  const eliminarPlantilla = async (grupo: GrupoPlantilla) => {
    const n = grupo.variantes.length
    const detalle = n > 1 ? ` y sus ${n} variantes` : ''
    if (!window.confirm(`¿Eliminar la plantilla «${grupo.nombre}»${detalle} del catálogo? Las instancias ya creadas conservan sus datos.`)) return
    try {
      for (const v of grupo.variantes) {
        await eliminarPlantillaEspacioAction(v.id)
      }
      void cargarPlantillas()
    } catch (err) {
      console.error('No se pudo eliminar plantilla:', err)
    }
  }

  // Acción del encabezado según la pestaña activa.
  const accionesEncabezado: EntityAction[] = vista === 'productos'
    ? [{ id: 'nuevo-producto', label: '+ Nuevo producto', variant: 'primary', onClick: abrirNuevo }]
    : [{ id: 'nueva-plantilla', label: '+ Nueva plantilla', variant: 'primary', onClick: () => abrirEditorPlantilla() }]

  return (
    <div className="mx-auto max-w-6xl px-6 py-6">
      <EntityHeader
        variant="stacked"
        titulo="Catálogo"
        subtitulo="Productos de diseño y desarrollo — CLASE de todo el sistema"
      >
        <EntityActionsBar actions={accionesEncabezado} />
      </EntityHeader>

      <div className="mb-5">
        <BarraFiltros etiqueta="Vista de catálogo">
          <FiltroChip activo={vista === 'productos'} onClick={() => setVista('productos')}>
            Productos
          </FiltroChip>
          <FiltroChip activo={vista === 'plantillas'} onClick={() => setVista('plantillas')}>
            Plantillas
          </FiltroChip>
        </BarraFiltros>
      </div>

      {vista === 'productos' && (
        <>
      {/* Filtro (diseño §6 #2): SmartSearch filtra por descripción/SKU/tipo + toggle universo tienda */}
      <div className="mb-4 flex flex-wrap items-end gap-2">
        <div className="flex-1 min-w-[240px] max-w-md">
          <SmartSearch
            items={productos.map((p) => ({
              id: p.id,
              sku: p.sku,
              descripcion: p.descripcion,
              tipo: p.tipo,
              precioPublico: p.precioPublico,
              precioDirecto: p.precioDirecto,
              categoriaComercial: p.categoriaComercial,
            }))}
            onSelect={(item) => setFiltroId(item.id)}
            placeholder="Filtrar catálogo..."
            label="Producto"
            allowCreate={false}
          />
        </div>
        {filtroId && (
          <Button variant="ghost" size="md" onClick={() => setFiltroId(null)}>
            Limpiar
          </Button>
        )}
        <label className="flex items-center gap-1.5 mb-2.5 shrink-0">
          <input
            type="checkbox"
            checked={soloTienda}
            onChange={(e) => setSoloTienda(e.target.checked)}
            className="rounded border border-border-subtle cursor-pointer"
          />
          <span className="text-sm text-text-heading">Solo productos de tienda</span>
        </label>
        <span className="text-xs text-text-muted mb-2.5">{productosVisibles.length} de {productos.length}</span>
      </div>

      {/* Grid ultra compacto (≥200 componentes en el universo compras/cotización — disenio_p27 §6.2).
          Sin "Publicado en web" en la tarjeta: ese flag no alimenta /colecciones (lo hace
          ProductoTienda), mostrarlo acá confundía dos universos distintos. */}
      <section>
        {productosVisibles.length === 0 ? (
          <p className="px-3 py-6 text-sm text-text-muted italic">
            {filtroId || soloTienda ? 'Sin resultados para el filtro actual.' : 'Sin productos en el catálogo.'}
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
            {productosVisibles.map((p) => {
              const enTienda = catalogoIdsEnTienda.has(p.id)
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => !p.anulado && abrirEdicion(p)}
                  disabled={p.anulado}
                  className={`group flex items-center gap-2 rounded-md border border-border-subtle bg-bg-raised p-1.5 text-left transition-colors duration-fast hover:border-gold-400 disabled:cursor-not-allowed ${
                    p.anulado ? 'opacity-50' : ''
                  }`}
                >
                  <div className="h-10 w-10 shrink-0 overflow-hidden rounded-sm border border-border-subtle bg-bg-alt">
                    {p.imagenUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element -- URLs mock/blob temporales
                      <img src={p.imagenUrl} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <span className="flex h-full w-full items-center justify-center text-[10px] text-text-muted">
                        {p.sku.charAt(0)}
                      </span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[11px] font-medium text-text-heading" title={p.descripcion}>{p.descripcion}</p>
                    <p className="truncate font-mono text-[10px] text-text-muted">{p.sku}</p>
                    <p className="font-mono text-[11px] text-text-heading">
                      {p.precioPublico ? formatCOP(parseNum(p.precioPublico)) : '—'}
                    </p>
                    {/* t-165: metadata "última actualización" visible en la tarjeta. */}
                    <p className="text-[9px] text-text-muted">act. {formatRelativeDate(p.updatedAt)}</p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-0.5">
                    {p.anulado && <Badge tone="danger" dot>Anulado</Badge>}
                    {enTienda && !p.anulado && (
                      <span title="Vinculado a un producto de tienda" className="text-[9px] uppercase tracking-wide text-gold-600 font-medium">
                        Tienda
                      </span>
                    )}
                  </div>
                </button>
              )
            })}
          </div>
        )}
      </section>
        </>
      )}

      {vista === 'plantillas' && (
        <section>
          {grupos.length === 0 ? (
            <p className="text-xs text-text-muted italic">No hay plantillas en el catálogo. Crea la primera con «+ Nueva plantilla».</p>
          ) : (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {grupos.map((g) => (
                <div
                  key={g.nombre}
                  className="rounded border border-border-subtle bg-bg-paper p-3 flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <Package size={20} className="text-lg" />
                      <h4 className="text-sm font-bold text-text-heading">{g.nombre}</h4>
                    </div>
                    {g.representante.descripcion && <p className="mt-1 text-[11px] text-text-muted">{g.representante.descripcion}</p>}
                    <p className="mt-1 text-[10px] text-text-muted font-mono">{g.representante.tipoEspacio}</p>
                    <div className="mt-2 flex flex-wrap gap-1">
                      {g.variantes.map((v) => (
                        <Badge key={v.id} tone="neutral">{v.nombreVariante}</Badge>
                      ))}
                    </div>
                  </div>
                  <div className="mt-3 flex items-center gap-1">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => abrirEditorPlantilla(g.representante.id)}
                      className="text-text-muted hover:text-gold-600"
                    >
                      Editar
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => void eliminarPlantilla(g)}
                      className="text-text-muted hover:text-red-500"
                    >
                      Eliminar
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Form completo de producto (t-139/t-165): el mismo modal se reutiliza desde el
          cotizador — crear y editar son exactamente el mismo formulario. */}
      {modalAbierto && (
        <ProductoFormModal
          catalogo={store.catalogo.listar()}
          proveedores={store.proveedores.listar()}
          crearProducto={store.catalogo.crear}
          actualizarProducto={store.catalogo.actualizar}
          eliminarProducto={store.catalogo.eliminar}
          crearProveedor={store.proveedores.crear}
          open={true}
          producto={editando}
          proyectoOrigenId={proyectoOrigenId}
          onClose={cerrarModal}
        />
      )}

      <PlantillaEditorModal
        open={plantillaEditorAbierto}
        onClose={() => setPlantillaEditorAbierto(false)}
        plantillaId={plantillaEditandoId}
        onSave={guardarPlantillaEditor}
      />
    </div>
  )
}

export default function CatalogoPage() {
  return (
    <Suspense fallback={<div className="mx-auto max-w-6xl px-6 py-6"><p className="text-text-muted">Cargando catálogo...</p></div>}>
      <CatalogoPageContent />
    </Suspense>
  )
}
