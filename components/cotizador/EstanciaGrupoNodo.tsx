'use client'

import { useState, type ReactElement } from 'react'
import { DropdownMenu, type DropdownMenuItem } from '@/components/veta/dropdown-menu'
import { Button } from '@/components/veta/button'
import { useToast } from '@/components/veta/toast-provider'
import { GrupoDescripcionEditor } from '@/components/cotizador/GrupoDescripcionEditor'
import { RenombrarGrupoModal } from '@/components/cotizador/RenombrarGrupoModal'
import { duplicarGrupoAction, actualizarGrupoItemAction, obtenerContenedorDescriptivoGrupoAction } from '@/lib/data/actions/core'
import { useCotizadorCompat } from '@/lib/data/queries/cotizador-compat'
import type { GrupoItem, ItemVariante } from '@/lib/data'
import type { ContenedorModalEstado } from './estancia-tipos'

export interface EstanciaGrupoNodoProps {
  grupo: GrupoItem
  espacioVarianteId: string
  hijosDe: (padreId: string) => GrupoItem[]
  itemsDelGrupo: (grupoId: string) => ItemVariante[]
  renderItemRow: (item: ItemVariante) => ReactElement
  creandoGrupoPadreId: string | null | undefined
  setCreandoGrupoPadreId: (valor: string | null | undefined) => void
  nombreNuevoGrupo: string
  setNombreNuevoGrupo: (valor: string) => void
  setModoBusquedaItem: (modo: 'off' | 'normal') => void
  setBusquedaEsReferencial: (valor: boolean) => void
  setGrupoAñadiendo: (grupoId: string | null) => void
  setContenedorModal: (valor: ContenedorModalEstado | null) => void
  setCrearProducto: (valor: { descripcion?: string } | null) => void
  /** Destino plantilla: el grupo no tiene publicación, clonado, detalles ni descripción; solo renombrar y eliminar. */
  modoPlantilla: boolean
}

/** Acciones del menú de grupo que existen en una plantilla. El resto depende de un proyecto. */
const ACCIONES_GRUPO_PLANTILLA = ['editar-grupo', 'eliminar-grupo']

