'use client'

import { useState, useMemo, useCallback, useEffect, useRef } from 'react'
import { MobileDock, MobileActionSheet } from '@/components/veta/mobile-dock'
import { useParams, useSearchParams, useRouter } from 'next/navigation'
import { Button } from '@/components/veta/button'
import { EntityHeader } from '@/components/veta/entity-header'
import { EntityActionsBar, type EntityAction } from '@/components/veta/entity-actions-bar'
import { Package, Copy, UploadCloud, Share2 } from 'lucide-react'
import { Modal } from '@/components/veta/modal'

import { ContratoModal } from '../ContratoModal'
import { CuentaCobroModal } from '@/components/negocio/cuenta-cobro-modal'
import { EditarProyectoModal } from '@/components/negocio/editar-proyecto-modal'
import { ParametrosFinancierosModal } from '@/components/negocio/parametros-financieros-modal'
import { ModalPresentador } from '@/components/negocio/ModalPresentador'
import { generarSlides, type EspacioVariante } from '@/lib/data'
import { CotizadorCompatProvider, useCotizadorCompat } from '@/lib/data/queries/cotizador-compat'
import { eliminarProyectoAction, listarPlantillasEspacioAction } from '@/lib/data/actions/core'
import { useCrearNotaReunionMutation, usePublicarPropuestaMutation } from '@/lib/data/queries/useCotizadorQueries'
import { TIPOS_ESPACIO } from '@/lib/catalogos/tipos-espacio'
import { usePendingGuard } from '@/lib/hooks/usePendingGuard'
import { useIsMobile } from '@/lib/hooks/useMediaQuery'
import { useToast } from '@/components/veta/toast-provider'
import { useEstadoPublicacionPropuesta, useLeadDeProyectoQuery } from '@/lib/data/queries/useCotizadorQueries'
import { VersionesPropuestaModal } from '@/components/negocio/versiones-propuesta-modal'
import { formatRelativeDate } from '@/lib/utils/format'
import { derivarTarifas, buildJornadasMap, destinosEstadoValidos, type JornadasTuple } from '@/lib/cotizador/tarifas'
import { EspacioGroupMemo } from '../components/EspacioGroup'
import { VistaSoloLectura } from '../components/VistaSoloLectura'
import { formatCurrency } from '@/lib/utils/format'
import { montosManoObra } from '@/lib/propuesta/mano-obra'
import { calcularResumenCostos, seleccionarContractuales } from '@/lib/propuesta/resumen-costos'
import { ETIQUETA_ESTADO_PROYECTO_ERP as ESTADO_LABELS_HEADER } from '@/lib/dominio/estados-proyecto'
import { ResumenFinancieroCotizador, BotonCostosOperativos } from '../components/ResumenFinancieroCotizador'
import { ContratoResumen } from '../components/ContratoResumen'
import { CondicionesComercialesCard } from '../components/CondicionesComercialesCard'
import { SelectorEtapaLead } from '../components/SelectorEtapaLead'

