'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { FileText, Pencil, Trash2 } from 'lucide-react'
import { Button, LinkButton, buttonClassName } from '@/components/veta/button'
import { Busqueda } from '@/components/veta/busqueda'
import { Modal } from '@/components/veta/modal'
import { EditarProyectoModal } from '@/components/negocio/editar-proyecto-modal'
import { type Proyecto } from '@/lib/data'
import { useCotizadorListaCompat } from '@/lib/data/queries/cotizador-lista-compat'
import { useSmartSearch } from '@/lib/hooks/useSmartSearch'
import { formatCurrency } from '@/lib/utils/format'
import { ETIQUETA_ESTADO_PROYECTO_ERP as ESTADO_LABEL } from '@/lib/dominio/estados-proyecto'
import { destinosProyectoValidos } from '@/lib/data/transiciones-proyecto'

const PIPELINE_ESTADOS = ['activa', 'enviada', 'negociacion', 'en_contrato', 'retoma', 'pre_produccion', 'produccion']

function formatearFechaVersion(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: 'numeric' })
}

export default function CotizadorIndexPage() {
  const { store, ultimasVersiones, transicionesProyecto } = useCotizadorListaCompat()
  const proyectos = store.proyectos.listar()
  const clientes = store.clientes.listar()

  // Estado para el modal de edición
  const [mostrarEditarModal, setMostrarEditarModal] = useState(false)
  const [proyectoEditando, setProyectoEditando] = useState<Proyecto | null>(null)

  // Estado para el diálogo de confirmación de eliminación
  const [proyectoPorEliminar, setProyectoPorEliminar] = useState<Proyecto | null>(null)
  const [eliminando, setEliminando] = useState(false)
  const [errorEliminar, setErrorEliminar] = useState<string | null>(null)

  const confirmarEliminar = async () => {
    if (!proyectoPorEliminar) return
    setEliminando(true)
    setErrorEliminar(null)
    try {
      const ok = await store.proyectos.eliminar(proyectoPorEliminar.id)
      if (!ok) {
        setErrorEliminar('No se pudo eliminar. Solo se eliminan cotizaciones en estado Lead, sin contratos ni movimientos.')
        return
      }
      setProyectoPorEliminar(null)
    } catch {
      setErrorEliminar('No se pudo eliminar la cotización. Intentá de nuevo.')
    } finally {
      setEliminando(false)
    }
  }

  // Estado de flujo (O10): cambio por la acción de servidor; el motivo de un rechazo se muestra junto al desplegable.
  const [cambiandoId, setCambiandoId] = useState<string | null>(null)
  const [errorEstado, setErrorEstado] = useState<{ id: string; motivo: string } | null>(null)
  // Proyectos cambiados en esta sesión: siguen visibles aunque su nuevo estado no esté en el pipeline
  // (p. ej. entregado/perdida/cancelada), para que la tarjeta no desaparezca al cambiar el desplegable.
  // Se limpia solo al recargar la página, porque el estado inicial del filtro no cambia.
  const [idsCambiadosEnSesion, setIdsCambiadosEnSesion] = useState<ReadonlySet<string>>(() => new Set())

  const cambiarEstado = async (id: string, estado: string) => {
    setErrorEstado(null)
    setCambiandoId(id)
    try {
      await store.proyectos.actualizarEstado(id, estado)
      setIdsCambiadosEnSesion((previo) => new Set(previo).add(id))
    } catch (err) {
      setErrorEstado({
        id,
        motivo: err instanceof Error ? err.message : 'No se pudo cambiar el estado. Revisa tu conexión e intenta de nuevo.',
      })
    } finally {
      setCambiandoId(null)
    }
  }

  const pipeline = useMemo(() => {
    const clienteMap = new Map(clientes.map((c) => [c.id, c]))
    return proyectos
      .filter((p) => PIPELINE_ESTADOS.includes(p.estado) || idsCambiadosEnSesion.has(p.id))
      .map((p) => ({ ...p, clienteNombre: clienteMap.get(p.clienteId ?? '')?.nombre }))
  }, [proyectos, clientes, idsCambiadosEnSesion])

  // Reordenar por updatedAt descendente (más reciente primero)
  const pipelineSorted = useMemo(() => {
    return [...pipeline].sort((a, b) => {
      const dateA = new Date(a.updatedAt).getTime()
      const dateB = new Date(b.updatedAt).getTime()
      return dateB - dateA
    })
  }, [pipeline])

  const { query, setQuery, resultado: proyectosBuscados } = useSmartSearch({
    items: pipelineSorted,
    getCampos: (p) => [
      p.codigo,
      p.nombreProyecto,
      p.clienteNombre ?? '',
      p.direccionObra ?? '',
      p.tipoProyecto ?? '',
    ],
    contexto: 'cotizador',
    fuzzy: true,
    limite: 500,
  })

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-text-heading">Cotizador</h1>
          <p className="text-sm text-text-muted">
            Seleccioná un proyecto para ver su cotización y contrato
            {query.trim() && (
              <span className="ml-2 text-gold-600">· {proyectosBuscados.length} mostrando</span>
            )}
          </p>
        </div>
        <LinkButton href="/erp/cotizador/new" variant="primary">+ Nueva Cotización</LinkButton>
      </header>

      <div className="mb-4 max-w-sm">
        <Busqueda
          valor={query}
          onChange={setQuery}
          placeholder="Buscar proyecto, cliente u obra..."
          label="Buscar cotizaciones"
        />
      </div>

      {pipeline.length === 0 ? (
        <div className="rounded-lg border border-border-subtle bg-bg-raised p-8 text-center">
          <p className="text-text-muted">No hay proyectos activos en el pipeline.</p>
          <LinkButton href="/erp/comercial" variant="primary" className="mt-4">Ir al Kanban</LinkButton>
        </div>
      ) : proyectosBuscados.length === 0 ? (
        <div className="rounded-lg border border-border-subtle bg-bg-raised p-8 text-center">
          <p className="text-text-muted">No hay cotizaciones que coincidan con la búsqueda.</p>
        </div>
      ) : (
        <div className="grid gap-3">
          {proyectosBuscados.map((proj) => {
            const ultima = ultimasVersiones[proj.id]
            const puedeEliminar = proj.estado === 'activa'
            const destinosEstado = destinosProyectoValidos(proj.estado, transicionesProyecto)
            return (
              <div
                key={proj.id}
                className="relative min-w-0 rounded-lg border border-border-subtle bg-bg-raised p-4 shadow-xs transition-all duration-soft hover:border-gold-400 hover:shadow-md focus-within:border-gold-400"
              >
                {/* Clic en la tarjeta: el enlace cubre toda la tarjeta; los botones van por encima (z-10). */}
                <Link
                  href={`/erp/cotizador/${proj.id}`}
                  className="block rounded-md after:absolute after:inset-0 after:rounded-lg after:content-[''] focus-visible:outline-none focus-visible:shadow-ring-focus"
                >
                  <p className="break-words text-sm font-medium text-text-heading">{proj.nombreProyecto}</p>
                  <p className="mt-0.5 text-xs text-text-muted">
                    {proj.clienteNombre ?? 'Sin cliente'} · {proj.diasEntregaEstimados} días · {proj.tipoProyecto === 'producto_fijo' ? 'Producto fijo' : 'Personalizado'}
                  </p>
                  <div className="mt-2">
                    {ultima ? (
                      <>
                        <p className="text-base font-semibold text-gold-700">
                          {ultima.total === null ? 'Valor no disponible' : formatCurrency(ultima.total)}
                        </p>
                        <p className="text-xs text-text-muted">
                          Versión {ultima.version} · publicada el {formatearFechaVersion(ultima.publicadaEn)}
                        </p>
                      </>
                    ) : (
                      <p className="text-sm italic text-text-muted">Sin propuesta publicada</p>
                    )}
                  </div>
                </Link>

                <div className="relative z-10 mt-3 flex flex-wrap items-center justify-between gap-2">
                  {/* stopPropagation: tocar el desplegable en móvil no debe disparar el enlace de la tarjeta. */}
                  <div className="min-w-0" onClick={(e) => e.stopPropagation()}>
                    <select
                      id={`estado-${proj.id}`}
                      value={proj.estado}
                      disabled={destinosEstado.length === 0 || cambiandoId === proj.id}
                      onChange={(e) => void cambiarEstado(proj.id, e.target.value)}
                      aria-label={`Estado de ${proj.nombreProyecto}`}
                      title={destinosEstado.length === 0 ? 'Este estado no tiene transiciones disponibles' : 'Cambiar estado de flujo'}
                      className="min-h-[44px] max-w-full rounded-sm border border-border-subtle bg-bg-paper px-3 text-sm font-medium text-text-heading focus:border-brand focus:outline-none disabled:cursor-not-allowed disabled:opacity-70"
                    >
                      <option value={proj.estado}>{ESTADO_LABEL[proj.estado] ?? proj.estado}</option>
                      {destinosEstado.map((destino) => (
                        <option key={destino} value={destino}>
                          {ESTADO_LABEL[destino] ?? destino}
                        </option>
                      ))}
                    </select>
                    {errorEstado?.id === proj.id && (
                      <p role="alert" className="mt-1 text-xs text-red-600">{errorEstado.motivo}</p>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      variant="ghost"
                      size="md"
                      className="text-gold-700 hover:bg-bg-alt"
                      onClick={() => {
                        setProyectoEditando(proj)
                        setMostrarEditarModal(true)
                      }}
                      aria-label={`Editar ${proj.nombreProyecto}`}
                    >
                      <Pencil className="h-4 w-4" aria-hidden="true" />
                      Editar
                    </Button>
                    {ultima && (
                      <Link
                        href={`/propuesta/${proj.id}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Ver propuesta de ${proj.nombreProyecto} (se abre en otra pestaña)`}
                        className={buttonClassName('ghost', 'md', 'text-gold-700 hover:bg-bg-alt')}
                      >
                        <FileText className="h-4 w-4" aria-hidden="true" />
                        Ver propuesta
                      </Link>
                    )}
                    {puedeEliminar && (
                      <Button
                        variant="ghost"
                        size="md"
                        className="text-red-600 hover:bg-bg-alt hover:text-red-700"
                        onClick={() => {
                          setErrorEliminar(null)
                          setProyectoPorEliminar(proj)
                        }}
                        aria-label={`Eliminar ${proj.nombreProyecto}`}
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                        Eliminar
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Diálogo de confirmación: Eliminar usa el mismo mecanismo (store.proyectos.eliminar) */}
      <Modal
        open={proyectoPorEliminar !== null}
        onClose={() => {
          if (!eliminando) setProyectoPorEliminar(null)
        }}
        title="Eliminar cotización"
      >
        <p>
          ¿Eliminar la cotización &quot;{proyectoPorEliminar?.nombreProyecto}&quot;? Esta acción borra todos sus datos y no se puede deshacer.
        </p>
        {errorEliminar && <p role="alert" className="text-sm text-red-600">{errorEliminar}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="secondary" size="md" onClick={() => setProyectoPorEliminar(null)} disabled={eliminando}>
            Cancelar
          </Button>
          <Button variant="destructive" size="md" onClick={() => void confirmarEliminar()} loading={eliminando} disabled={eliminando}>
            Eliminar
          </Button>
        </div>
      </Modal>

      {/* Modal Editar proyecto */}
      {mostrarEditarModal && proyectoEditando && (
        <EditarProyectoModal
          actualizarProyecto={store.proyectos.actualizar}
          proyecto={proyectoEditando}
          clientes={clientes}
          onClose={() => {
            setMostrarEditarModal(false)
            setProyectoEditando(null)
          }}
          onSaved={() => {
            setMostrarEditarModal(false)
            setProyectoEditando(null)
          }}
        />
      )}
    </div>
  )
}
