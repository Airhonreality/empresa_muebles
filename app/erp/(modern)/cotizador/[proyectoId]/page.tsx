'use client'

import { useState, useMemo, useCallback, useEffect, useRef } from 'react'
import { MobileDock } from '@/components/veta/mobile-dock'
import { useParams, useSearchParams, useRouter } from 'next/navigation'
import { Button } from '@/components/veta/button'
import { EntityHeader } from '@/components/veta/entity-header'
import { EntityActionsBar, type EntityAction } from '@/components/veta/entity-actions-bar'
import { Package, Copy } from 'lucide-react'
import { MoneyInput } from '@/components/veta/money-input'
import { calcularTotalesCotizacion } from '@/lib/dinero/calculo'
import { Modal } from '@/components/veta/modal'

import { ContratoModal } from '../ContratoModal'
import { CuentaCobroModal } from '@/components/negocio/cuenta-cobro-modal'
import { EditarProyectoModal } from '@/components/negocio/editar-proyecto-modal'
import { ParametrosFinancierosModal } from '@/components/negocio/parametros-financieros-modal'
import { ModalPresentador } from '@/components/negocio/ModalPresentador'
import { generarSlides, type EspacioVariante } from '@/lib/data'
import { CotizadorCompatProvider, useCotizadorCompat } from '@/lib/data/queries/cotizador-compat'
import { eliminarProyectoAction, listarPlantillasEspacioAction } from '@/lib/data/actions/core'
import { useCrearNotaReunionMutation } from '@/lib/data/queries/useCotizadorQueries'
import { TIPOS_ESPACIO } from '@/lib/catalogos/tipos-espacio'
import { usePendingGuard } from '@/lib/hooks/usePendingGuard'
import { useIsMobile } from '@/lib/hooks/useMediaQuery'
import { useToast } from '@/components/veta/toast-provider'
import { useEstadoPublicacionPropuesta } from '@/lib/data/queries/useCotizadorQueries'
import { VersionesPropuestaModal } from '@/components/negocio/versiones-propuesta-modal'
import { formatRelativeDate } from '@/lib/utils/format'
import { derivarTarifas, buildJornadasMap, destinosEstadoValidos, parseNum, aDigitos, type JornadasTuple } from '@/lib/cotizador/tarifas'
import { EspacioGroupMemo } from '../components/EspacioGroup'
import { VistaSoloLectura } from '../components/VistaSoloLectura'
import { formatCurrency } from '@/lib/utils/format'
import { montosManoObra, sumarMontosManoObra } from '@/lib/propuesta/mano-obra'
import { ETIQUETA_ESTADO_PROYECTO_ERP as ESTADO_LABELS_HEADER } from '@/lib/dominio/estados-proyecto'

// Selector de estado del header (2026-10-01): mismo mapeo de labels que el Kanban comercial
// (`app/erp/comercial/page.tsx`), duplicado a propósito -- son dos pantallas independientes y
// el mapeo es de 10 líneas, no amerita una dependencia cruzada entre rutas.

export default function CotizadorPage() {
  const params = useParams()
  const proyectoId = params.proyectoId as string
  return (
    <CotizadorCompatProvider proyectoId={proyectoId}>
      <CotizadorPageInner proyectoId={proyectoId} />
    </CotizadorCompatProvider>
  )
}