// Selector de estado del header (2026-10-01): mismo mapeo de labels que el antiguo Kanban comercial
// (pantalla de comercial retirada; ver historial git), duplicado a propósito -- son dos pantallas independientes y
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
  // F3: "Compartir" publica directo si no hay versión (mismo hook que el modal de versiones).
  const publicarPropuesta = usePublicarPropuestaMutation(proyectoId)
  // Lead ligado al proyecto: si existe, el encabezado muestra su desplegable de etapa.
  const { data: leadProyecto } = useLeadDeProyectoQuery(proyectoId)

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
  const [mostrarVersionesPropuesta, setMostrarVersionesPropuesta] = useState(false)
  const [mostrarPlantillasCatalogoModal, setMostrarPlantillasCatalogoModal] = useState(false)
  const [plantillasCatalogo, setPlantillasCatalogo] = useState<{ id: string; nombre: string; tipoEspacio: string; descripcion: string | null; icono: string | null }[]>([])
  const [cargandoPlantillas, setCargandoPlantillas] = useState(false)
  const [modalPresentacionAbierto, setModalPresentacionAbierto] = useState(false)
  // Hoja de inversión (menor de xl): se abre desde el botón "Inversión" de la fila 2 o el total del dock.
  const [mostrarResumenMovil, setMostrarResumenMovil] = useState(false)
  // Confirmación de "Compartir" cuando no hay versión publicada (DISENIO 1.13 / D3: modal existente).
  const [confirmarPublicarCompartir, setConfirmarPublicarCompartir] = useState(false)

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
  const { mostrarError, mostrarInfo } = useToast()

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

  // O6/F2: mismo cálculo que la propuesta pública (lib/propuesta/resumen-costos). La selección
  // contractual excluye las variantes ocultas en la propuesta, igual que la pantalla pública.
  const resumenCostos = calcularResumenCostos(
    seleccionarContractuales(espaciosBase).map((e) => ({
      id: e.id,
      items: store.items.porVariante(e.id),
      manoObra: montosManoObra(jornadasMap[e.id] ?? {}, tarifas),
    })),
    proyecto,
  )
  const { materialesTotal, moDev, moEns, moInst, moTotal, costosOperativos, imprevistos, descuento, ajuste, subtotal, iva, total } = resumenCostos.costos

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

  // Fila 2: solo la versión vigente (sin total; el total vive en la columna de inversión y en el dock).
  const chipVersion = !estadoPublicacion
    ? 'Cargando estado de la propuesta…'
    : !estadoPublicacion.tieneVersionPublicada || !estadoPublicacion.publicadaEn
      ? 'Sin propuesta publicada'
      : `v${estadoPublicacion.ultimaVersion} · Publicada ${formatRelativeDate(estadoPublicacion.publicadaEn)}`

  // "Compartir": copia el enlace público. Sin versión publicada, primero confirma con el modal
  // existente (DISENIO 1.13 / D3) y publica con el mismo hook que el modal de versiones.
  const copiarEnlacePropuesta = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/propuesta/${proyecto.id}`)
      mostrarInfo('Enlace de la propuesta copiado')
    } catch (err) {
      mostrarError(err instanceof Error ? err.message : 'No se pudo copiar el enlace. Revisa tu conexión e intenta de nuevo.')
    }
  }

  const compartirPropuesta = () => {
    if (!estadoPublicacion) return
    if (!estadoPublicacion.tieneVersionPublicada) {
      setConfirmarPublicarCompartir(true)
      return
    }
    void copiarEnlacePropuesta()
  }

  const publicarYCopiarEnlace = async () => {
    setConfirmarPublicarCompartir(false)
    try {
      await publicarPropuesta.mutateAsync(undefined)
    } catch (err) {
      mostrarError(err instanceof Error ? err.message : 'No se pudo publicar la propuesta. Revisa tu conexión e intenta de nuevo.')
      return
    }
    await copiarEnlacePropuesta()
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
    // Ancho: max-w-7xl solo en esta pantalla, para alojar la columna de inversión (20rem) en lg+.
    <div className="mx-auto max-w-7xl">
      {/*
        Layout (rediseño cotizador): el encabezado sticky tiene dos filas. Fila 1: identidad y
        acciones de la entidad (EntityHeader). Fila 2: versión vigente a la izquierda y tres
        acciones compactas con ícono (Publicar, Compartir, Costos operativos) en una sola línea.
        El resumen de inversión NO está en el encabezado: vive en la columna lateral derecha
        (lg+, sticky) o, en móvil, en una hoja que se abre desde el total de la barra inferior.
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
                <div className="flex flex-wrap items-center gap-2">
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
                  {leadProyecto && <SelectorEtapaLead proyectoId={proyectoId} lead={leadProyecto} />}
                </div>
              )
            })()
          }
        >
          <EntityActionsBar actions={accionesCotizador} />
        </EntityHeader>

        {/* Fila 2: versión vigente (izquierda) y acciones con ícono y etiqueta corta en una sola línea
            (derecha). 44px mínimo táctil. "Inversión · $X" solo existe bajo xl (abre la hoja). */}
        <div className="flex items-center gap-2 px-4 sm:px-6 py-1.5">
          <p
            className="min-w-0 flex-1 truncate text-xs text-text-muted"
            title="Versión que el cliente ve en la propuesta pública"
          >
            {chipVersion}
          </p>
          <div className="flex shrink-0 items-center gap-1.5">
            <Button
              type="button"
              variant="secondary"
              size="md"
              className="xl:hidden min-h-11 px-2.5 whitespace-nowrap font-mono tabular-nums"
              onClick={() => setMostrarResumenMovil(true)}
              aria-haspopup="dialog"
              title="Ver el detalle de la inversión"
            >
              Inversión · {formatCurrency(total)}
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="md"
              className="min-h-11 min-w-11 px-2.5 whitespace-nowrap"
              onClick={() => setMostrarVersionesPropuesta(true)}
              aria-label={estadoPublicacion?.tieneVersionPublicada ? 'Publicar nueva versión' : 'Publicar'}
              title={estadoPublicacion?.tieneVersionPublicada ? 'Publicar nueva versión' : 'Publicar'}
            >
              <UploadCloud className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="sm:hidden">Publicar</span>
              <span className="hidden sm:inline">
                {estadoPublicacion?.tieneVersionPublicada ? 'Publicar nueva versión' : 'Publicar'}
              </span>
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="md"
              className="min-h-11 min-w-11 px-2.5 whitespace-nowrap"
              onClick={compartirPropuesta}
              disabled={!estadoPublicacion || publicarPropuesta.isPending}
              aria-label="Compartir"
              title="Copia el enlace de la propuesta pública"
            >
              <Share2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Compartir</span>
            </Button>
            <BotonCostosOperativos proyecto={proyecto} />
          </div>
        </div>
      </div>

      {/* Contenido: columna principal (espacios) + columna lateral de inversión en lg+. */}
      <div className="px-3 sm:px-6 py-6 xl:grid xl:grid-cols-[minmax(0,1fr)_20rem] xl:items-start xl:gap-6">
      <div className="min-w-0">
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
        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:justify-between sm:items-center gap-3">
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
          <div className="hidden sm:flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2">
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

      <CondicionesComercialesCard key={proyecto.id} proyecto={proyecto} />

      {contrato && <ContratoResumen contrato={contrato} hitosList={hitosList} proyectoId={proyecto.id} />}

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

        {/* Confirmación de "Compartir" sin versión publicada (DISENIO 1.13 / D3). */}
        <Modal
          open={confirmarPublicarCompartir}
          onClose={() => setConfirmarPublicarCompartir(false)}
          title="Publicar la propuesta"
        >
          <div className="space-y-4">
            <p className="text-sm text-text-muted">
              Esta cotización no tiene una versión publicada. Al publicarla, el cliente podrá ver la propuesta con el enlace que se copia.
            </p>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" size="md" onClick={() => setConfirmarPublicarCompartir(false)}>
                Cancelar
              </Button>
              <Button
                type="button"
                variant="primary"
                size="md"
                onClick={() => void publicarYCopiarEnlace()}
                disabled={publicarPropuesta.isPending}
              >
                Publicar y copiar enlace
              </Button>
            </div>
          </div>
        </Modal>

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

        {/* Columna lateral de inversión (xl+): sticky bajo el encabezado (dos filas, ~7rem). Solo lectura.
            Menor de xl: el mismo resumen vive en la hoja que abre el botón "Inversión · $X". */}
        <aside className="hidden xl:block xl:sticky xl:top-28 xl:self-start">
          <ResumenFinancieroCotizador
            proyecto={proyecto}
            materialesTotal={materialesTotal}
            moTotal={moTotal}
            moDev={moDev}
            moEns={moEns}
            moInst={moInst}
            subtotal={subtotal}
            iva={iva}
            total={total}
          />
        </aside>
      </div>

      {/* Menor de xl (móvil y tablet): detalle de inversión como hoja, desde el botón de la fila 2 o el dock. */}
      <MobileActionSheet
        open={mostrarResumenMovil}
        onClose={() => setMostrarResumenMovil(false)}
        title="Inversión"
        ocultarDesde="xl"
      >
        <ResumenFinancieroCotizador
          proyecto={proyecto}
          materialesTotal={materialesTotal}
          moTotal={moTotal}
          moDev={moDev}
          moEns={moEns}
          moInst={moInst}
          subtotal={subtotal}
          iva={iva}
          total={total}
        />
      </MobileActionSheet>

      {/* Dock móvil: total acumulado (abre la hoja de inversión) + CTA. Se dibuja en la pila inferior del shell. */}
      <MobileDock
        info={
          <button
            type="button"
            onClick={() => setMostrarResumenMovil(true)}
            aria-haspopup="dialog"
            className="flex min-h-11 flex-col items-start justify-center text-left"
          >
            <span className="text-xs text-text-muted">Total del proyecto ▴</span>
            <span className="font-mono font-semibold text-text-heading text-clamp-money">
              {formatCurrency(total)}
            </span>
          </button>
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

