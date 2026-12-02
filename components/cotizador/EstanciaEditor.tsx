'use client'

import { useMemo, useState, useRef, useEffect, type ReactElement } from 'react'
import { Button } from '@/components/veta/button'
import { BulkActionsBar } from '@/components/cotizador/BulkActionsBar'
import { EstanciaBusquedaCatalogo } from '@/components/cotizador/EstanciaBusquedaCatalogo'
import { EstanciaGrupoNodo } from '@/components/cotizador/EstanciaGrupoNodo'
import { EstanciaItemFila } from '@/components/cotizador/EstanciaItemFila'
import { EstanciaPresupuesto } from '@/components/cotizador/EstanciaPresupuesto'
import { EstanciaModalesItem } from '@/components/cotizador/EstanciaModalesItem'
import { EstanciaModalesAlta } from '@/components/cotizador/EstanciaModalesAlta'
import { EstanciaPlantillaFuente } from '@/components/cotizador/EstanciaPlantillaFuente'
import { useCotizadorCompat } from '@/lib/data/queries/cotizador-compat'
import { useItemSelection } from '@/lib/hooks/useItemSelection'
import type { GrupoItem, ItemVariante, ProductoCatalogo } from '@/lib/data'
import { parseNum } from '@/lib/cotizador/numeros'
import type { ContenedorModalEstado, DestinoEstancia } from './estancia-tipos'

export interface EstanciaEditorProps {
  destino: DestinoEstancia
  catalogo: ProductoCatalogo[]
  /** Proyecto dueño de la estancia; null cuando el destino es una plantilla del catálogo. */
  proyectoId: string | null
}

/**
 * Editor de la estancia: grupos, subgrupos e ítems (contrato y presupuesto adicional).
 * Extraído de VarianteContenido. No incluye fotos, acabados, artefactos, contexto ni jornadas.
 * El destino decide de dónde leen y a dónde escriben los componentes: el proyecto (store de la
 * cotización) o una variante de plantilla (acciones de plantilla, vía EstanciaPlantillaFuente).
 */
export function EstanciaEditor(props: EstanciaEditorProps): ReactElement {
  const { destino } = props
  if (destino.tipo === 'plantilla') {
    return (
      <EstanciaPlantillaFuente key={destino.plantillaEspacioId} plantillaEspacioId={destino.plantillaEspacioId}>
        <EstanciaEditorCuerpo {...props} />
      </EstanciaPlantillaFuente>
    )
  }
  return <EstanciaEditorCuerpo {...props} />
}