function CotizadorPageInner({ proyectoId }: { proyectoId: string }) {
  const searchParams = useSearchParams()
  const crearNotaReunion = useCrearNotaReunionMutation()
  // P-03 (detalle solo lectura): misma ruta que P-04, activada por ?readonly=true
  // (disenio_p03_detalle_solo_lectura.md R8/CA-14). No hay sesión con rol real
  // todavía (F10 mock) — el auto-routing por rol (R2/CA-15/CA-16) queda diferido
  // hasta que exista un sistema de sesión de staff; por ahora es explícito por query param.
  const readonly = searchParams.get('readonly') === 'true'
  const router = useRouter()
  const { store, cargando } = useCotizadorCompat()
  // t-156: hooks incondicionales (usan la prop proyectoId, no proyecto.id — proyecto
  // puede no existir aún) para no violar rules-of-hooks contra el early-return de `readonly`.
  const { data: estadoPublicacion } = useEstadoPublicacionPropuesta(proyectoId)

  const proyecto = store.proyectos.obtenerPorId(proyectoId)
  const cliente = proyecto?.clienteId ? store.clientes.obtenerPorId(proyecto.clienteId) : undefined
  const espaciosBase = useMemo(() => proyecto ? store.espacios.porProyecto(proyecto.id) : [], [proyecto, store])
  const catalogo = store.catalogo.listar()

  // Un mismo "espacio" (nombreEspacio) puede tener varias variantes alternativas
  // para comparar — "una activa" (REGISTRO_DE_ENTIDADES). Solo la activa de cada
  // grupo cuenta para totales/contrato; las demás son comparación, no se cotizan.
  const gruposPorNombre = useMemo(() => {
    const grupos = new Map<string, EspacioVariante[]>()
    espaciosBase.forEach((e) => {
      const arr = grupos.get(e.nombreEspacio) ?? []
      arr.push(e)
      grupos.set(e.nombreEspacio, arr)
    })
    return grupos
  }, [espaciosBase])
  const idsActivos = useMemo(() => {
    const ids = new Set<string>()
    gruposPorNombre.forEach((variantes) => {
      const activa = variantes.find((v) => v.activa) ?? variantes[0]
      ids.add(activa.id)
    })
    return ids
  }, [gruposPorNombre])
  const espaciosActivos = espaciosBase.filter((esp) => idsActivos.has(esp.id))
  const contrato = proyecto ? store.contratos.porProyecto(proyecto.id) : undefined
  const hitosList = contrato ? store.hitos.porContrato(contrato.id) : []

  const tarifas = useMemo(() => derivarTarifas(store), [store])

  const [jornadasMap, setJornadasMap] = useState<Record<string, JornadasTuple>>(() =>
    buildJornadasMap(espaciosBase),
  )
  
  // Actualizar jornadasMap cuando espaciosBase cambie
  useEffect(() => {
    setJornadasMap(buildJornadasMap(espaciosBase))
  }, [espaciosBase])

  // Colapso por GRUPO (nombreEspacio), no por variante — las variantes son tabs
  // dentro de la tarjeta del grupo, no tarjetas independientes.
  const [gruposExpandidos, setGruposExpandidos] = useState<Set<string>>(
    new Set(espaciosBase.map((e) => e.nombreEspacio)),
  )
  const [mostrarContratoModal, setMostrarContratoModal] = useState(false)
  const [mostrarCuentaCobroModal, setMostrarCuentaCobroModal] = useState(false)
  const [mostrarEditarProyecto, setMostrarEditarProyecto] = useState(false)
  const [mostrarParametrosFinancieros, setMostrarParametrosFinancieros] = useState(false)
  // 2026-10-01 (diagnóstico UX, ronda 2): vuelve a arrancar colapsado -- Costos Operativos (la
  // causa real de "siempre se me olvida meter costo operativo") ahora tiene su propio campo
  // SIEMPRE visible en la fila de resumen fusionada con el header, sin depender de este toggle.
  // Lo que queda detrás de este desglose (materiales, MO por categoría, imprevistos, descuento,
  // ajuste, IVA) sí es consulta ocasional -- mantenerlo colapsado por defecto es lo compacto.
  const [mostrarDesgloseFooter, setMostrarDesgloseFooter] = useState(false)
  const [mostrarVersionesPropuesta, setMostrarVersionesPropuesta] = useState(false)
  const [mostrarPlantillasCatalogoModal, setMostrarPlantillasCatalogoModal] = useState(false)
  const [plantillasCatalogo, setPlantillasCatalogo] = useState<{ id: string; nombre: string; tipoEspacio: string; descripcion: string | null; icono: string | null }[]>([])
  const [cargandoPlantillas, setCargandoPlantillas] = useState(false)
  const [modalPresentacionAbierto, setModalPresentacionAbierto] = useState(false)

  // Auto-abrir modo presentación si la URL tiene ?presentar=1
  // (disparado desde el botón "▶ Presentar" en la propuesta pública)
  useEffect(() => {
    if (searchParams.get('presentar') === '1') {
      setModalPresentacionAbierto(true)
    }
  }, [searchParams])

  const [nuevoEspacioNombre, setNuevoEspacioNombre] = useState('')
  const nuevoEspacioInputRef = useRef<HTMLInputElement>(null)
  const [nuevoEspacioTipo, setNuevoEspacioTipo] = useState('')
  // Móvil: la creación de espacio vive en una hoja (modal) en vez de un formulario fijo arriba.
  const isMobile = useIsMobile()
  const [mostrarNuevoEspacioSheet, setMostrarNuevoEspacioSheet] = useState(false)
  // Móvil: lista de espacios colapsada al entrar; solo uno expandido a la vez (acordeón).
  useEffect(() => {
    if (isMobile) setGruposExpandidos(new Set())
  }, [isMobile])
  const { guard: guardCrearEspacio, isPending: creandoEspacio } = usePendingGuard()
  const { mostrarError } = useToast()

  const cargarPlantillasCatalogo = useCallback(async () => {
    setCargandoPlantillas(true)
    try {
      const plantillas = await listarPlantillasEspacioAction()
      setPlantillasCatalogo(plantillas.map((p) => ({
        id: p.id,
        nombre: p.nombre,
        tipoEspacio: p.tipoEspacio,
        descripcion: p.descripcion,
        icono: p.icono,
      })))
    } catch (err) {
      mostrarError(err instanceof Error ? err.message : 'No se pudo cargar el catálogo de plantillas.')
    } finally {
      setCargandoPlantillas(false)
    }
  }, [mostrarError])

  const materializarDesdeCatalogo = useCallback(async (plantillaId: string) => {
    setMostrarPlantillasCatalogoModal(false)
    try {
      // La mutación de materializar invalida el snapshot del cotizador (no depende solo del long-poll).
      const espacioId = await guardCrearEspacio(async () => store.espacios.materializarPlantilla(plantillaId))
      // El grupo materializado se llama igual que la plantilla (materializarPlantillaAction usa plantilla.nombre).
      // Escritorio lo añade a los expandidos; móvil lo deja como único expandido (mismo criterio que crearEspacio).
      if (espacioId) {
        const nombreGrupo = plantillasCatalogo.find((p) => p.id === plantillaId)?.nombre
          ?? store.espacios.porProyecto(proyectoId).find((e) => e.id === espacioId)?.nombreEspacio
        if (nombreGrupo) {
          setGruposExpandidos((prev) => (isMobile ? new Set([nombreGrupo]) : new Set(prev).add(nombreGrupo)))
        }
      }
    } catch (err) {
      mostrarError(err instanceof Error ? err.message : 'No se pudo insertar la plantilla en la cotización.')
    }
  }, [guardCrearEspacio, store, mostrarError, plantillasCatalogo, isMobile, proyectoId])

  const crearEspacio = useCallback(() => {
    const nombreFinal = nuevoEspacioNombre.trim()
    if (!nombreFinal) {
      // Antes era un no-op silencioso (botón inferior móvil). Ahora lleva el foco al campo.
      nuevoEspacioInputRef.current?.focus()
      return
    }
    // t-175: ya no se espera el roundtrip del servidor para limpiar el formulario -- la
    // mutación es optimista (el espacio ya aparece en la lista antes de que el servidor
    // responda). Si falla después, el ToastProvider avisa; antes el formulario se quedaba
    // bloqueado el tiempo completo del roundtrip aunque el espacio ya se viera en pantalla.
    store.espacios.crear({
      proyectoId,
      nombreEspacio: nombreFinal,
      nombreVariante: 'Inicial',
      tipoEspacio: nuevoEspacioTipo || null,
      descripcion: '',
      visibleEnPropuestaPublica: true,
      orden: espaciosBase.length + 1,
      jornadasDesarrolloTecnico: '0',
      jornadasEnsamblajeTaller: '0',
      jornadasInstalacionObra: '0',
    }).catch((err) => {
      mostrarError(err instanceof Error ? err.message : 'No se pudo crear el espacio. Revisa tu conexión e intenta de nuevo.')
    })
    // Móvil (acordeón): el espacio recién creado queda como único expandido.
    setGruposExpandidos(prev => isMobile ? new Set([nombreFinal]) : new Set(prev).add(nombreFinal))
    setNuevoEspacioNombre('')
    setNuevoEspacioTipo('')
  }, [nuevoEspacioNombre, nuevoEspacioTipo, proyectoId, espaciosBase.length, store, mostrarError, isMobile])

  const toggleGrupo = useCallback((nombreEspacio: string) => {
    setGruposExpandidos((prev) => {
      // Móvil: acordeón — abrir uno cierra los demás, para que la pantalla no crezca sin fin.
      if (isMobile) return prev.has(nombreEspacio) ? new Set() : new Set([nombreEspacio])
      const next = new Set(prev)
      if (next.has(nombreEspacio)) next.delete(nombreEspacio)
      else next.add(nombreEspacio)
      return next
    })
  }, [isMobile])

  const actualizarJornadas = useCallback(
    (espacioId: string, campo: keyof JornadasTuple, valor: string) => {
      // POC-10#1: solo numérico decimal simple (evita NaN silencioso en totales)
      if (!/^[0-9]*\.?[0-9]*$/.test(valor)) return
      // El updater de setState debe ser puro (sin side-effects); calculamos el
      // nuevo valor con el estado del closure (dependencia [jornadasMap]) y la
      // escritura real al DataStore corre FUERA del updater — así no se dispara
      // "Cannot update X while rendering Y" por el notify() del Server Action.
      const current = jornadasMap[espacioId] ?? { dev: '0', ens: '0', inst: '0' }
      const nuevo = { ...current, [campo]: valor }
      setJornadasMap((prev) => ({ ...prev, [espacioId]: nuevo }))
      store.espacios
        .actualizarJornadas(espacioId, {
          jornadasDesarrolloTecnico: nuevo.dev,
          jornadasEnsamblajeTaller: nuevo.ens,
          jornadasInstalacionObra: nuevo.inst,
        })
        .catch((err) => console.error('No se pudo guardar jornadas', err))
    },
    [store, jornadasMap],
  )

  if (cargando) {
    return (
      <div className="mx-auto max-w-4xl px-6 py-16 text-center">
        <p className="text-text-muted">Cargando cotización…</p>
      </div>
    )
  }

  if (!proyecto) {
    return (
      <div className="mx-auto max-w-4xl px-6 py-16 text-center">
        <p className="text-text-muted">Proyecto no encontrado</p>
        <p className="text-xs font-mono mt-2">{proyectoId}</p>
    </div>
  )
}

  const materialesTotal = espaciosActivos.reduce((sum, esp) => {
    const items = store.items.porVariante(esp.id).filter((it) => !it.esReferencial)
    return sum + items.reduce((s, it) => s + parseNum(it.totalLinea), 0)
  }, 0)

  // DT-01: misma fórmula que la propuesta pública y el comparador (lib/propuesta/mano-obra).
  const manoObraCotizacion = sumarMontosManoObra(espaciosActivos.map((e) => montosManoObra(jornadasMap[e.id] ?? {}, tarifas)))
  const { dev: moDev, ens: moEns, inst: moInst, total: moTotal } = manoObraCotizacion

  const costosOperativos = parseNum(proyecto.costosOperativos)
  const imprevistos = parseNum(proyecto.imprevistosInstalacion)
  const descuento = parseNum(proyecto.descuentoComercial)
  const ajuste = parseNum(proyecto.ajusteArbitrario)
  // t-195: un solo cálculo (lib/dinero/calculo). Mismas reglas que el servidor y el PDF.
  const { subtotal, iva, total } = calcularTotalesCotizacion({
    materiales: materialesTotal,
    manoObra: moTotal,
    costosOperativos,
    imprevistos,
    descuento,
    ajuste,
    aplicaIva: proyecto.aplicaIva,
    porcentajeIva: parseNum(proyecto.porcentajeIva),
  })

  if (readonly) {
    return (
      <VistaSoloLectura
        proyecto={proyecto}
        cliente={cliente}
        espaciosActivos={espaciosActivos}
        store={store}
        contrato={contrato}
        hitosList={hitosList}
        tarifas={tarifas}
        materialesTotal={materialesTotal}
        moDev={moDev}
        moEns={moEns}
        moInst={moInst}
        moTotal={moTotal}
        costosOperativos={costosOperativos}
        imprevistos={imprevistos}
        descuento={descuento}
        ajuste={ajuste}
        subtotal={subtotal}
        iva={iva}
        total={total}
      />
    )
  }

  // EntityActionsBar (t-155, decision_axiomatica_2026-09-10 Decisión 1): reemplaza la
  // barra desktop + la barra mobile duplicada (bug t-151, que solo mostraba 3 de 6
  // botones en mobile) por una sola fuente de verdad de acciones.
  const accionesCotizador: EntityAction[] = [
    {
      id: 'nueva-cotizacion',
      label: '+ Nueva cotización',
      variant: 'secondary',
      onClick: () => router.push('/erp/cotizador/new'),
    },
    {
      id: 'editar-datos',
      label: 'Editar datos',
      variant: 'secondary',
      onClick: () => setMostrarEditarProyecto(true),
    },
    {
      // 2026-10-01 (diagnóstico UX, ronda 2): se muda del footer (que desaparece, fusionado con
      // el header) a este menú -- IVA/garantía casi no cambian por cotización, no necesitan un
      // botón propio siempre visible en la barra de resumen.
      id: 'iva-garantia',
      label: '$ IVA y garantía',
      variant: 'secondary',
      onClick: () => setMostrarParametrosFinancieros(true),
    },
    {
      id: 'propuesta-publica',
      label: 'Propuesta pública',
      variant: 'secondary',
      onClick: () => window.open(`/propuesta/${proyecto.id}`, '_blank'),
    },
    {
      // 2026-09-30 (diagnóstico UX): antes 'primary' igual que 'presentar' y 'generar-contrato'
      // — tres botones del mismo peso visual no dejaban claro cuál seguía. 'generar-contrato'
      // queda como el único primary (es el paso terminal del flujo); el resto baja a secondary.
      id: 'versiones-propuesta',
      label: estadoPublicacion?.tieneVersionPublicada ? 'Crear nueva versión' : 'Publicar',
      variant: 'secondary',
      onClick: () => setMostrarVersionesPropuesta(true),
    },
    {
      id: 'solo-lectura',
      label: 'Solo lectura',
      variant: 'secondary',
      onClick: () => window.open(`/erp/cotizador/${proyecto.id}?readonly=true`, '_blank'),
    },
    {
      id: 'presentar',
      label: '▶ Presentar',
      variant: 'secondary',
      onClick: () => {
        window.open(`/propuesta/${proyecto.id}`, '_blank', 'noopener')
        setModalPresentacionAbierto(true)
      },
    },
    {
      // t-166: la etiqueta refleja si el proyecto ya tiene contrato emitido — el modal hace
      // UPDATE en ese caso, no un alta nueva.
      id: 'generar-contrato',
      label: contrato ? 'Editar Contrato' : 'Generar Contrato',
      variant: 'primary',
      onClick: () => setMostrarContratoModal(true),
    },
    {
      id: 'generar-cuenta-cobro',
      label: 'Cuenta de Cobro',
      variant: 'secondary',
      hidden: !contrato || hitosList.length === 0,
      onClick: () => setMostrarCuentaCobroModal(true),
    },
    {
      id: 'eliminar',
      label: 'Eliminar',
      variant: 'destructive',
      hidden: proyecto.estado !== 'activa',
      onClick: async () => {
        if (window.confirm(`¿Eliminar la cotización "${proyecto.nombreProyecto}"?`)) {
          const ok = await eliminarProyectoAction(proyecto.id)
          if (ok) router.push('/erp/cotizador')
        }
      },
    },
  ]

  return (
    <div className="mx-auto max-w-5xl">
      {/*
        2026-10-01 (diagnóstico UX, ronda 2): header + footer fusionados en un solo bloque
        sticky arriba -- antes eran 4 filas de chrome persistente repartidas en dos extremos de
        la pantalla (header de 2 filas arriba, footer de 2 filas abajo, este último además
        chocando con el tab-bar del ERP en mobile), "desperdiciando mucho espacio" (feedback
        directo de Javier) y obligando a mirar en dos lugares distintos para una sola cosa
        (identidad+acciones+plata de ESTA cotización). Ahora son 2 filas, las dos arriba:
        identidad/acciones (EntityHeader, igual que antes) y una fila de resumen financiero
        compacta con Costos Operativos SIEMPRE visible (ya no detrás de un desglose colapsado
        ni de un modal) y un desglose opcional que se abre hacia abajo sin ser una barra sticky
        aparte. Nada queda fijo al fondo de la pantalla.
      */}
      <div className="sm:sticky top-0 z-10 bg-bg-raised shadow-sm">
        <EntityHeader
          codigo={proyecto.codigo}
          titulo={proyecto.nombreProyecto}
          subtitulo={cliente ? `· ${cliente.nombre}` : undefined}
          badges={
            (() => {
              const destinos = destinosEstadoValidos(store, proyecto.estado)
              // Siempre es un desplegable: antes, si el parámetro `transiciones_proyecto`
              // no existía en la base, se caía a un Badge sin acción y el proyecto quedaba
              // congelado en Lead para siempre. Los destinos ya incluyen el fallback default.
              return (
                <select
                  value={proyecto.estado}
                  disabled={destinos.length === 0}
                  onChange={(e) => {
                    store.proyectos.actualizarEstado(proyecto.id, e.target.value).catch((err) => {
                      mostrarError(err instanceof Error ? err.message : 'No se pudo cambiar el estado. Revisa tu conexión e intenta de nuevo.')
                    })
                  }}
                  aria-label="Estado del proyecto"
                  title={destinos.length === 0 ? 'Este estado no tiene transiciones disponibles' : 'Cambiar estado del proyecto'}
                  className="rounded-sm border border-border-subtle bg-bg-paper px-2 py-1 text-xs font-medium text-text-heading focus:border-brand focus:outline-none disabled:cursor-not-allowed disabled:opacity-70"
                >
                  <option value={proyecto.estado}>{ESTADO_LABELS_HEADER[proyecto.estado] ?? proyecto.estado}</option>
                  {destinos.map((destino) => (
                    <option key={destino} value={destino}>
                      {ESTADO_LABELS_HEADER[destino] ?? destino}
                    </option>
                  ))}
                </select>
              )
            })()
          }
        >
          {estadoPublicacion?.tieneVersionPublicada && estadoPublicacion.publicadaEn && (
            <span className="hidden lg:inline text-xs text-text-muted shrink-0 truncate max-w-[220px]" title="Última vez que el cliente vio una versión publicada de esta propuesta">
              v{estadoPublicacion.ultimaVersion}{estadoPublicacion.ultimoNombre ? ` · ${estadoPublicacion.ultimoNombre}` : ''} · publicada {formatRelativeDate(estadoPublicacion.publicadaEn)}
            </span>
          )}
          <EntityActionsBar actions={accionesCotizador} />
        </EntityHeader>

        {/* Resumen financiero — Costos Operativos siempre visible (pedido explícito de Javier);
            el resto del desglose (materiales, MO por categoría, imprevistos, descuento, ajuste,
            IVA) se abre con el toggle, sin bloquear permanentemente espacio de pantalla. */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 border-t border-border-subtle px-4 py-1.5 sm:px-6 gap-y-2">
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <span className="shrink-0 text-sm">
              <span className="text-text-muted">Total</span>{' '}
              <span className="font-mono font-semibold text-brand">{formatCurrency(total)}</span>
            </span>
            <span className="hidden shrink-0 text-xs text-text-muted sm:inline">
              Subtotal <span className="font-mono text-text-heading">{formatCurrency(subtotal)}</span>
            </span>
          </div>
          <div className="ml-auto flex flex-col sm:flex-row sm:items-center gap-1.5 w-full sm:w-auto">
            <span className="text-xs text-text-muted">Costos Op.</span>
            <MoneyInput
              value={aDigitos(proyecto.costosOperativos)}
              onChange={(v) => store.proyectos.actualizarParametrosFinancieros(proyecto.id, { costosOperativos: v || '0' })}
              className="w-full sm:w-40"
              aria-label="Costos operativos"
            />
          </div>
          <div className="w-full sm:w-auto flex justify-end sm:justify-start">
            <button
              type="button"
              onClick={() => setMostrarDesgloseFooter((v) => !v)}
              className="flex shrink-0 items-center gap-1 text-xs text-text-muted hover:text-text-heading transition-colors duration-fast"
              aria-expanded={mostrarDesgloseFooter}
              aria-label="Ver desglose de la cotización"
            >
              {mostrarDesgloseFooter ? '▲' : '▼'} Desglose
            </button>
          </div>
        </div>

        {mostrarDesgloseFooter && (
          <div className="max-h-[50vh] overflow-y-auto border-t border-border-subtle px-4 py-4 sm:px-6">
            <div className="mx-auto max-w-5xl space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-text-muted">Materiales</span>
                <span className="font-mono text-text-heading">{formatCurrency(materialesTotal)}</span>
              </div>
              <div>
                <div className="flex justify-between">
                  <span className="text-text-muted">Mano de Obra</span>
                  <span className="font-mono text-text-heading">{formatCurrency(moTotal)}</span>
                </div>
                <div className="pl-3 mt-1 space-y-0.5 text-xs text-text-muted">
                  <div className="flex justify-between">
                    <span>Desarrollo técnico</span>
                    <span className="font-mono">{formatCurrency(moDev)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Ensamblaje taller</span>
                    <span className="font-mono">{formatCurrency(moEns)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Instalación obra</span>
                    <span className="font-mono">{formatCurrency(moInst)}</span>
                  </div>
                </div>
              </div>
              <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2 pt-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-text-muted shrink-0">Imprevistos</span>
                  <MoneyInput
                    value={aDigitos(proyecto.imprevistosInstalacion)}
                    onChange={(v) => store.proyectos.actualizarParametrosFinancieros(proyecto.id, { imprevistosInstalacion: v || '0' })}
                    className="w-32"
                    aria-label="Imprevistos de instalación"
                  />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-text-muted shrink-0">Descuento</span>
                  <MoneyInput
                    value={aDigitos(proyecto.descuentoComercial)}
                    onChange={(v) => store.proyectos.actualizarParametrosFinancieros(proyecto.id, { descuentoComercial: v || '0' })}
                    className="w-32"
                    aria-label="Descuento comercial"
                  />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-text-muted shrink-0">Ajuste</span>
                  <MoneyInput
                    value={aDigitos(proyecto.ajusteArbitrario)}
                    onChange={(v) => store.proyectos.actualizarParametrosFinancieros(proyecto.id, { ajusteArbitrario: v || '0' })}
                    className="w-32"
                    aria-label="Ajuste arbitrario"
                  />
                </div>
              </div>
              <hr className="border-border-subtle" />
              <div className="flex justify-between font-semibold">
                <span className="text-text-heading">Subtotal</span>
                <span className="font-mono text-text-heading">{formatCurrency(subtotal)}</span>
              </div>
              {iva > 0 && (
                <div className="flex justify-between">
                  <span className="text-text-muted">IVA ({proyecto.porcentajeIva}%)</span>
                  <span className="font-mono text-text-heading">{formatCurrency(iva)}</span>
                </div>
          )}
        </div>
        </div>
        )}
      </div>

      {/* Contenido scrolleable */}
      <div className="px-3 sm:px-6 py-6">
        {(proyecto.direccionObra || proyecto.descripcionSemantica) && (
          <div className="mb-4 space-y-1">
            {proyecto.direccionObra && <p className="text-xs text-text-muted">{proyecto.direccionObra}</p>}
            {proyecto.descripcionSemantica && (
              <p className="text-sm text-text-muted italic border-l-2 border-gold-300 pl-3">
                {proyecto.descripcionSemantica}
              </p>
            )}
          </div>
        )}

      {tarifas.errores.length > 0 && (
        <div className="mb-4 space-y-1" role="alert">
          {tarifas.errores.map((e) => (
            <p key={e} className="text-sm text-error-text">{e}. Corrige el parámetro en Finanzas › Parámetros (pesos enteros, sin centavos).</p>
          ))}
        </div>
      )}
      {/* Espacios */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-text-muted">Espacios</h2>
          {/* Móvil: dos botones que abren hojas. El formulario inline queda solo en escritorio. */}
          <div className="flex sm:hidden gap-2">
            <Button
              variant="primary"
              size="md"
              className="h-11 flex-1 text-sm"
              onClick={() => setMostrarNuevoEspacioSheet(true)}
              disabled={creandoEspacio}
            >
              + Nuevo espacio
            </Button>
            <Button
              variant="ghost"
              size="md"
              className="h-11 text-sm border border-border-subtle"
              onClick={() => { setMostrarPlantillasCatalogoModal(true); void cargarPlantillasCatalogo() }}
              disabled={creandoEspacio}
            >
              <Copy size={14} /> Catálogo
            </Button>
          </div>
          <div className="hidden sm:flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <input
              ref={nuevoEspacioInputRef}
              type="text"
              value={nuevoEspacioNombre}
              onChange={(e) => setNuevoEspacioNombre(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && nuevoEspacioNombre.trim()) {
                  e.preventDefault()
                  crearEspacio()
                }
              }}
              placeholder="Añadir espacio..."
              className="rounded border border-border-subtle bg-bg-paper px-3 py-2 text-sm text-text-heading focus:border-gold-400 focus:outline-none sm:w-48 transition-all duration-fast"
              aria-label="Nombre del nuevo espacio"
              disabled={creandoEspacio}
            />
            <select
              value={nuevoEspacioTipo}
              onChange={(e) => setNuevoEspacioTipo(e.target.value)}
              className="rounded border border-border-subtle bg-bg-paper px-3 py-2 text-sm text-text-heading focus:border-gold-400 focus:outline-none transition-all duration-fast"
              aria-label="Tipo del nuevo espacio"
            >
              <option value="">Sin tipo</option>
              {TIPOS_ESPACIO.map((t) => (
                <option key={t.codigo} value={t.codigo}>{t.label}</option>
              ))}
            </select>
            <Button
              variant="secondary"
              size="md"
              className="h-10 text-sm w-full sm:w-auto"
              onClick={crearEspacio}
              disabled={creandoEspacio}
              aria-label="Crear nuevo espacio"
            >
              + Crear
            </Button>
            <Button
              variant="ghost"
              size="md"
              className="h-10 text-sm border border-border-subtle hover:border-gold-400 hover:text-gold-600 w-full sm:w-auto"
              onClick={() => { setMostrarPlantillasCatalogoModal(true); void cargarPlantillasCatalogo() }}
              disabled={creandoEspacio}
              title="Insertar una plantilla del catálogo (clase → instancia)"
            >
              <Copy size={14} /> + Desde Catálogo
            </Button>
          </div>
        </div>

        {mostrarNuevoEspacioSheet && (
          <Modal
            open={true}
            onClose={() => setMostrarNuevoEspacioSheet(false)}
            title="Nuevo espacio"
          >
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault()
                if (!nuevoEspacioNombre.trim()) return
                crearEspacio()
                setMostrarNuevoEspacioSheet(false)
              }}
            >
              <label className="block text-sm font-medium text-text-muted">
                Nombre del espacio
                <input
                  type="text"
                  autoFocus
                  value={nuevoEspacioNombre}
                  onChange={(e) => setNuevoEspacioNombre(e.target.value)}
                  placeholder="Ej: Cocina, Baño principal"
                  className="mt-1 block w-full h-11 rounded border border-border-subtle bg-bg-paper px-3 text-base text-text-heading focus:border-gold-400 focus:outline-none"
                />
              </label>
              <label className="block text-sm font-medium text-text-muted">
                Tipo
                <select
                  value={nuevoEspacioTipo}
                  onChange={(e) => setNuevoEspacioTipo(e.target.value)}
                  className="mt-1 block w-full h-11 rounded border border-border-subtle bg-bg-paper px-3 text-base text-text-heading focus:border-gold-400 focus:outline-none"
                >
                  <option value="">Sin tipo</option>
                  {TIPOS_ESPACIO.map((t) => (
                    <option key={t.codigo} value={t.codigo}>{t.label}</option>
                  ))}
                </select>
              </label>
              <div className="flex gap-2 pt-2">
                <Button type="submit" variant="primary" size="md" className="h-11 flex-1" disabled={!nuevoEspacioNombre.trim() || creandoEspacio}>
                  Crear espacio
                </Button>
                <Button type="button" variant="ghost" size="md" className="h-11" onClick={() => setMostrarNuevoEspacioSheet(false)}>
                  Cancelar
                </Button>
              </div>
            </form>
          </Modal>
        )}
        {mostrarPlantillasCatalogoModal && (
          <Modal
            open={true}
            onClose={() => setMostrarPlantillasCatalogoModal(false)}
            title="Seleccionar Plantilla del Catálogo"
          >
            <div className="space-y-4">
              <p className="text-xs text-text-muted">
                Elige una plantilla del catálogo para materializarla como espacio de esta cotización. Cada cotización recibe su propia copia independiente.
              </p>
              {cargandoPlantillas ? (
                <p className="text-xs text-text-muted">Cargando plantillas...</p>
              ) : plantillasCatalogo.length === 0 ? (
                <p className="text-xs text-text-muted italic">No hay plantillas activas en el catálogo.</p>
              ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 max-h-[65vh] overflow-y-auto p-1">
                  {plantillasCatalogo.map((p) => (
                    <div
                      key={p.id}
                      className="flex flex-col justify-between rounded border border-border-subtle bg-bg-paper p-3 hover:border-gold-400 hover:shadow-xs transition-all"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <Package size={20} className="text-xl" />
                          <h4 className="text-xs font-bold text-text-heading">{p.nombre}</h4>
                        </div>
                        {p.descripcion && (
                          <p className="mt-1 text-[11px] text-text-muted leading-relaxed">{p.descripcion}</p>
                        )}
                        <div className="mt-2 flex flex-wrap gap-1">
                          <span className="rounded bg-bg-alt px-1.5 py-0.5 text-[10px] font-mono text-text-muted">
                            {p.tipoEspacio}
                          </span>
                        </div>
                      </div>
                      <div className="mt-3 pt-2 border-t border-border-subtle flex justify-end">
                        <Button
                          variant="primary"
                          size="md"
                          onClick={() => void materializarDesdeCatalogo(p.id)}
                          disabled={creandoEspacio}
                        >
                          Materializar
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </Modal>
        )}
        {Array.from(gruposPorNombre.entries()).map(([nombreEspacio, variantes]) => (
          <EspacioGroupMemo
            key={nombreEspacio}
            nombreEspacio={nombreEspacio}
            variantes={variantes}
            catalogo={catalogo}
            expandido={gruposExpandidos.has(nombreEspacio)}
            onToggle={toggleGrupo}
            jornadasMap={jornadasMap}
            onUpdateJornadas={actualizarJornadas}
            tarifas={tarifas}
            proyectoId={proyecto.id}
          />
        ))}
      </section>

      {/* Contrato */}
      {contrato && (
        <section className="mt-6 rounded-lg border border-border-subtle bg-bg-raised p-6">
          <h3 className="font-semibold text-text-heading">Contrato · {contrato.codigoContrato}</h3>
          <p className="text-sm text-text-muted mt-1">Valor total: <span className="font-mono font-medium">{formatCurrency(parseNum(contrato.valorTotal))}</span> · Estado: {contrato.estado}</p>

          <div className="mt-3 flex items-center gap-2">
            <Button variant="primary" size="md" onClick={() => window.open(`/erp/cotizador/${proyecto.id}/contrato`, '_blank')}>
              Ver PDF del Contrato
            </Button>
          </div>

          {contrato.objetoItems && (
            <div className="mt-4">
              <p className="text-xs font-semibold uppercase text-text-muted">Objeto</p>
              <p className="text-sm text-text-heading mt-1">{contrato.objetoItems}</p>
            </div>
          )}

          <div className="mt-4">
            <p className="text-xs font-semibold uppercase text-text-muted mb-2">Plan de Pagos</p>
            {hitosList.length === 0 && (
              <p className="text-xs text-text-muted italic">Sin hitos definidos.</p>
            )}
            {hitosList.map((h) => (
              <div key={h.id} className="flex items-center justify-between border-b border-border-subtle py-2 text-sm last:border-0">
                <div>
                  <span className="font-mono font-medium text-text-heading">{h.orden}.</span>
                  <span className="ml-2 text-text-heading">{h.razon}</span>
                </div>
                <span className="font-mono text-text-heading">
                  {h.tipo === 'percentage' ? `${h.montoOPorcentaje}%` : formatCurrency(parseNum(h.montoOPorcentaje))}
                </span>
              </div>
            ))}

            {hitosList.length > 0 && (
              <div className="mt-3 flex justify-between text-sm font-semibold border-t border-border-subtle pt-2">
                <span className="text-text-muted">Suma de hitos</span>
                <span className="font-mono text-text-heading">
                  {hitosList.reduce((s, h) => s + parseNum(h.montoOPorcentaje), 0)}%
                </span>
              </div>
            )}
           </div>
          </section>
         )}

      {/* Modal Generar / Editar Contrato (t-166): recibe el contrato y sus hitos ya
            persistidos, para que reabrirlo no arranque de nuevo en los defaults. */}
        {mostrarContratoModal && proyecto && (
          <ContratoModal
            proyecto={proyecto}
            cliente={cliente}
            espacios={espaciosActivos}
            itemsPorEspacio={new Map(espaciosActivos.map((esp) => [esp.id, store.items.porVariante(esp.id).filter((it) => !it.esReferencial)]))}
            catalogo={catalogo}
            valorTotalCotizacion={total}
            clientes={store.clientes.listar()}
            contratoExistente={contrato}
            hitosExistentes={hitosList}
            onClose={() => setMostrarContratoModal(false)}
            onSaved={() => setMostrarContratoModal(false)}
          />
        )}

        {/* Modal Generar Cuenta de Cobro: permite seleccionar un hito del contrato y generar
              el PDF de cuenta de cobro estándar Colombia (emisor → "Debe a" cliente, concepto,
              valor en número y letras, firma del representante legal). */}
        {mostrarCuentaCobroModal && proyecto && contrato && (
          <CuentaCobroModal
            open={mostrarCuentaCobroModal}
            onClose={() => setMostrarCuentaCobroModal(false)}
            contrato={contrato}
            hitos={hitosList}
            cliente={cliente}
            proyecto={proyecto}
          />
        )}

        {/* Modal Editar datos del proyecto (t-143) */}
        {mostrarEditarProyecto && (
          <EditarProyectoModal
            proyecto={proyecto}
            clientes={store.clientes.listar()}
            actualizarProyecto={store.proyectos.actualizar}
            onClose={() => setMostrarEditarProyecto(false)}
            onSaved={() => setMostrarEditarProyecto(false)}
          />
        )}

        {/* Módulo consolidado de parametrización financiera (2026-09-11): impuestos,
            garantía, costos operativos, imprevistos, descuento, ajuste — todo en un solo
            lugar discoverable, en vez de repartido entre el header y "Editar datos".
            onGuardar usa el store escopado de ESTA pantalla (useCotizadorCompat), no el
            store de datos (retirado) global — de lo contrario el subtotal no se actualiza al guardar
            (bug real reportado por Javier 2026-09-11: escribía en Neon correctamente, pero
            la pantalla seguía leyendo el snapshot TanStack Query viejo hasta el próximo poll). */}
        {mostrarParametrosFinancieros && (
          <ParametrosFinancierosModal
            proyecto={proyecto}
            onGuardar={(partial) => store.proyectos.actualizarParametrosFinancieros(proyecto.id, partial)}
            onClose={() => setMostrarParametrosFinancieros(false)}
            onSaved={() => setMostrarParametrosFinancieros(false)}
          />
        )}

        {/* Control de versiones de la propuesta pública (2026-09-11): preview sin guardar,
            nombre libre por versión, eliminar versiones de prueba. */}
        {mostrarVersionesPropuesta && (
          <VersionesPropuestaModal
            proyectoId={proyecto.id}
            onClose={() => setMostrarVersionesPropuesta(false)}
          />
        )}

        {/* Modo Presentación Comercial (ZN-004 / F-08-ext) */}
        {modalPresentacionAbierto && proyecto && (
          <ModalPresentador
            proyectoId={proyecto.id}
            slides={generarSlides(
              proyecto,
              cliente ?? null,
              espaciosBase,
              espaciosBase.flatMap((esp) => store.items.porVariante(esp.id)),
              catalogo,
            )}
            onCrearNota={async (data) => {
              await crearNotaReunion.mutateAsync(data)
            }}
            onCerrar={() => setModalPresentacionAbierto(false)}
          />
        )}
      </div>

      {/* Dock móvil: total acumulado + CTA. Se dibuja en la pila inferior del shell (mobile-dock.tsx). */}
      <MobileDock
        info={
          <>
            <span className="text-[10px] text-text-muted">Total acumulado del proyecto</span>
            <span className="font-mono font-semibold text-text-heading text-clamp-money">
              {formatCurrency(total)}
            </span>
          </>
        }
        primary={[{
          key: 'cta',
          label: contrato ? 'Generar Contrato' : '+ Añadir Espacio',
          ariaLabel: contrato ? 'Generar Contrato' : 'Añadir espacio',
          variant: 'primary',
          onSelect: () => {
            if (contrato) setMostrarContratoModal(true)
            else if (isMobile) setMostrarNuevoEspacioSheet(true)
            else crearEspacio()
          },
        }]}
      />

    </div>
  )
}

