'use client'

import { sumarMaterialesContractuales } from '@/lib/propuesta/totales-snapshot'
import { useState, useEffect, useCallback, useMemo, type ReactNode } from 'react'
import { LayoutGrid } from 'lucide-react'
import { MetaItem } from '@/components/veta/meta-item'
import { GalleryOverlay } from '@/components/veta/gallery-lightbox'
import { ProductSheetModal } from '@/components/negocio/product-sheet-modal'
import type { GaleriaPropuestaFoto } from '@/components/veta/galeria-propuesta'
import {
  SidebarTreePropuesta,
  ResumenCostosPropuesta,
  type NodoEspacioPropuesta,
} from '@/components/veta/sidebar-tree-propuesta'
import type { EspacioVariante, GrupoItem, ItemVariante } from '@/lib/data'
import { resolverCondicionesComerciales } from '@/lib/propuesta/condiciones-comerciales'
import type { CatalogoItemPublico, PropuestaPublicaData } from '@/lib/data/actions/public'
import { PropuestaPrintDocument } from './PropuestaPrintDocument'
import { EspacioPropuestaSeccion } from './EspacioPropuestaSeccion'
import { calcularResumenCostos } from '@/lib/propuesta/resumen-costos'
import type { VersionPublicaResumen } from '@/lib/propuesta/versiones-publicas'
import { formatCurrency } from '@/lib/utils/format'
import { AvisoVersionNoVigente } from './VersionesPublicas'
import { SelectorVersionesPublicas } from './SelectorVersionesPublicas'

// F-08 Propuesta pública (disenio_F08_propuesta_publica.md). Ruta simplificada
// a /propuesta/[proyectoId] en vez de /propuesta/{slug}.
//
// Rediseño 2026-10-29 (scroll acumulativo): antes la pantalla mostraba un solo
// ambiente a la vez con tabs. Ahora el cliente baja por TODOS los ambientes en
// una sola página; un sidebar-árbol (SidebarTreePropuesta) señala en vivo el
// espacio grupo que se está leyendo y reemplaza el frame estático de "Inversión
// total". En móvil hay dos vistas conmutables desde la barra inferior: el scroll
// de espacios/ítems y el resumen-factura. Los ítems referenciales (terceros) NO
// entran a ningún total oficial: viven en el anexo "Cuadro de otros presupuestos".
//
// R1: snapshot de solo lectura, sin mutaciones. R5: sin botones de pago.

function parseNum(s: string | null | undefined): number {
  const n = Number(s)
  return Number.isFinite(n) ? n : 0
}

type ZoomImagen = { url: string; alt: string; id: string }

type VistaMovil = 'espacios' | 'resumen'

/** Lista pública de versiones (número, fecha, total) y versión mostrada. Null si no hay navegación. */
export interface NavegacionVersiones {
  versiones: VersionPublicaResumen[]
  vigente: number | null
  activa: number | null
}