function EstanciaEditorCuerpo({ destino, catalogo, proyectoId }: EstanciaEditorProps): ReactElement {
  const { store } = useCotizadorCompat()
  const esPlantilla = destino.tipo === 'plantilla'
  const espacioVarianteId = destino.tipo === 'proyecto' ? destino.espacioVarianteId : destino.plantillaEspacioId
  const items = store.items.porVariante(espacioVarianteId)
  const productMap = useMemo(() => new Map(catalogo.map((p) => [p.id, p])), [catalogo])
  const itemsContractuales = items.filter((it) => !it.esReferencial)
  const itemsReferenciales = items.filter((it) => it.esReferencial)
  const totalReferencial = itemsReferenciales.reduce((s, it) => s + parseNum(it.totalLinea), 0)

  const grupos = store.gruposItem.porEspacio(espacioVarianteId)
  const gruposRaiz = grupos.filter((g) => !g.padreId).sort((a, b) => a.orden - b.orden)
  const hijosDe = (padreId: string) => grupos.filter((g) => g.padreId === padreId).sort((a, b) => a.orden - b.orden)
  const itemsDelGrupo = (grupoId: string) => itemsContractuales.filter((it) => it.grupoItemId === grupoId)
  const itemsSinGrupo = itemsContractuales.filter((it) => !it.grupoItemId)

  // 2026-09-30 (diagnóstico UX): antes 'normal' y 'referencial' eran dos botones gemelos
  // ("+ Buscar" y "+ Ítem ref") en dos secciones distintas de la pantalla, sin más diferencia
  // visual que el texto -- causa confirmada de que ítems reales terminaran marcados como
  // referenciales por error (feedback directo de Javier: "casi nunca se usa [referencial] y
  // sí me ha hecho equivocarme"). Un solo modo de búsqueda + un checkbox explícito (ver más
  // abajo) reemplaza los dos botones por un único camino.
  const [modoBusquedaItem, setModoBusquedaItem] = useState<'off' | 'normal'>('off')
  const [busquedaEsReferencial, setBusquedaEsReferencial] = useState(false)

  const [creandoItemLibre, setCreandoItemLibre] = useState(false)
  const [modalItemId, setModalItemId] = useState<string | null>(null)
  const [contenedorModal, setContenedorModal] = useState<ContenedorModalEstado | null>(null)
  const [itemLibreNombre, setItemLibreNombre] = useState('')
  const [itemLibreCantidad, setItemLibreCantidad] = useState('1')
  const [itemLibrePrecio, setItemLibrePrecio] = useState('0')
  const [itemLibreEsRef, setItemLibreEsRef] = useState(false)
  // Form completo de producto dentro del cotizador (mismo modal que Catálogo): crear
  // desde la búsqueda/ítems, o editar el producto de catálogo de un ítem existente.
  const [crearProducto, setCrearProducto] = useState<{ descripcion?: string } | null>(null)
  const [productoAEditar, setProductoAEditar] = useState<ProductoCatalogo | null>(null)
  // t-157: undefined = form cerrado; null = crear grupo raíz; string = crear subgrupo bajo ese id.
  const [creandoGrupoPadreId, setCreandoGrupoPadreId] = useState<string | null | undefined>(undefined)
  const [nombreNuevoGrupo, setNombreNuevoGrupo] = useState('')
  // t-160 (2026-10-29): selección múltiple para acciones en lote sobre items
  const { selected: itemsSeleccionados, toggle: toggleItemSelection, clearAll: clearItemSelection } = useItemSelection()
  const [menuAñadirAbierto, setMenuAñadirAbierto] = useState(false)
  const [itemDropdownAbierto, setItemDropdownAbierto] = useState<string | null>(null)
  const [grupoAñadiendo, setGrupoAñadiendo] = useState<string | null>(null)
  const [itemAnidando, setItemAnidando] = useState<string | null>(null)

  const modalItem = modalItemId ? items.find((i) => i.id === modalItemId) : undefined
  const modalProd = modalItem?.catalogoId ? productMap.get(modalItem.catalogoId) : undefined

  const actualizarItem = async (id: string, field: keyof Pick<ItemVariante, 'cantidad' | 'precioUnitario' | 'nombrePersonalizado' | 'esReferencial' | 'fuenteReferencial' | 'grupoReferencial'>, value: string | boolean) => {
    await store.items.actualizar(id, { [field]: value } as Partial<Pick<ItemVariante, 'cantidad' | 'precioUnitario' | 'nombrePersonalizado' | 'esReferencial' | 'fuenteReferencial' | 'grupoReferencial'>>)
  }

  const actualizarComentario = async (id: string, value: string) => {
    await store.items.actualizar(id, { comentario: value.trim() || null })
  }

  // t-160 (2026-10-29): click-outside para cerrar el dropdown de "Añadir item"
  const dropdownAñadirRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (menuAñadirAbierto === false) return
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownAñadirRef.current && !dropdownAñadirRef.current.contains(e.target as Node)) {
        setMenuAñadirAbierto(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [menuAñadirAbierto])

  return (
    <>
      {/* Items (Tabla) — solo el objeto de contrato real; los referenciales viven abajo, en su propia zona */}
      <div className="border-t border-border-subtle pt-3">
        <div className="flex items-center justify-between mb-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-text-muted">Ítems</p>
          {/* 2026-10-01 (diagnóstico UX, ronda 2): antes los 3 botones compartían el mismo peso
              visual ghost -- ninguno se leía como "la acción principal de esta sección" pese a
              que buscar en catálogo es, por lejos, la más frecuente (feedback directo de
              Javier: "no se diseñó" esa jerarquía). "+ Ítem de catálogo" pasa a secondary
              (bordeado, más peso) y va primero; Grupo/Ítem Libre quedan ghost detrás. */}
          {/* t-160 (2026-10-29): rediseño UX — botón principal + dropdown menu */}
          <div className="relative flex gap-2" ref={dropdownAñadirRef}>
            <Button
              variant="primary"
              size="md"
              onClick={() => { setModoBusquedaItem('normal'); setBusquedaEsReferencial(false) }}
              className="text-xs"
              title="Buscar un producto del catálogo"
            >
              + Añadir item
            </Button>
            <button
              type="button"
              onClick={() => setMenuAñadirAbierto((v) => !v)}
              className="p-2 rounded border border-border-subtle hover:border-gold-400 hover:bg-bg-alt text-text-muted hover:text-gold-600 transition-all duration-fast"
              aria-label="Opciones adicionales para agregar ítems"
              title="Más opciones (Crear producto, Grupo)"
            >
              <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor">
                <circle cx="8" cy="3" r="1.5" />
                <circle cx="8" cy="8" r="1.5" />
                <circle cx="8" cy="13" r="1.5" />
              </svg>
            </button>
            {menuAñadirAbierto && (
              <div className="absolute right-0 top-full mt-1 w-48 bg-bg-raised border border-border-subtle rounded shadow-md z-20 py-1">
                <button
                  type="button"
                  onClick={() => { setModoBusquedaItem('normal'); setBusquedaEsReferencial(false); setMenuAñadirAbierto(false) }}
                  className="w-full text-left px-4 py-2 text-xs text-text-heading hover:bg-bg-alt transition-colors duration-fast"
                  title="Buscar producto del catálogo"
                >
                  Catálogo
                </button>
                <button
                  type="button"
                  onClick={() => { setCreandoItemLibre(true); setItemLibreEsRef(false); setMenuAñadirAbierto(false) }}
                  className="w-full text-left px-4 py-2 text-xs text-text-heading hover:bg-bg-alt transition-colors duration-fast"
                  title="Agregar ítem especial o a medida"
                >
                  Ítem Libre
                </button>
                <button
                  type="button"
                  onClick={() => { setCreandoGrupoPadreId(null); setNombreNuevoGrupo(''); setMenuAñadirAbierto(false) }}
                  className="w-full text-left px-4 py-2 text-xs text-text-heading hover:bg-bg-alt transition-colors duration-fast"
                  title="Agrupar ítems (Grupo → Subgrupo → Ítems)"
                >
                  Grupo
                </button>
                <div className="border-t border-border-subtle my-1" />
                <button
                  type="button"
                  onClick={() => { setCrearProducto({}); setMenuAñadirAbierto(false) }}
                  className="w-full text-left px-4 py-2 text-xs text-text-heading hover:bg-bg-alt transition-colors duration-fast"
                  title="Crear producto nuevo en el catálogo"
                >
                  Crear producto
                </button>
              </div>
            )}
          </div>
        </div>

        {creandoGrupoPadreId === null && (
          <div className="flex items-center gap-2 mb-3">
            <input
              type="text"
              autoFocus
              value={nombreNuevoGrupo}
              onChange={(e) => setNombreNuevoGrupo(e.target.value)}
              placeholder="Nombre del grupo (ej: Cocina alta, Módulos bajos)"
              className="flex-1 rounded-sm border border-border-subtle bg-bg-paper px-2.5 py-1.5 text-xs text-text-heading focus:border-brand focus:outline-none"
            />
            <Button
              variant="primary"
              size="md"
              disabled={!nombreNuevoGrupo.trim()}
              onClick={async () => {
                await store.gruposItem.crear(espacioVarianteId, nombreNuevoGrupo.trim(), null)
                setCreandoGrupoPadreId(undefined)
                setNombreNuevoGrupo('')
              }}
            >
              Crear
            </Button>
            <Button variant="ghost" size="md" onClick={() => setCreandoGrupoPadreId(undefined)}>Cancelar</Button>
          </div>
        )}

        {itemsContractuales.length === 0 && modoBusquedaItem !== 'normal' && (
          <p className="text-sm text-text-muted py-2 italic">Sin ítems en esta variante.</p>
        )}

        {modoBusquedaItem === 'normal' && (
          <EstanciaBusquedaCatalogo
            espacioVarianteId={espacioVarianteId}
            catalogo={catalogo}
            busquedaEsReferencial={busquedaEsReferencial}
            setBusquedaEsReferencial={setBusquedaEsReferencial}
            grupoAñadiendo={grupoAñadiendo}
            setGrupoAñadiendo={setGrupoAñadiendo}
            setModoBusquedaItem={setModoBusquedaItem}
            setCrearProducto={setCrearProducto}
          />
        )}
        
        {(() => {
          const renderItemRow = (item: ItemVariante) => (
            <EstanciaItemFila
              key={item.id}
              item={item}
              productMap={productMap}
              itemsSeleccionados={itemsSeleccionados}
              toggleItemSelection={toggleItemSelection}
              setModalItemId={setModalItemId}
              actualizarItem={actualizarItem}
              actualizarComentario={actualizarComentario}
              itemDropdownAbierto={itemDropdownAbierto}
              setItemDropdownAbierto={setItemDropdownAbierto}
              setItemAnidando={setItemAnidando}
              modoPlantilla={esPlantilla}
            />
          )

          // t-157: nodo de grupo/subgrupo — se llama a sí mismo para los subgrupos (recursión
          // libre, sin límite de profundidad, igual que `modulos.padreId` pero en tabla separada).
          const renderGrupoNodo = (grupo: GrupoItem): ReactElement => (
            <EstanciaGrupoNodo
              key={grupo.id}
              grupo={grupo}
              espacioVarianteId={espacioVarianteId}
              hijosDe={hijosDe}
              itemsDelGrupo={itemsDelGrupo}
              renderItemRow={renderItemRow}
              creandoGrupoPadreId={creandoGrupoPadreId}
              setCreandoGrupoPadreId={setCreandoGrupoPadreId}
              nombreNuevoGrupo={nombreNuevoGrupo}
              setNombreNuevoGrupo={setNombreNuevoGrupo}
              setModoBusquedaItem={setModoBusquedaItem}
              setBusquedaEsReferencial={setBusquedaEsReferencial}
              setGrupoAñadiendo={setGrupoAñadiendo}
              setContenedorModal={setContenedorModal}
              setCrearProducto={setCrearProducto}
              modoPlantilla={esPlantilla}
            />
          )

          const hayGrupos = grupos.length > 0

          return (
            <>
              {gruposRaiz.map((g) => renderGrupoNodo(g))}
              {hayGrupos && itemsSinGrupo.length > 0 && (
                <div className="mt-1">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-text-muted mb-1">Sin grupo</p>
                  {itemsSinGrupo.map(renderItemRow)}
                </div>
              )}
              {!hayGrupos && itemsContractuales.map(renderItemRow)}

              {/* t-160 (2026-10-29): menú de acciones en lote — componente reutilizable */}
              <BulkActionsBar
                selectedCount={itemsSeleccionados.size}
                selectedItems={itemsSeleccionados}
                items={items}
                onMove={(ids) => {
                  ids.forEach((id) => {
                    const item = items.find((i) => i.id === id)
                    if (item) {
                      actualizarItem(id, 'esReferencial', !item.esReferencial)
                    }
                  })
                  clearItemSelection()
                }}
                onDelete={(ids) => {
                  ids.forEach((id) => {
                    void store.items.eliminar(id)
                  })
                  clearItemSelection()
                }}
                onClear={clearItemSelection}
              />
            </>
          )
        })()}
      </div>

      <EstanciaPresupuesto
        itemsReferenciales={itemsReferenciales}
        totalReferencial={totalReferencial}
        productMap={productMap}
        itemsSeleccionados={itemsSeleccionados}
        toggleItemSelection={toggleItemSelection}
        setModalItemId={setModalItemId}
        actualizarItem={actualizarItem}
        actualizarComentario={actualizarComentario}
        itemDropdownAbierto={itemDropdownAbierto}
        setItemDropdownAbierto={setItemDropdownAbierto}
        setModoBusquedaItem={setModoBusquedaItem}
        setBusquedaEsReferencial={setBusquedaEsReferencial}
      />

      <EstanciaModalesItem
        item={modalItem}
        producto={modalProd}
        catalogo={catalogo}
        grupos={grupos}
        setModalItemId={setModalItemId}
        setProductoAEditar={setProductoAEditar}
        contenedorModal={contenedorModal}
        setContenedorModal={setContenedorModal}
        itemAnidando={itemAnidando}
        setItemAnidando={setItemAnidando}
        modoPlantilla={esPlantilla}
      />

      <EstanciaModalesAlta
        espacioVarianteId={espacioVarianteId}
        proyectoId={proyectoId}
        crearProducto={crearProducto}
        setCrearProducto={setCrearProducto}
        productoAEditar={productoAEditar}
        setProductoAEditar={setProductoAEditar}
        creandoItemLibre={creandoItemLibre}
        setCreandoItemLibre={setCreandoItemLibre}
        itemLibreNombre={itemLibreNombre}
        setItemLibreNombre={setItemLibreNombre}
        itemLibreCantidad={itemLibreCantidad}
        setItemLibreCantidad={setItemLibreCantidad}
        itemLibrePrecio={itemLibrePrecio}
        setItemLibrePrecio={setItemLibrePrecio}
        itemLibreEsRef={itemLibreEsRef}
        setItemLibreEsRef={setItemLibreEsRef}
        grupoAñadiendo={grupoAñadiendo}
        setGrupoAñadiendo={setGrupoAñadiendo}
        modoPlantilla={esPlantilla}
      />
    </>
  )
}