/** Nodo de grupo/subgrupo de la estancia (recursivo). Extraído de VarianteContenido. */
export function EstanciaGrupoNodo({
  grupo,
  espacioVarianteId,
  hijosDe,
  itemsDelGrupo,
  renderItemRow,
  creandoGrupoPadreId,
  setCreandoGrupoPadreId,
  nombreNuevoGrupo,
  setNombreNuevoGrupo,
  setModoBusquedaItem,
  setBusquedaEsReferencial,
  setGrupoAñadiendo,
  setContenedorModal,
  setCrearProducto,
  modoPlantilla,
}: EstanciaGrupoNodoProps) {
  const { store } = useCotizadorCompat()
  const { mostrarError } = useToast()
  const [renombrando, setRenombrando] = useState(false)
    const hijos = hijosDe(grupo.id)
    const itemsPropios = itemsDelGrupo(grupo.id)
    return (
      <div key={grupo.id} className="mb-2 ml-3">
        {/* t-160: Toolbar de grupo — diseñada para agregar items dentro de este grupo */}
        <div className="flex items-center justify-between gap-2 border-l-3 border-gold-400 bg-bg-raised/30 px-3 py-2">
          <span className="text-xs font-semibold text-text-heading truncate">{grupo.nombre}</span>
          <div className="flex items-center gap-2 flex-shrink-0">
            <DropdownMenu
              items={([
                {
                  id: 'editar-grupo',
                  label: 'Editar nombre',
                  onClick: async () => {
                    if (!modoPlantilla) {
                      setNombreNuevoGrupo(grupo.nombre)
                      return
                    }
                    setRenombrando(true)
                  },
                  title: 'Editar nombre del grupo',
                },
                {
                  id: 'clonar-grupo',
                  label: 'Clonar grupo',
                  onClick: async () => {
                    if (!confirm("¿Clonar este grupo y sus ítems?")) return
                    const clonado = await duplicarGrupoAction(grupo.id)
                    if (clonado) {
                      // refresh handled by store reactivity
                    }
                  },
                  title: 'Clonar grupo y sus ítems',
                },
                {
                  id: 'publicar-grupo',
                  label: 'Publicar grupo',
                  variant: 'secondary',
                  disabled: grupo.estado === 'permanente',
                  onClick: async () => {
                    await actualizarGrupoItemAction(grupo.id, { estado: 'permanente' })
                  },
                  title: grupo.estado === 'permanente' ? 'Ya está publicado' : 'Publicar grupo',
                },
                {
                  id: 'detalles-grupo',
                  label: 'Detalles',
                  onClick: async () => {
                    setContenedorModal({ grupoId: grupo.id, contenedor: null, cargando: true, error: null })
                    try {
                      const contenedor = await Promise.race([
                        obtenerContenedorDescriptivoGrupoAction(grupo.id),
                        new Promise<never>((_, reject) =>
                          setTimeout(() => reject(new Error('La consulta tardó demasiado. Revisa tu conexión e intenta de nuevo.')), 15000),
                        ),
                      ])
                      setContenedorModal({
                        grupoId: grupo.id,
                        contenedor: contenedor ?? null,
                        cargando: false,
                        error: null,
                      })
                    } catch (err) {
                      setContenedorModal({
                        grupoId: grupo.id,
                        contenedor: null,
                        cargando: false,
                        error: err instanceof Error ? err.message : 'No se pudieron cargar los detalles.',
                      })
                    }
                  },
                  title: 'Ver detalles del grupo',
                },
                {
                  id: 'convertir-grupo',
                  label: 'Convertir a producto',
                  variant: 'secondary',
                  onClick: () => {
                    setCrearProducto({})
                    setContenedorModal(null)
                  },
                  title: 'Convertir grupo a producto del catálogo',
                },
                {
                  id: 'eliminar-grupo',
                  label: 'Eliminar grupo',
                  variant: 'destructive',
                  onClick: async () => {
                    const ok = await store.gruposItem.eliminar(grupo.id)
                    if (!ok) mostrarError('No se puede eliminar: este grupo tiene subgrupos dentro. Elimínalos primero.')
                    setContenedorModal(null)
                  },
                  title: 'Eliminar grupo (los ítems pasan a Sin grupo)',
                },
              ] satisfies DropdownMenuItem[]).filter((accion) => !modoPlantilla || ACCIONES_GRUPO_PLANTILLA.includes(accion.id))}
              menuWidth="w-56"
            />
            <Button
              variant="secondary"
              size="md"
              className="text-xs h-6"
              onClick={() => {
                setModoBusquedaItem('normal')
                setBusquedaEsReferencial(false)
                setGrupoAñadiendo(grupo.id)
              }}
              title="Agregar item dentro de este grupo"
            >
              + Item
            </Button>

            {/* Menú de opciones del grupo */}
            <button
              type="button"
              onClick={() => { setCreandoGrupoPadreId(grupo.id); setNombreNuevoGrupo('') }}
              className="text-[11px] text-gold-600 hover:text-gold-700 px-1.5 py-0.5 rounded transition-colors duration-fast"
              title="Crear subgrupo dentro de este grupo"
            >
              + Sub
            </button>
          </div>
        </div>
        {renombrando && (
          <RenombrarGrupoModal
            nombreActual={grupo.nombre}
            onClose={() => setRenombrando(false)}
            onGuardar={async (nombre) => {
              setRenombrando(false)
              await store.gruposItem.actualizar(grupo.id, { nombre })
            }}
          />
        )}
        {!modoPlantilla && <GrupoDescripcionEditor grupoId={grupo.id} />}
        {creandoGrupoPadreId === grupo.id && (
          <div className="flex items-center gap-2 mt-2 ml-2">
            <input
              type="text"
              autoFocus
              value={nombreNuevoGrupo}
              onChange={(e) => setNombreNuevoGrupo(e.target.value)}
              placeholder="Nombre del subgrupo"
              className="flex-1 rounded-sm border border-border-subtle bg-bg-paper px-2 py-1 text-xs text-text-heading focus:border-brand focus:outline-none"
            />
            <Button
              variant="primary"
              size="md"
              disabled={!nombreNuevoGrupo.trim()}
              onClick={async () => {
                await store.gruposItem.crear(espacioVarianteId, nombreNuevoGrupo.trim(), grupo.id)
                setCreandoGrupoPadreId(undefined)
                setNombreNuevoGrupo('')
              }}
            >
              Crear
            </Button>
            <Button variant="ghost" size="md" onClick={() => setCreandoGrupoPadreId(undefined)}>Cancelar</Button>
          </div>
        )}
        <div className="pl-2 mt-1">
          {itemsPropios.map(renderItemRow)}
          {hijos.map((h) => (
            <EstanciaGrupoNodo
              key={h.id}
              grupo={h}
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
              modoPlantilla={modoPlantilla}
            />
          ))}
        </div>
      </div>
    )
}
