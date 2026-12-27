'use client'

import { useState, useMemo, useEffect, useRef } from 'react'
import { Button } from '@/components/veta/button'
import { NumberInput } from '@/components/veta/number-input'
import { Plus } from 'lucide-react'
import { type ProductoCatalogo, type ItemVariante, type EspacioVariante, type GrupoItem, type ContenedorDescriptivo, type PlantillaEspacio } from '@/lib/data'
import { useCotizadorCompat } from '@/lib/data/queries/cotizador-compat'
import { useIsMobile } from '@/lib/hooks/useMediaQuery'
import { parseNum } from '@/lib/cotizador/tarifas'
import { SeccionArtefactosEspacio } from './BloqueContextoEspacio'
import { useFormDetallesEspacio, SeccionTextoEspacio, SeccionImagenesEspacio, SeccionAcabadosEspacio } from './FormDetallesEspacio'
import { SeccionColapsable } from './SeccionColapsable'
import { PresupuestoReferencial } from './PresupuestoReferencial'
import { ModalesItemVariante } from './ModalesItemVariante'
import { BuscadorCatalogoItem } from './BuscadorCatalogoItem'
import { FilaItemContrato } from './FilaItemContrato'
import { GrupoItemNodo } from './GrupoItemNodo'
import { useItemLibreVariante } from './useItemLibreVariante'
export { extensionArchivoUrl } from './BloqueContextoEspacio'
import { BulkActionsBar } from '@/components/cotizador/BulkActionsBar'
import { useItemSelection } from '@/lib/hooks/useItemSelection'
import { formatCurrency } from '@/lib/utils/format'
import { montosManoObra } from '@/lib/propuesta/mano-obra'
import { totalesEspacio } from '@/lib/propuesta/resumen-costos'
import { useToast } from '@/components/veta/toast-provider'
import { listarPlantillasEspacioAction } from '@/lib/data/actions/core'
import { Modal } from '@/components/veta/modal'
/**
 * Contenido de UNA variante (la seleccionada en las tabs del EspacioGroup).
 * Sin borde/collapse propio — ese lo maneja el contenedor.
 */