export function PropuestaPublicaClient({
  data,
  navVersiones,
  banner,
}: {
  data: PropuestaPublicaData
  navVersiones?: NavegacionVersiones | null
  /** Aviso superior opcional (la vista previa del ERP lo usa para marcar cambios sin publicar). */
  banner?: ReactNode
}) {
  const { proyecto, espacios: espaciosBase, items: todosLosItems, catalogoPorId, contrato, hitos: hitosList, manoObraPorVariante } = data
  const condiciones = data.condiciones ?? resolverCondicionesComerciales(contrato, proyecto, hitosList)
  /** t-167: hidratado en vivo por el Server Component; puede no venir en snapshots antiguos. */
  const cliente = data.cliente ?? null
  // Fallback []: snapshots publicados ANTES de t-157 (2026-09-10) no tienen esta clave.
  const gruposItemTodos = useMemo(() => data.gruposItem ?? [], [data.gruposItem])
  // t-172/t-175: acabados reales del espacio. `?? {}` para snapshots previos.
  const acabadosPorEspacio = useMemo(() => data.acabadosPorEspacio ?? {}, [data.acabadosPorEspacio])

  // Versión elegida por el cliente para cada ambiente (clave = nombreEspacio).
  const [variantesSeleccionadas, setVariantesSeleccionadas] = useState<Record<string, string>>({})
  const [zoom, setZoom] = useState<{ imagenes: ZoomImagen[]; index: number } | null>(null)
  const [tituloHeaderVisible, setTituloHeaderVisible] = useState(false)
  const [itemDetalle, setItemDetalle] = useState<{ item: ItemVariante; producto: CatalogoItemPublico | undefined } | null>(null)
  const [vistaMovil] = useState<VistaMovil>('espacios')
  const [enVista, setEnVista] = useState<{ espacioId: string | null; grupoId: string | null }>({
    espacioId: null,
    grupoId: null,
  })

  useEffect(() => {
    const handleScroll = () => {
      setTituloHeaderVisible(window.scrollY > 250)
    }
    window.addEventListener('scroll', handleScroll, { passive: true })
    return () => window.removeEventListener('scroll', handleScroll)
  }, [])

  // Scroll-spy: marca el espacio/grupo que el cliente está leyendo. Los anclajes
  // están en el DOM en el mismo orden que se ven, así que basta con tomar el
  // último que ya cruzó el umbral superior.
  useEffect(() => {
    let raf = 0
    const medir = () => {
      raf = 0
      // Sólo anclas visibles: al conmutar a la vista resumen en móvil la
      // columna narrativa queda en display:none y no debe mover el resaltado.
      const anclas = Array.from(document.querySelectorAll<HTMLElement>('[data-pp-ancla]')).filter(
        (el) => el.offsetParent !== null,
      )
      if (anclas.length === 0) return
      let actual = anclas[0]
      for (const el of anclas) {
        if (el.getBoundingClientRect().top <= 160) actual = el
        else break
      }
      const espacioId = actual.dataset.ppEspacio ?? null
      const grupoId = actual.dataset.ppGrupo ?? null
      setEnVista((prev) =>
        prev.espacioId === espacioId && prev.grupoId === grupoId ? prev : { espacioId, grupoId },
      )
    }
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(medir)
    }
    medir()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll, { passive: true })
    return () => {
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
      if (raf) cancelAnimationFrame(raf)
    }
  }, [])

  const itemsPorVariante = useCallback(
    (varianteId: string): ItemVariante[] => todosLosItems.filter((it) => it.varianteId === varianteId),
    [todosLosItems],
  )

  // Solo la variante activa de cada espacio entra a la propuesta — alternativas
  // de comparación no son objeto de contrato. `visibleEnPropuestaPublica=false`
  // excluye la variante del todo (selector y comparador).
  const grupos = useMemo(() => {
    const map = new Map<string, EspacioVariante[]>()
    espaciosBase
      .filter((e) => e.visibleEnPropuestaPublica !== false)
      .forEach((e) => {
        const arr = map.get(e.nombreEspacio) ?? []
        arr.push(e)
        map.set(e.nombreEspacio, arr)
      })
    return map
  }, [espaciosBase])

  const espaciosActivos = useMemo(
    () => Array.from(grupos.values()).map((variantes) => variantes.find((v) => v.activa) ?? variantes[0]),
    [grupos],
  )

  const varianteProyectada = useCallback(
    (nombre: string, variantes: EspacioVariante[]): EspacioVariante => {
      const elegida = variantesSeleccionadas[nombre]
      return variantes.find((v) => v.id === elegida) ?? variantes.find((v) => v.activa) ?? variantes[0]
    },
    [variantesSeleccionadas],
  )

  // Proyección "what if": si el cliente eligió otra versión de un ambiente, los
  // totales globales reflejan ese escenario.
  const espaciosProyectados = useMemo(
    () => Array.from(grupos.entries()).map(([nombre, variantes]) => varianteProyectada(nombre, variantes)),
    [grupos, varianteProyectada],
  )

  const totalAmbiente = useCallback(
    (esp: EspacioVariante): number => {
      const mat = sumarMaterialesContractuales(itemsPorVariante(esp.id))
      return mat + (manoObraPorVariante[esp.id]?.total ?? 0)
    },
    [itemsPorVariante, manoObraPorVariante],
  )

  // O6/F2: totales desde la función compartida que también usa el cotizador (lib/propuesta/resumen-costos).
  const { materialesTotal, moDev, moEns, moInst, moTotal, subtotal, total, iva, costosOperativos, imprevistos, descuento, ajuste } = useMemo(
    () =>
      calcularResumenCostos(
        espaciosProyectados.map((esp) => ({ id: esp.id, items: itemsPorVariante(esp.id), manoObra: manoObraPorVariante[esp.id] })),
        proyecto,
      ).costos,
    [espaciosProyectados, itemsPorVariante, manoObraPorVariante, proyecto],
  )

  // Árbol del sidebar: espacio + grupos/subgrupos + versiones, con su valor.
  const nodos = useMemo<NodoEspacioPropuesta[]>(() => {
    return Array.from(grupos.entries()).map(([nombre, variantes]) => {
      const esp = varianteProyectada(nombre, variantes)
      const itemsEsp = todosLosItems.filter((it) => it.varianteId === esp.id && !it.anulado && !it.esReferencial)
      const gruposEsp = gruposItemTodos.filter((g) => g.espacioVarianteId === esp.id)

      const sumaGrupo = (grupoId: string): number => {
        const propios = itemsEsp
          .filter((it) => it.grupoItemId === grupoId)
          .reduce((s, it) => s + parseNum(it.totalLinea), 0)
        const hijos = gruposEsp.filter((g) => g.padreId === grupoId)
        return propios + hijos.reduce((s, h) => s + sumaGrupo(h.id), 0)
      }

      const construir = (g: GrupoItem): NodoEspacioPropuesta['grupos'][number] => ({
        id: g.id,
        nombre: g.nombre,
        total: sumaGrupo(g.id),
        hijos: gruposEsp
          .filter((h) => h.padreId === g.id)
          .sort((a, b) => a.orden - b.orden)
          .map(construir),
      })

      return {
        id: esp.id,
        nombre,
        total: totalAmbiente(esp),
        grupos: gruposEsp.filter((g) => !g.padreId).sort((a, b) => a.orden - b.orden).map(construir),
        variantes: variantes.map((v) => ({
          id: v.id,
          nombre: v.nombreVariante,
          total: totalAmbiente(v),
          esContractual: v.activa,
        })),
      }
    })
  }, [grupos, varianteProyectada, todosLosItems, gruposItemTodos, totalAmbiente])

  // Anexo "Cuadro de otros presupuestos": referenciales con terceros. Se
  // mantienen completamente fuera de los valores oficiales de la cotización.
  const anexo = useMemo(() => {
    const filas: Array<{ id: string; espacio: string; grupo: string; nombre: string; valor: number }> = []
    espaciosProyectados.forEach((esp) => {
      todosLosItems
        .filter((it) => it.varianteId === esp.id && it.esReferencial && !it.anulado)
        .forEach((it) => {
          const producto = it.catalogoId ? catalogoPorId[it.catalogoId] : undefined
          filas.push({
            id: it.id,
            espacio: esp.nombreEspacio,
            grupo: it.grupoReferencial?.trim() || 'Otros',
            nombre: it.nombrePersonalizado ?? producto?.descripcion ?? 'Ítem',
            valor: parseNum(it.totalLinea),
          })
        })
    })
    const mapa = new Map<string, typeof filas>()
    filas.forEach((f) => {
      const arr = mapa.get(f.grupo) ?? []
      arr.push(f)
      mapa.set(f.grupo, arr)
    })
    return { filas, porGrupo: Array.from(mapa.entries()), total: filas.reduce((s, f) => s + f.valor, 0) }
  }, [espaciosProyectados, todosLosItems, catalogoPorId])

  const irA = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  // Selector de versiones: solo si hay más de una publicada (con una sola no se muestra).
  const hayVarias = navVersiones != null && navVersiones.vigente !== null && navVersiones.versiones.length > 1

  const elegirVariante = (nombreEspacio: string, varianteId: string) => {
    setVariantesSeleccionadas((prev) => ({ ...prev, [nombreEspacio]: varianteId }))
    // El ancla de la sección cambia con la versión elegida; esperar al commit.
    setTimeout(() => irA(`espacio-${varianteId}`), 0)
  }

  // ── Receptor BroadcastChannel para modo presentación (ZN-004) ──
  useEffect(() => {
    if (typeof window === 'undefined' || !('BroadcastChannel' in window)) return
    const canal = new BroadcastChannel(`presentacion-${proyecto.id}`)
    canal.onmessage = (ev: MessageEvent<{ tipo: string; espacioId: string }>) => {
      if (ev.data?.tipo === 'ir_a') {
        document
          .getElementById(`espacio-${ev.data.espacioId}`)
          ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      }
    }
    return () => canal.close()
  }, [proyecto.id])

  // Ambiente = materiales + mano de obra de los ambientes (sin costos operativos, imprevistos, descuento ni IVA).
  const ambienteTotal = materialesTotal + moTotal

  const costos = useMemo(
    () => ({
      materialesTotal,
      moTotal,
      moDev,
      moEns,
      moInst,
      costosOperativos,
      imprevistos,
      descuento,
      ajuste,
      subtotal,
      iva,
      porcentajeIva: parseNum(proyecto.porcentajeIva),
      total,
    }),
    [
      materialesTotal,
      moTotal,
      moDev,
      moEns,
      moInst,
      costosOperativos,
      imprevistos,
      descuento,
      ajuste,
      subtotal,
      iva,
      proyecto.porcentajeIva,
      total,
    ],
  )

  const sidebar = (
    <SidebarTreePropuesta
      nodos={nodos}
      costos={costos}
      espacioActivoId={enVista.espacioId}
      grupoActivoId={enVista.grupoId}
      onIrEspacio={(id) => irA(`espacio-${id}`)}
      onIrGrupo={(id) => irA(`grupo-${id}`)}
      onElegirVariante={elegirVariante}
    />
  )

  return (
    <>
      {/* UI interactiva: nunca entra a la hoja. El papel lo arma PropuestaPrintDocument. */}
      <div className="min-h-screen bg-[radial-gradient(circle_at_top_left,_var(--color-bg-alt)_0%,_var(--color-bg-paper)_40%,_var(--color-bg-paper)_100%)] print:hidden">
        {banner}
        {/* HeaderPropuesta — sticky (top-16: se acopla debajo del header de AppShell, h-16).
            Muestra el título al hacer scroll y el selector de versión (si hay más de una). */}
        {(hayVarias || tituloHeaderVisible) && (
          <header className="sticky top-16 z-header border-b border-border-subtle bg-bg-paper/90 backdrop-blur-xl print:static print:bg-transparent">
            <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-6 py-3">
              {tituloHeaderVisible ? (
                <div className="min-w-0">
                  <p className="text-[10px] uppercase tracking-[0.2em] text-gold-500">Propuesta</p>
                  <h1 className="mt-0.5 font-display text-2xl font-semibold text-text-heading">{proyecto.nombreProyecto}</h1>
                </div>
              ) : null}
              {hayVarias && navVersiones ? (
                <div className="ml-auto w-full sm:w-auto">
                  <SelectorVersionesPublicas
                    proyectoId={proyecto.id}
                    versiones={navVersiones.versiones}
                    vigente={navVersiones.vigente}
                    activa={navVersiones.activa}
                  />
                </div>
              ) : null}
            </div>
          </header>
        )}

        {navVersiones ? (
          <AvisoVersionNoVigente proyectoId={proyecto.id} vigente={navVersiones.vigente} activa={navVersiones.activa} />
        ) : null}

        {/* Hero editorial — título, cantidad de ambientes y desglose del valor. */}
        <section className="mx-auto max-w-7xl px-6 pb-8 pt-12 lg:pb-12 lg:pt-20">
          <div className="max-w-3xl">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-gold-500">Propuesta comercial</p>
            <h2 className="mt-5 font-display text-[clamp(2.25rem,1.6rem+2.6vw,4.25rem)] leading-[0.96] tracking-[-0.03em] text-text-heading">
              {proyecto.nombreProyecto}
            </h2>
            <div className="mt-6 flex flex-wrap items-start gap-x-6 gap-y-3">
              <MetaItem icon={LayoutGrid}>
                {espaciosActivos.length} {espaciosActivos.length === 1 ? 'ambiente incluido' : 'ambientes incluidos'}
              </MetaItem>
              {total > 0 && (
                <div className="flex flex-col gap-1 text-sm text-text-muted">
                  <span>
                    Ambiente <strong className="text-text-heading">{formatCurrency(ambienteTotal)}</strong>
                  </span>
                  {costosOperativos > 0 ? (
                    <span>
                      Costos operativos <strong className="text-text-heading">{formatCurrency(costosOperativos)}</strong>
                      {' · '}Total <strong className="text-text-heading">{formatCurrency(total)}</strong>
                    </span>
                  ) : Math.round(total) !== Math.round(ambienteTotal) ? (
                    <span>
                      Total <strong className="text-text-heading">{formatCurrency(total)}</strong>
                    </span>
                  ) : null}
                </div>
              )}
            </div>

            {/* t-167: la propuesta es un documento que después se anexa al contrato. */}
            {cliente && (
              <div className="mt-8 rounded-lg border border-border-subtle bg-bg-raised p-5 print:border-neutral-300">
                <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-text-muted">Preparada para</p>
                <p className="mt-2 font-display text-xl text-text-heading">{cliente.nombre}</p>
                <dl className="mt-3 grid grid-cols-1 gap-x-8 gap-y-1 text-sm sm:grid-cols-2">
                  {cliente.documento && (
                    <div className="flex gap-2">
                      <dt className="text-text-muted">Identificación:</dt>
                      <dd className="text-text-primary">{cliente.documento}</dd>
                    </div>
                  )}
                  {cliente.telefono && (
                    <div className="flex gap-2">
                      <dt className="text-text-muted">Teléfono:</dt>
                      <dd className="text-text-primary">{cliente.telefono}</dd>
                    </div>
                  )}
                  {cliente.email && (
                    <div className="flex gap-2">
                      <dt className="text-text-muted">Correo:</dt>
                      <dd className="break-all text-text-primary">{cliente.email}</dd>
                    </div>
                  )}
                  {cliente.domicilio && (
                    <div className="flex gap-2">
                      <dt className="text-text-muted">Domicilio:</dt>
                      <dd className="text-text-primary">{cliente.domicilio}</dd>
                    </div>
                  )}
                </dl>
              </div>
            )}

          </div>
        </section>

        {/* Contenido: scroll acumulativo + sidebar árbol */}
        <div id="contenido-propuesta" className="mx-auto grid max-w-7xl scroll-mt-24 grid-cols-1 gap-10 px-6 py-10 lg:grid-cols-[1fr_320px]">
          {/* Columna narrativa — todos los ambientes apilados */}
          <div className={`min-w-0 space-y-16 ${vistaMovil === 'resumen' ? 'hidden lg:block' : ''}`}>
            {Array.from(grupos.entries()).map(([nombreEspacio, variantes], index) => (
              <EspacioPropuestaSeccion
                key={nombreEspacio}
                indice={index}
                nombreEspacio={nombreEspacio}
                variantes={variantes}
                varianteActual={varianteProyectada(nombreEspacio, variantes)}
                items={todosLosItems}
                gruposTodos={gruposItemTodos}
                catalogoPorId={catalogoPorId}
                acabados={acabadosPorEspacio}
                manoObra={manoObraPorVariante}
                onSeleccionarVariante={(varianteId) =>
                  setVariantesSeleccionadas((prev) => ({ ...prev, [nombreEspacio]: varianteId }))
                }
                onZoom={(fotos: GaleriaPropuestaFoto[], idx) =>
                  setZoom({
                    imagenes: fotos.map((f, i) => ({ url: f.url, alt: f.alt, id: `${idx}-${i}` })),
                    index: idx,
                  })
                }
                onDetalle={(item, producto) => setItemDetalle({ item, producto })}
              />
            ))}

            {/* PlanPagos — solo si hay contrato (R7/CA-7/CA-8) */}
            {contrato && hitosList.length > 0 && (
              <section className="rounded-lg border border-border-subtle bg-bg-raised p-6 shadow-sm">
                <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-text-muted">Plan de pagos</h2>
                <div className="space-y-1">
                  {hitosList.map((h, i) => (
                    <div key={`${h.id ?? 'hito'}-${i}`} className="flex justify-between border-b border-border-subtle/50 py-1.5 text-sm last:border-0">
                      <span>{h.orden}. {h.razon}</span>
                      <span className="font-mono">
                        {h.tipo === 'percentage' ? `${h.montoOPorcentaje}%` : formatCurrency(parseNum(h.montoOPorcentaje))}
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Condiciones comerciales — siempre visibles; mismos valores que el PDF de impresión. */}
            <section className="rounded-lg border border-border-subtle bg-bg-raised p-6 shadow-sm">
              <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-text-muted">Condiciones comerciales</h2>
              <div className="space-y-4 text-sm">
                <div>
                  <h3 className="mb-1 font-semibold text-text-heading">Garantía</h3>
                  <p>{condiciones.garantiaModular}</p>
                  <p className="mt-2 text-text-muted">{condiciones.garantiaHerrajes}</p>
                </div>
                <div>
                  <h3 className="mb-1 font-semibold text-text-heading">Tiempo de entrega</h3>
                  <p>Plazo de ejecución: <strong>{condiciones.plazoTexto}</strong>.</p>
                </div>
                <div>
                  <h3 className="mb-1 font-semibold text-text-heading">Modo de pago</h3>
                  <p className="mb-1">El valor se paga en abonos:</p>
                  <ul className="space-y-0.5">
                    {condiciones.modoPago.map((a) => (
                      <li key={a.orden}>
                        <span className="font-mono">{a.porcentaje !== null ? `${a.porcentaje}%` : '—'}</span> · {a.razon}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </section>

            {/* Filas extra de costos al final del scroll — sólo móvil: en escritorio
                viven en el sidebar sticky. */}
            <section className="lg:hidden">
              <ResumenCostosPropuesta costos={costos} />
            </section>
          </div>

          {/* Sidebar móvil (vista factura) — se conmuta desde la barra inferior */}
          <div className={`lg:hidden ${vistaMovil === 'resumen' ? 'block' : 'hidden'}`}>{sidebar}</div>

          {/* Sidebar escritorio — sticky */}
          <aside className="hidden lg:block">
            <div className="sticky top-36 max-h-[calc(100vh-10rem)] overflow-y-auto pr-1">{sidebar}</div>
          </aside>
        </div>

        {/* Anexo: otros presupuestos (referenciales). Fuera de todo valor oficial. */}
        {anexo.filas.length > 0 && (
          <section className={`mx-auto max-w-7xl px-6 pb-28 ${vistaMovil === 'resumen' ? 'hidden lg:block' : ''}`}>
            <div className="rounded-lg border border-dashed border-border-subtle bg-bg-raised/60 p-6">
              <p className="text-xs font-semibold uppercase tracking-[0.15em] text-gold-500">Anexo</p>
              <h2 className="mt-1 font-display text-xl text-text-heading">Cuadro de otros presupuestos</h2>
              <p className="mt-1 max-w-2xl text-sm text-text-muted">
                Estimación de elementos y servicios con terceros. Estos valores no afectan ni aparecen en
                los totales oficiales de esta cotización.
              </p>
              <div className="mt-5 space-y-4">
                {anexo.porGrupo.map(([grupo, filas]) => (
                  <div key={grupo}>
                    <p className="mb-1 text-xs font-medium uppercase tracking-wide text-text-muted">{grupo}</p>
                    {filas.map((f, i) => (
                      <div key={`${f.id ?? 'fila'}-${i}`} className="flex justify-between gap-3 border-b border-border-subtle/50 py-1 text-sm">
                        <span className="min-w-0 text-text-primary">
                          {f.nombre}
                          <span className="ml-2 text-xs text-text-muted">· {f.espacio}</span>
                        </span>
                        <span className="shrink-0 font-mono tabular-nums">{formatCurrency(f.valor)}</span>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
              <div className="mt-4 flex items-baseline justify-between border-t border-border-subtle pt-3">
                <span className="text-sm font-medium text-text-heading">Total otros presupuestos</span>
                <span className="font-display text-lg text-text-heading">{formatCurrency(anexo.total)}</span>
              </div>
            </div>
          </section>
        )}

        {zoom && (
          <GalleryOverlay
            imagenes={zoom.imagenes}
            initialIndex={zoom.index}
            onClose={() => setZoom(null)}
          />
        )}

        {itemDetalle && (
          <ProductSheetModal
            item={itemDetalle.item}
            producto={itemDetalle.producto}
            onClose={() => setItemDetalle(null)}
          />
        )}
      </div>

      {/* Documento de papel */}
      <PropuestaPrintDocument data={data} />
    </>
  )
}
