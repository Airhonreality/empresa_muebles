'use client'

import { useState, useRef, memo } from 'react'
import { Button } from '@/components/veta/button'
import { Modal } from '@/components/veta/modal'

import { type ProductoCatalogo, type EspacioVariante } from '@/lib/data'
import { useCotizadorCompat } from '@/lib/data/queries/cotizador-compat'
import { TIPOS_ESPACIO } from '@/lib/catalogos/tipos-espacio'
import { useToast } from '@/components/veta/toast-provider'
import { useGuardarEspacioComoPlantillaMutation } from '@/lib/data/queries/usePlantillasQueries'
import { parseNum } from '@/lib/cotizador/tarifas'
import { formatCurrency } from '@/lib/utils/format'
import { VarianteContenido } from './VarianteContenido'

/**
 * Contenedor de un "espacio" (nombreEspacio) — puede tener varias variantes
 * alternativas (una activa, REGISTRO_DE_ENTIDADES). Las variantes son tabs
 * DENTRO de esta tarjeta, no tarjetas hermanas — la variante es un branch del
 * espacio, no un espacio distinto (AUDITORÍA 2, hallazgo 1).
 */
export function EspacioGroup({
  nombreEspacio,
  variantes,
  expandido,
  onToggle,
  catalogo,
  jornadasMap,
  onUpdateJornadas,
  tarifas,
  proyectoId,
}: {
  nombreEspacio: string
  variantes: EspacioVariante[]
  expandido: boolean
  onToggle: (nombreEspacio: string) => void
  catalogo: ProductoCatalogo[]
  jornadasMap: Record<string, { dev: string; ens: string; inst: string }>
  onUpdateJornadas: (espacioId: string, campo: 'dev' | 'ens' | 'inst', valor: string) => void
  tarifas: { tarifaDev: number; tarifaAssembly: number; tarifaInstall: number }
  proyectoId: string
}) {
  const { store } = useCotizadorCompat()
  const varianteActiva = variantes.find((v) => v.activa) ?? variantes[0]
  const [tabId, setTabId] = useState(varianteActiva.id)
  const variante = variantes.find((v) => v.id === tabId) ?? varianteActiva
  const esTabActiva = variante.id === varianteActiva.id

  const [editandoNombre, setEditandoNombre] = useState(false)
  const [nombreTemp, setNombreTemp] = useState(nombreEspacio)
  const [mostrarMenuDuplicar, setMostrarMenuDuplicar] = useState(false)
  const [eliminandoEspacio, setEliminandoEspacio] = useState(false)
  const { mostrarError, mostrarInfo } = useToast()
  const guardarPlantilla = useGuardarEspacioComoPlantillaMutation()
  const [mostrarGuardarPlantilla, setMostrarGuardarPlantilla] = useState(false)
  const [nombrePlantillaTemp, setNombrePlantillaTemp] = useState('')

  // Copia la variante activa (grupos, subgrupos e ítems) como plantilla reutilizable.
  const guardarComoPlantilla = async () => {
    const nombre = nombrePlantillaTemp.trim()
    if (!nombre || guardarPlantilla.isPending) return
    try {
      await guardarPlantilla.mutateAsync({ espacioId: varianteActiva.id, nombre })
      setMostrarGuardarPlantilla(false)
      mostrarInfo(`Plantilla "${nombre}" guardada.`)
    } catch (err) {
      mostrarError(err instanceof Error ? err.message : 'No se pudo guardar la plantilla. Intenta de nuevo.')
    }
  }

  // El total del header refleja siempre la variante ACTIVA (la que cuenta),
  // no la que se estǸ mirando en ese momento �?" cambiar de tab para comparar
  // no debe mover el nǧmero que ve el resto de la pantalla.
  const itemsActivos = store.items.porVariante(varianteActiva.id)
  const totalGrupo = itemsActivos
    .filter((it) => !it.esReferencial)
    .reduce((s, it) => s + parseNum(it.totalLinea), 0)

  // Escape cancela: el blur que dispara el desmontaje del input no debe guardar el valor descartado.
  const cancelandoNombreRef = useRef(false)
  const guardarNombreGrupo = async () => {
    if (cancelandoNombreRef.current) { cancelandoNombreRef.current = false; return }
    const valor = nombreTemp.trim()
    setEditandoNombre(false)
    if (valor && valor !== nombreEspacio) {
      await Promise.all(variantes.map((v) => store.espacios.actualizar(v.id, { nombreEspacio: valor })))
    }
  }
  const cancelarNombreGrupo = () => {
    cancelandoNombreRef.current = true
    setNombreTemp(nombreEspacio)
    setEditandoNombre(false)
  }

  // P4 (ZN-003): renombrado en línea de la variante seleccionada.
  const [editandoNombreVariante, setEditandoNombreVariante] = useState(false)
  const [nombreVarianteTemp, setNombreVarianteTemp] = useState('')
  const iniciarEditarNombreVariante = (v: EspacioVariante) => {
    setNombreVarianteTemp(v.nombreVariante)
    setEditandoNombreVariante(true)
  }
  const cancelandoVarianteRef = useRef(false)
  const guardarNombreVariante = async (v: EspacioVariante) => {
    if (cancelandoVarianteRef.current) { cancelandoVarianteRef.current = false; return }
    const valor = nombreVarianteTemp.trim()
    setEditandoNombreVariante(false)
    if (valor && valor !== v.nombreVariante) {
      await store.espacios.actualizar(v.id, { nombreVariante: valor })
    }
  }

  // P3 (ZN-003): eliminación de una variante (solo se ofrece sobre variantes inactivas
  // y cuando el grupo tiene más de una variante). Persiste vía DataStore con la misma
  // Guardia de Integridad del servidor; la acción optimista revierte sola si falla.
  const eliminarVarianteUI = async (v: EspacioVariante) => {
    if (v.id === varianteActiva.id || variantes.length <= 1) return
    const ok = await store.espacios.eliminar(v.id)
    if (ok && tabId === v.id) {
      const restante = variantes.filter((x) => x.id !== v.id)
      setTabId(restante[0].id)
    }
  }

  // Eliminación a nivel de ESPACIO (grupo completo): el caso que la UI no cubría —
  // la variante única (que además es la activa) no tenía forma de eliminarse. Borra
  // todas las variantes del grupo en cascada (artefactos → items → variante). La
  // Guardia de Integridad del servidor (BOM/módulos en producción) cae en el primer
  // variante que la incumpla; el resto del grupo no se toca y se informa el motivo.
  const eliminarEspacioGrupo = async () => {
    if (eliminandoEspacio) return
    const cantidad = variantes.length
    const plural = cantidad > 1 ? `sus ${cantidad} variantes, ` : ''
    if (!window.confirm(`¿Eliminar el espacio "${nombreEspacio}"? Se borrarán ${plural}todos sus ítems, artefactos y fotos. Esta acción no se puede deshacer.`)) return
    setEliminandoEspacio(true)
    try {
      for (const v of variantes) {
        await store.espacios.eliminar(v.id)
      }
    } catch (err) {
      const razon = err instanceof Error ? err.message : 'Motivo desconocido.'
      window.alert(`No se pudo eliminar todo el espacio: ${razon}`)
    } finally {
      setEliminandoEspacio(false)
    }
  }

  return (
    <div className={`border-l-4 ${varianteActiva.activa ? 'border-gold-500' : 'border-border-subtle/30'} bg-bg-raised/40 overflow-hidden mb-3`}>
      {/* Encabezado: es un div (no un <button>) porque contiene inputs, select y
          botones. Dentro de un <button> el teclado (Espacio/Enter) y el foco de los
          inputs quedaban capturados por el botón contenedor. Solo el propio
          encabezado responde a Enter/Espacio para expandir/contraer. */}
      <div
        role="button"
        tabIndex={0}
        aria-expanded={expandido}
        onClick={() => onToggle(nombreEspacio)}
        onKeyDown={(e) => {
          if (e.target !== e.currentTarget) return
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onToggle(nombreEspacio) }
        }}
        className="w-full flex flex-wrap items-center justify-between px-4 py-3 text-left hover:bg-bg-alt transition-colors duration-fast cursor-pointer"
      >
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {editandoNombre ? (
            <input
              type="text"
              autoFocus
              value={nombreTemp}
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => setNombreTemp(e.target.value)}
              onFocus={() => { cancelandoNombreRef.current = false }}
              onBlur={guardarNombreGrupo}
              onKeyDown={(e) => {
                // Corta la propagación: el Espacio y el Enter escritos aquí no deben
                // llegar a ningún ancestro con handlers de teclado.
                e.stopPropagation()
                if (e.key === 'Enter') { e.preventDefault(); void guardarNombreGrupo() }
                if (e.key === 'Escape') cancelarNombreGrupo()
              }}
              className="rounded border border-gold-400 bg-bg-paper px-2 py-0.5 font-medium text-text-heading focus:outline-none"
              aria-label="Nombre del espacio"
            />
          ) : (
            <span className="font-medium text-text-heading flex items-center gap-1.5">
              {nombreEspacio}
                <span
                  onClick={(e) => { e.stopPropagation(); setNombreTemp(nombreEspacio); setEditandoNombre(true) }}
                  className="p-1.5 rounded text-text-muted hover:text-gold-600 hover:bg-bg-alt transition-colors duration-fast cursor-pointer"
                  aria-label={`Renombrar ${nombreEspacio}`}
                  title="Renombrar espacio (aplica a todas sus variantes)"
                >
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
                  <path d="M11.5 2.5l2 2L5 13l-2.5.5.5-2.5 8.5-8.5z" strokeLinejoin="round" strokeLinecap="round" />
                </svg>
              </span>
                  <button
                    type="button"
                    disabled={eliminandoEspacio}
                    onClick={(e) => { e.stopPropagation(); void eliminarEspacioGrupo() }}
                    className="p-1.5 rounded text-text-muted hover:text-red-500 hover:bg-bg-alt transition-colors duration-fast disabled:opacity-40 disabled:cursor-not-allowed"
                    aria-label={`Eliminar ${nombreEspacio}`}
                    title="Eliminar espacio (todas sus variantes, ítems y artefactos)"
                  >
                    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
                    <path d="M2.5 4h11M6.2 4V2.6h3.6V4M3.8 4l.65 9.3h7.1L12.2 4" strokeLinecap="round" strokeLinejoin="round" />
                    <path d="M6.6 7v4M9.4 7v4" strokeLinecap="round" />
                  </svg>
                </button>
                  <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); setNombrePlantillaTemp(nombreEspacio); setMostrarGuardarPlantilla(true) }}
                    className="p-1.5 rounded text-text-muted hover:text-gold-600 hover:bg-bg-alt transition-colors duration-fast"
                    aria-label={`Guardar ${nombreEspacio} como plantilla`}
                    title="Guardar como plantilla (copia grupos, subgrupos e ítems de la variante activa)"
                  >
                    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
                    <path d="M4 2.5h8a1 1 0 0 1 1 1V14l-5-3-5 3V3.5a1 1 0 0 1 1-1z" strokeLinejoin="round" />
                  </svg>
                </button>
                </span>
          )}
          <select
            value={varianteActiva.tipoEspacio ?? ''}
            onClick={(e) => e.stopPropagation()}
            onChange={async (e) => {
              const valor = e.target.value || null
              await Promise.all(variantes.map((v) => store.espacios.actualizar(v.id, { tipoEspacio: valor })))
            }}
            className="rounded border border-border-subtle bg-bg-paper px-1.5 py-0.5 text-[11px] text-text-muted hover:text-text-heading focus:border-gold-400 focus:outline-none transition-colors duration-fast"
            aria-label={`Tipo de espacio de ${nombreEspacio}`}
            title="Tipo de espacio — lo hereda Portafolio al publicar"
          >
            <option value="">Sin tipo</option>
            {TIPOS_ESPACIO.map((t) => (
              <option key={t.codigo} value={t.codigo}>{t.label}</option>
            ))}
          </select>
          <button
            type="button"
            onClick={async (e) => { e.stopPropagation(); await store.espacios.actualizar(variante.id, { visibleEnPropuestaPublica: !variante.visibleEnPropuestaPublica }) }}
            className="p-1.5 rounded text-text-muted hover:text-gold-600 hover:bg-bg-alt transition-colors duration-fast"
            aria-label={variante.visibleEnPropuestaPublica ? 'Ocultar de la propuesta pública' : 'Mostrar en la propuesta pública'}
            title={variante.visibleEnPropuestaPublica ? 'Visible en la propuesta pública (PDF + pantalla pública) — clic para ocultar' : 'Oculto de la propuesta pública — clic para mostrar'}
          >
            {variante.visibleEnPropuestaPublica ? (
              <svg width="18" height="18" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3">
                <path d="M1 8s2.5-5 7-5 7 5 7 5-2.5 5-7 5-7-5-7-5z" strokeLinejoin="round" />
                <circle cx="8" cy="8" r="2" />
              </svg>
            ) : (
              <svg width="18" height="18" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3">
                <path d="M2 2l12 12M6.5 6.7A2 2 0 0 0 8 10a2 2 0 0 0 1.4-.6M4 4.2C2.4 5.3 1 8 1 8s2.5 5 7 5c1.3 0 2.4-.4 3.4-1M13 11.8C14.2 10.7 15 8 15 8s-.9-1.9-2.5-3.3" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            )}
          </button>
          <div className="relative">
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); setMostrarMenuDuplicar((v) => !v) }}
              className="p-1.5 rounded text-text-muted hover:text-gold-600 hover:bg-bg-alt transition-colors duration-fast"
              aria-label={`Duplicar ${variante.nombreVariante}`}
              title="Duplicar variante"
            >
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
                <rect x="5" y="5" width="9" height="9" rx="1" />
                <path d="M11 5V3a1 1 0 0 0-1-1H3a1 1 0 0 0-1 1v7a1 1 0 0 0 1 1h2" />
              </svg>
            </button>
            {mostrarMenuDuplicar && (
              <div
                className="absolute left-0 top-full z-10 mt-1 w-44 rounded border border-border-subtle bg-bg-raised shadow-md py-1"
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={async () => {
                    const nueva = await store.espacios.duplicar(variante.id, { vacio: false })
                    if (nueva) setTabId(nueva.id)
                    setMostrarMenuDuplicar(false)
                  }}
                  className="w-full text-left px-3 py-1.5 text-xs text-text-heading hover:bg-bg-alt"
                >
                  Variante clonada
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const nueva = await store.espacios.duplicar(variante.id, { vacio: true })
                    if (nueva) setTabId(nueva.id)
                    setMostrarMenuDuplicar(false)
                  }}
                  className="w-full text-left px-3 py-1.5 text-xs text-text-heading hover:bg-bg-alt"
                >
                  Variante vacía
                </button>
              </div>
            )}
          </div>
          <div className="flex items-center gap-3">
            <span className="font-mono text-sm text-text-heading">{formatCurrency(totalGrupo)}</span>
            <span className={`text-sm transition-transform duration-fast ${expandido ? 'rotate-180' : ''}`}>&#9660;</span>
          </div>
        </div>
      </div>

      <Modal
        open={mostrarGuardarPlantilla}
        onClose={() => { if (!guardarPlantilla.isPending) setMostrarGuardarPlantilla(false) }}
        title="Guardar como plantilla"
      >
        <form
          className="space-y-3"
          onSubmit={(e) => { e.preventDefault(); void guardarComoPlantilla() }}
        >
          <p className="text-xs text-text-muted">
            Se copiará la variante activa de «{nombreEspacio}» (grupos, subgrupos e ítems) como una plantilla reutilizable.
          </p>
          <input
            type="text"
            autoFocus
            value={nombrePlantillaTemp}
            onChange={(e) => setNombrePlantillaTemp(e.target.value)}
            placeholder="Nombre de la plantilla"
            aria-label="Nombre de la plantilla"
            className="w-full rounded border border-border-subtle bg-bg-paper px-3 py-2 text-sm text-text-heading focus:border-gold-400 focus:outline-none"
          />
          <div className="flex justify-end gap-2 pt-2 border-t border-border-subtle">
            <Button type="button" variant="ghost" size="md" disabled={guardarPlantilla.isPending} onClick={() => setMostrarGuardarPlantilla(false)}>
              Cancelar
            </Button>
            <Button type="submit" variant="primary" size="md" disabled={!nombrePlantillaTemp.trim() || guardarPlantilla.isPending}>
              {guardarPlantilla.isPending ? 'Guardando...' : 'Guardar plantilla'}
            </Button>
          </div>
        </form>
      </Modal>

      {expandido && (
        <>
          {variantes.length > 1 && (
            <div className="flex items-center gap-1 border-t border-border-subtle bg-bg-alt/40 px-4 pt-2 overflow-x-auto shadow-[inset_20px_0_15px_-10px_rgba(0,0,0,0.06)]">
              {variantes.map((v) => (
                <div
                  key={v.id}
                  className={`flex items-center gap-1.5 rounded-t px-2 py-1.5 text-xs font-medium whitespace-nowrap border-b-2 transition-colors duration-fast min-w-0 ${
                    v.id === tabId
                      ? 'border-gold-500 text-text-heading bg-bg-raised'
                      : 'border-transparent text-text-muted hover:text-text-heading'
                  }`}
                >
                  {editandoNombreVariante && v.id === tabId ? (
                    <input
                      type="text"
                      autoFocus
                      value={nombreVarianteTemp}
                      onChange={(e) => setNombreVarianteTemp(e.target.value)}
                      onFocus={() => { cancelandoVarianteRef.current = false }}
                      onBlur={() => void guardarNombreVariante(v)}
                      onKeyDown={(e) => {
                        e.stopPropagation()
                        if (e.key === 'Enter') { e.preventDefault(); void guardarNombreVariante(v) }
                        if (e.key === 'Escape') { cancelandoVarianteRef.current = true; setEditandoNombreVariante(false) }
                      }}
                      onClick={(e) => e.stopPropagation()}
                      className="w-28 rounded border border-gold-400 bg-bg-paper px-1 py-0.5 text-xs text-text-heading focus:outline-none"
                      aria-label="Nombre de la variante"
                    />
                  ) : (
                    // Div con rol de botón: contiene botones (renombrar/eliminar); un <button> anidado es HTML inválido.
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => { setTabId(v.id); if (v.id !== tabId) setEditandoNombreVariante(false) }}
                      onKeyDown={(e) => {
                        if (e.target !== e.currentTarget) return
                        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setTabId(v.id); if (v.id !== tabId) setEditandoNombreVariante(false) }
                      }}
                      className="flex items-center gap-1.5 min-w-0 cursor-pointer"
                      title={v.nombreVariante}
                    >
                      {v.activa && <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" title="Variante activa" />}
                      <span className="truncate">{v.nombreVariante}</span>
                      {v.id === tabId && (
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); iniciarEditarNombreVariante(v) }}
                          className="text-text-muted hover:text-gold-500 shrink-0"
                          aria-label="Renombrar variante"
                          title="Renombrar variante"
                        >
                          &#9998;
                        </button>
                      )}
                      {v.id !== tabId && (
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); void eliminarVarianteUI(v) }}
                          className="text-text-muted hover:text-red-500 shrink-0"
                          aria-label={`Eliminar variante ${v.nombreVariante}`}
                          title="Eliminar variante"
                        >
                          &times;
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {!esTabActiva && (
            <div className="flex items-center justify-between gap-3 bg-gold-100/80 px-4 py-2 text-xs text-gold-700 border-t border-border-subtle">
              <span>Estás viendo una variante de comparación — no cuenta para el total ni el contrato.</span>
              <button
                type="button"
                onClick={async () => await store.espacios.marcarActiva(variante.id)}
                className="font-medium underline hover:no-underline flex-shrink-0"
              >
                Marcar como activa
              </button>
            </div>
          )}

          <VarianteContenido
            key={variante.id}
            espacio={variante}
            catalogo={catalogo}
            jornadas={jornadasMap[variante.id] ?? { dev: '0', ens: '0', inst: '0' }}
            onUpdateJornadas={onUpdateJornadas}
            tarifas={tarifas}
            proyectoId={proyectoId}
          />
        </>
      )}
    </div>
  )
}

// P7 (ZN-003): envoltura memoizada. Como EspacioGroup es una función declarada, se usa a
// través de `EspacioGroupMemo` para que una modificación en una variante/espacio NO re-renderice
// a los hermanos. Los callbacks (onToggle, onUpdateJornadas), tarifas y catalogo son estables
// (useCallback/useMemo), condición necesaria para que el shallow-compare de `memo` no se invalide
// en cada render del padre. El re-render por cambio de datos lo dispara el contexto del
// CotizadorCompatProvider (snapshot TanStack Query) que EspacioGroup consume. Definido a nivel
// de módulo (no dentro de render) para que React no lo redeclare en cada render del padre.
export const EspacioGroupMemo = memo(EspacioGroup)