export function VarianteContenido({
  espacio,
  catalogo,
  jornadas,
  onUpdateJornadas,
  tarifas,
  proyectoId,
}: {
  espacio: EspacioVariante
  catalogo: ProductoCatalogo[]
  jornadas: { dev: string; ens: string; inst: string }
  onUpdateJornadas: (espacioId: string, campo: 'dev' | 'ens' | 'inst', valor: string) => void
  tarifas: { tarifaDev: number; tarifaAssembly: number; tarifaInstall: number }
  proyectoId: string
}) {
  const { store } = useCotizadorCompat()
  const isMobile = useIsMobile()
  // Lectura de items desde el snapshot TanStack Query (B2, plan_cotizador_tanstack_query.md).
  const items = store.items.porVariante(espacio.id)
  const productMap = useMemo(() => new Map(catalogo.map((p) => [p.id, p])), [catalogo])
  const itemsContractuales = items.filter((it) => !it.esReferencial)
  const itemsReferenciales = items.filter((it) => it.esReferencial)
  const subtotalItems = itemsContractuales.reduce((s, it) => s + parseNum(it.totalLinea), 0)
  const totalReferencial = itemsReferenciales.reduce((s, it) => s + parseNum(it.totalLinea), 0)

  // t-175 (2026-09-30): acabados del espacio (reemplaza espacio.colores jsonb), resueltos
  // contra el catálogo para mostrar el nombre en el resumen colapsado de la tarjeta.
  const catalogoAcabadosDisponibles = store.catalogoAcabados.listar()
  const acabadosDelEspacio = store.espacioVarianteAcabados.porEspacio(espacio.id)
  const nombresAcabadosDelEspacio = acabadosDelEspacio
    .map((a) => catalogoAcabadosDisponibles.find((c) => c.id === a.acabadoId)?.nombre)
    .filter((n): n is string => Boolean(n))

  // t-157 (2026-09-10): árbol Espacio → Grupo → Subgrupo → Ítems. Los grupos son opcionales —
  // sin ninguno creado, el render de abajo es idéntico al de antes (lista plana).
  const grupos = store.gruposItem.porEspacio(espacio.id)
  const gruposRaiz = grupos.filter((g) => !g.padreId).sort((a, b) => a.orden - b.orden)
  const itemsSinGrupo = itemsContractuales.filter((it) => !it.grupoItemId)

  const [zoomFotosArtefacto, setZoomFotosArtefacto] = useState<{ urls: string[]; index: number } | null>(null)
  // 2026-09-30 (diagnóstico UX): antes 'normal' y 'referencial' eran dos botones gemelos
  // ("+ Buscar" y "+ Ítem ref") en dos secciones distintas de la pantalla, sin más diferencia
  // visual que el texto -- causa confirmada de que ítems reales terminaran marcados como
  // referenciales por error (feedback directo de Javier: "casi nunca se usa [referencial] y
  // sí me ha hecho equivocarme"). Un solo modo de búsqueda + un checkbox explícito (ver más
  // abajo) reemplaza los dos botones por un único camino.
  const [modoBusquedaItem, setModoBusquedaItem] = useState<'off' | 'normal'>('off')
  const [busquedaEsReferencial, setBusquedaEsReferencial] = useState(false)
  // O3 (propuesta cotizador, F1): cada subsección del espacio tiene su propio estado
  // colapsado (SeccionColapsable). Solo "Detalle de espacio (texto)" arranca abierta. Los
  // detalles (texto, imágenes, acabados) comparten un único hook para que sus autoguardados
  // sigan siendo los mismos y no se re-hidraten al abrir o cerrar una subsección. Las
  // subsecciones colapsadas siguen montadas (solo ocultas), así el estado no guardado persiste.
  const formDetalles = useFormDetallesEspacio(espacio)
  const itemLibre = useItemLibreVariante()
  const [modalItemId, setModalItemId] = useState<string | null>(null)
  const [contenedorModal, setContenedorModal] = useState<{
    grupoId: string
    contenedor: ContenedorDescriptivo | null
    cargando: boolean
    error: string | null
  } | null>(null)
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
  const { mostrarInfo } = useToast()
  const [mostrarPlantillasCatalogo, setMostrarPlantillasCatalogo] = useState(false)
  const [plantillasCatalogo, setPlantillasCatalogo] = useState<PlantillaEspacio[]>([])
  const cargarPlantillas = async () => {
    try {
      const plantillas = await listarPlantillasEspacioAction()
      setPlantillasCatalogo(plantillas)
    } catch {
      mostrarInfo('No se pudo cargar el catálogo de plantillas.')
    }
  }

  const artefactosList = store.artefactos.porEspacio(espacio.id)
  const cantImagenes = formDetalles.fotosEspacio.length + formDetalles.fotosDisenio.length + formDetalles.fotosReferencia.length
  const artefactosPendientes = artefactosList.some((a) => a.requiereVerificacion)

  const modalItem = modalItemId ? items.find((i) => i.id === modalItemId) : undefined
  const modalProd = modalItem?.catalogoId ? productMap.get(modalItem.catalogoId) : undefined

  const { total: moSubtotal } = montosManoObra(jornadas, tarifas)
  // O6/F2: totales del espacio desde la función compartida (materiales sin referenciales + MO).
  const totalesDelEspacio = totalesEspacio(items, montosManoObra(jornadas, tarifas))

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
    <div className="border-t border-border-subtle px-4 py-3 space-y-3">
      {/* Orden O3: texto (abierta por defecto) → ítems → imágenes → acabados → artefactos → resto */}
      <SeccionColapsable
        primera
        titulo="Detalle de espacio (texto)"
        resumen={espacio.descripcion ? 'Con texto' : 'Sin texto'}
        abiertaPorDefecto
      >
        <SeccionTextoEspacio form={formDetalles} />
      </SeccionColapsable>

      {/* Items (Tabla) — solo el objeto de contrato real; los referenciales viven abajo, en su propia zona */}
      <SeccionColapsable
        titulo="Ítems"
        resumen={`${itemsContractuales.length} · ${formatCurrency(subtotalItems)}`}
      >
        <div>
          <div className="flex items-center justify-end mb-2">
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
              className="flex items-center gap-1 px-2 py-1 rounded border border-border-subtle hover:border-gold-400 hover:bg-bg-alt text-text-muted hover:text-gold-600 transition-all duration-fast"
              title="Más opciones (Crear producto, Agrupar)"
            >
              <Plus size={14} /> añadir otro
            </button>
            <Button
              variant="ghost"
              size="md"
              onClick={() => { cargarPlantillas(); setMostrarPlantillasCatalogo(true) }}
              className="text-xs"
              title="Cargar una plantilla de catálogo dentro de este espacio"
            >
              Añadir grupo
            </Button>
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
                  onClick={() => { itemLibre.setCreando(true); itemLibre.setEsRef(false); setMenuAñadirAbierto(false) }}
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
                  Agrupar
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

          {mostrarPlantillasCatalogo && (
            <Modal open={true} onClose={() => setMostrarPlantillasCatalogo(false)} title="Seleccionar plantilla del catálogo para insertar en este espacio">
              <div className="space-y-4">
                {plantillasCatalogo.length === 0 ? (
                  <p className="text-xs text-text-muted">Cargando plantillas...</p>
                ) : plantillasCatalogo.map((p) => (
                  <div key={p.id} className="flex items-center justify-between rounded border border-border-subtle bg-bg-paper p-3">
                    <h4 className="text-xs font-bold text-text-heading">{p.nombre}</h4>
                    <Button variant="primary" size="md" onClick={async () => {
                      try {
                        await store.espacios.insertarPlantillaEnVariante(p.id, espacio.id)
                        mostrarInfo(`Plantilla "${p.nombre}" insertada en el espacio.`)
                        setMostrarPlantillasCatalogo(false)
                      } catch {
                        mostrarInfo('No se pudo insertar la plantilla.')
                      }
                    }}>Insertar</Button>
                  </div>
                ))}
              </div>
            </Modal>
          )}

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
                await store.gruposItem.crear(espacio.id, nombreNuevoGrupo.trim(), null)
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
          <BuscadorCatalogoItem
            isMobile={isMobile}
            catalogo={catalogo}
            espacioId={espacio.id}
            store={store}
            busquedaEsReferencial={busquedaEsReferencial}
            setBusquedaEsReferencial={setBusquedaEsReferencial}
            grupoAñadiendo={grupoAñadiendo}
            setGrupoAñadiendo={setGrupoAñadiendo}
            setCrearProducto={setCrearProducto}
            onCerrar={() => setModoBusquedaItem('off')}
          />
          )}
        
        {(() => {
          const renderItemRow = (item: ItemVariante) => (
            <FilaItemContrato
              key={item.id}
              item={item}
              productMap={productMap}
              isMobile={isMobile}
              itemsSeleccionados={itemsSeleccionados}
              toggleItemSelection={toggleItemSelection}
              itemDropdownAbierto={itemDropdownAbierto}
              setItemDropdownAbierto={setItemDropdownAbierto}
              setModalItemId={setModalItemId}
              setItemAnidando={setItemAnidando}
              actualizarItem={actualizarItem}
              actualizarComentario={actualizarComentario}
              onEliminar={async (id) => { await store.items.eliminar(id) }}
            />
          )

          // t-157: nodo de grupo/subgrupo — se llama a sí mismo para los subgrupos (recursión
          // libre, sin límite de profundidad, igual que `modulos.padreId` pero en tabla separada).
          const renderGrupoNodo = (grupo: GrupoItem) => (
            <GrupoItemNodo
              key={grupo.id}
              grupo={grupo}
              grupos={grupos}
              itemsContractuales={itemsContractuales}
              espacioId={espacio.id}
              store={store}
              nombreNuevoGrupo={nombreNuevoGrupo}
              setNombreNuevoGrupo={setNombreNuevoGrupo}
              creandoGrupoPadreId={creandoGrupoPadreId}
              setCreandoGrupoPadreId={setCreandoGrupoPadreId}
              setContenedorModal={setContenedorModal}
              setCrearProducto={setCrearProducto}
              setModoBusquedaItem={setModoBusquedaItem}
              setBusquedaEsReferencial={setBusquedaEsReferencial}
              setGrupoAñadiendo={setGrupoAñadiendo}
              renderItemRow={renderItemRow}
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
      </SeccionColapsable>

      <SeccionColapsable
        titulo="Imágenes"
        resumen={`${cantImagenes}/3`}
      >
        <SeccionImagenesEspacio form={formDetalles} />
      </SeccionColapsable>

      <SeccionColapsable
        titulo="Colores y acabados"
        resumen={nombresAcabadosDelEspacio.join(', ') || 'Sin acabados'}
      >
        <SeccionAcabadosEspacio form={formDetalles} />
      </SeccionColapsable>

      <SeccionColapsable
        titulo="Artefactos del espacio"
        resumen={`${artefactosList.length} artefacto(s)${artefactosPendientes ? ' · pendiente' : ''}`}
      >
        <SeccionArtefactosEspacio
          espacioId={espacio.id}
          artefactosList={artefactosList}
          onAbrirZoomFotos={setZoomFotosArtefacto}
        />
      </SeccionColapsable>

      <PresupuestoReferencial
        itemsReferenciales={itemsReferenciales}
        totalReferencial={totalReferencial}
        productMap={productMap}
        itemsSeleccionados={itemsSeleccionados}
        onToggleSeleccion={toggleItemSelection}
        itemDropdownAbierto={itemDropdownAbierto}
        onSetItemDropdownAbierto={setItemDropdownAbierto}
        onAbrirItem={setModalItemId}
        onAbrirBusquedaReferencial={() => { setModoBusquedaItem('normal'); setBusquedaEsReferencial(true) }}
        onActualizarItem={actualizarItem}
        onActualizarComentario={actualizarComentario}
        onEliminarItem={async (id) => { await store.items.eliminar(id) }}
      />

      {/* Subtotal Espacio (Materiales + MO) */}
      <SeccionColapsable
        titulo="Subtotal Espacio"
        resumen={formatCurrency(totalesDelEspacio.total)}
      >
        <div>
          <div className="flex justify-between text-sm">
            <span className="text-text-muted">Materiales</span>
            <span className="font-mono text-text-heading">{formatCurrency(totalesDelEspacio.materiales)}</span>
          </div>
          <div className="flex justify-between text-sm mt-1">
            <span className="text-text-muted">Mano de Obra</span>
            <span className="font-mono text-text-heading">{formatCurrency(totalesDelEspacio.manoObra)}</span>
          </div>
          <div className="flex justify-between text-sm font-semibold mt-1 border-t border-border-subtle pt-2">
            <span className="text-text-heading">Total Espacio</span>
            <span className="font-mono text-text-heading">{formatCurrency(totalesDelEspacio.total)}</span>
          </div>
        </div>
      </SeccionColapsable>

      <SeccionColapsable
        titulo="Jornadas de Mano de Obra"
        resumen={formatCurrency(moSubtotal)}
      >
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 sm:gap-2">
          <NumberInput
            label="Desarrollo"
            step="0.5"
            min="0"
            className="w-full sm:w-24 h-12 sm:h-8 text-right font-mono"
            value={jornadas.dev}
            onChange={(v) => onUpdateJornadas(espacio.id, 'dev', v)}
            aria-label={`Jornadas desarrollo ${espacio.nombreEspacio}`}
          />
          <NumberInput
            label="Ensamblaje"
            step="0.5"
            min="0"
            className="w-full sm:w-24 h-12 sm:h-8 text-right font-mono"
            value={jornadas.ens}
            onChange={(v) => onUpdateJornadas(espacio.id, 'ens', v)}
            aria-label={`Jornadas ensamblaje ${espacio.nombreEspacio}`}
          />
          <NumberInput
            label="Instalación"
            step="0.5"
            min="0"
            className="w-full sm:w-24 h-12 sm:h-8 text-right font-mono"
            value={jornadas.inst}
            onChange={(v) => onUpdateJornadas(espacio.id, 'inst', v)}
            aria-label={`Jornadas instalación ${espacio.nombreEspacio}`}
          />
        </div>
          <div className="mt-2 flex justify-between items-center border-t border-border-subtle pt-2">
            <span className="text-[11px] text-text-muted">Total MO (jornadas × tarifa):</span>
            <span className="font-mono text-xs font-medium text-brand">{formatCurrency(moSubtotal)}</span>
          </div>
      </SeccionColapsable>

      <ModalesItemVariante
        store={store}
        espacioId={espacio.id}
        proyectoId={proyectoId}
        catalogo={catalogo}
        grupos={grupos}
        modalItem={modalItem}
        modalProd={modalProd}
        onCerrarModalItem={() => setModalItemId(null)}
        contenedorModal={contenedorModal}
        setContenedorModal={setContenedorModal}
        itemAnidando={itemAnidando}
        setItemAnidando={setItemAnidando}
        crearProducto={crearProducto}
        setCrearProducto={setCrearProducto}
        productoAEditar={productoAEditar}
        setProductoAEditar={setProductoAEditar}
        itemLibre={itemLibre}
        grupoAñadiendo={grupoAñadiendo}
        setGrupoAñadiendo={setGrupoAñadiendo}
        zoomFotosArtefacto={zoomFotosArtefacto}
        setZoomFotosArtefacto={setZoomFotosArtefacto}
      />
    </div>
  )
}
