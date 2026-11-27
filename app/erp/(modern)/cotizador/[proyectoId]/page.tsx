'use client'

import { useState, useMemo, useCallback, useEffect, useRef, memo, type ReactElement } from 'react'
import { MobileDock, MobileActionSheet } from '@/components/veta/mobile-dock'
import { useParams, useSearchParams, useRouter } from 'next/navigation'
import { Badge } from '@/components/veta/badge'
import { Button } from '@/components/veta/button'
import { EntityHeader } from '@/components/veta/entity-header'
import { EntityActionsBar, type EntityAction } from '@/components/veta/entity-actions-bar'
import { Package, Copy, Trash2, Check } from 'lucide-react'
import { MoneyInput } from '@/components/veta/money-input'
import { parteEnteraDb } from '@/lib/utils/dinero'
import { calcularTotalesCotizacion } from '@/lib/dinero/calculo'
import { NumberInput } from '@/components/veta/number-input'
import { SmartSearch } from '@/components/veta/smart-search'
import { ImagePicker } from '@/components/veta/image-picker'
import { SlotImagen } from '@/components/imagen/slot-imagen'
import { SLOT_ESPACIO_FOTOS, SLOT_ESPACIO_DISENIO, SLOT_ESPACIO_REFERENCIA } from '@/lib/imagen/slots/cotizador'
import { leerImagenes } from '@/lib/imagen/persistencia'
import type { ImagenGuardada } from '@/lib/imagen/tipos'
import { GalleryOverlay } from '@/components/veta/gallery-lightbox'
import { FilePicker } from '@/components/veta/file-picker'
import { ItemMiniatura } from '@/components/veta/item-miniatura'
import { ItemEditorModal } from '@/components/veta/item-editor-modal'
import { ProductoFormModal } from '@/components/veta/producto-form-modal'
import { AcabadoPicker, type AcabadoSeleccionado } from '@/components/veta/acabado-picker'
import { Modal } from '@/components/veta/modal'

import { ContratoModal } from '../ContratoModal'
import { CuentaCobroModal } from '@/components/veta/cuenta-cobro-modal'
import { EditarProyectoModal } from '@/components/veta/editar-proyecto-modal'
import { ParametrosFinancierosModal } from '@/components/veta/parametros-financieros-modal'
import { ModalPresentador } from '@/components/veta/ModalPresentador'
import { generarSlides, type ProductoCatalogo, type ItemVariante, type EspacioVariante, type EspacioArtefacto, type GrupoItem, type ContenedorDescriptivo } from '@/lib/data'
import { CotizadorCompatProvider, useCotizadorCompat, type CotizadorCompatStore } from '@/lib/data/queries/cotizador-compat'
import { eliminarProyectoAction, crearNotaReunionAction, duplicarGrupoAction, actualizarGrupoItemAction, obtenerContenedorDescriptivoGrupoAction, materializarPlantillaAction, listarPlantillasEspacioAction, guardarEspacioComoPlantillaAction } from '@/lib/data/actions/core'
import { PARAMETROS_DEFAULT, type ParametrosJornadas } from '@/lib/modules/finanzas'
import { TIPOS_ESPACIO } from '@/lib/catalogos/tipos-espacio'
import { usePendingGuard } from '@/lib/hooks/usePendingGuard'
import { useIsMobile } from '@/lib/hooks/useMediaQuery'
import { useToast } from '@/components/veta/toast-provider'
import { useDebouncedInput } from '@/lib/hooks/useDebouncedInput'
import { useEstadoPublicacionPropuesta } from '@/lib/data/queries/useCotizadorQueries'
import { VersionesPropuestaModal } from '@/components/veta/versiones-propuesta-modal'
import { formatRelativeDate } from '@/lib/utils/format'
import { destinosProyectoValidos } from '@/lib/data/transiciones-proyecto'
import { GrupoNodo } from '@/components/cotizador/GrupoNodo'
import { GrupoDescripcionEditor } from '@/components/cotizador/GrupoDescripcionEditor'
import { DropdownMenu } from '@/components/veta/dropdown-menu'
import { ContenedorDetalles } from '@/components/veta/contenedor-detalles'
import { MarkdownField } from '@/components/veta/markdown-field'
import { BulkActionsBar } from '@/components/cotizador/BulkActionsBar'
import { useItemSelection } from '@/lib/hooks/useItemSelection'
import { useAutosave, combinarEstados } from '@/lib/hooks/autosave'
import { AutosaveStatus } from '@/components/veta/autosave-status'

/* Wrapper local para el input de "Grupo referencial": vive dentro de un `.map()`, así que el hook
   no puede llamarse directamente en el callback del map (violaría Rules of Hooks) -- por eso se
   envuelve en su propio componente, igual que NumberInput/MoneyInput envuelven useDebouncedInput. */
function GrupoReferencialInput({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const { local, onChangeLocal, onBlurLocal } = useDebouncedInput(value, onChange)
  return (
    <input
      type="text"
      value={local}
      onChange={(e) => onChangeLocal(e.target.value)}
      onBlur={onBlurLocal}
      placeholder="Grupo (ej. Ventanas)"
      className="rounded border border-border-subtle bg-bg-paper px-1.5 py-0.5 text-xs text-text-heading focus:border-gold-400 focus:outline-none w-full sm:w-48"
      aria-label="Grupo referencial"
    />
  )
}

function formatCOP(amount: number): string {
  return new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount)
}

// Semántica decidida por el Supervisor (2026-08-09): tarifa horaria por rol
// (panel Finanzas, claves valor_hora_*) × jornadas por espacio (días).
// Una jornada = HORAS_POR_JORNADA horas-hombre.
const HORAS_POR_JORNADA = 8

function parseNum(s: string | null | undefined): number {
  if (!s) return 0
  const n = Number(s)
  return Number.isFinite(n) ? n : 0
}

/** Mismo helper que parametros-financieros-modal.tsx: deja solo dígitos, para alimentar
 *  MoneyInput (que espera un string de dígitos crudos, no un numeric string con decimales). */
// t-194: antes quitaba todo lo que no fuera dígito, así que "250000.00" (numeric de Postgres)
// se volvía "25000000" (×100). Ahora toma solo la parte entera.
function aDigitos(s: string | null | undefined): string {
  return parteEnteraDb(s)
}

interface TarifasMO {
  tarifaDev: number
  tarifaAssembly: number
  tarifaInstall: number
}

function derivarTarifas(store: Pick<CotizadorCompatStore, 'parametros'>): TarifasMO {
  const parametros = obtenerParametrosJornadas(store)
  const hora = (rol: keyof ParametrosJornadas['valorHoraPorRol']) => parseNum(parametros.valorHoraPorRol[rol])
  return {
    tarifaDev: hora('desarrollador'),
    tarifaAssembly: hora('carpintero'),
    tarifaInstall: hora('auxiliar'),
  }
}

type JornadasTuple = { dev: string; ens: string; inst: string }

function buildJornadasMap(espacios: EspacioVariante[]): Record<string, JornadasTuple> {
  const map: Record<string, JornadasTuple> = {}
  espacios.forEach((e) => {
    map[e.id] = { dev: e.jornadasDesarrolloTecnico, ens: e.jornadasEnsamblajeTaller, inst: e.jornadasInstalacionObra }
  })
  return map
}

function obtenerParametrosJornadas(store: Pick<CotizadorCompatStore, 'parametros'>): ParametrosJornadas {
  const p = (k: string) => store.parametros.obtenerPorClave(k)?.valorTexto ?? store.parametros.obtenerPorClave(k)?.valorNumeric ?? null
  return {
    valorHoraPorRol: {
      desarrollador: p('valor_hora_desarrollador') ?? PARAMETROS_DEFAULT.jornadas.valorHoraPorRol.desarrollador,
      carpintero: p('valor_hora_carpintero') ?? PARAMETROS_DEFAULT.jornadas.valorHoraPorRol.carpintero,
      auxiliar: p('valor_hora_auxiliar') ?? PARAMETROS_DEFAULT.jornadas.valorHoraPorRol.auxiliar,
    },
    horasPorTarea: {},
    arriendoTallerPorDia: p('arriendo_taller_por_dia') ?? PARAMETROS_DEFAULT.jornadas.arriendoTallerPorDia,
    diasHabilesPorMes: parseInt(p('dias_habiles_por_mes') ?? String(PARAMETROS_DEFAULT.jornadas.diasHabilesPorMes)),
  }
}

// Selector de estado del header (2026-10-01): mismo mapeo de labels que el Kanban comercial
// (`app/erp/comercial/page.tsx`), duplicado a propósito -- son dos pantallas independientes y
// el mapeo es de 10 líneas, no amerita una dependencia cruzada entre rutas.
const ESTADO_LABELS_HEADER: Record<string, string> = {
  activa: 'Lead',
  enviada: 'Propuesta',
  negociacion: 'En Negociación',
  en_contrato: 'En Contrato',
  retoma: 'Retoma de Medidas',
  pre_produccion: 'Pre-Producción',
  produccion: 'Producción',
  entregado: 'Entregado',
  perdida: 'Perdida',
  cancelada: 'Cancelada',
}

/** Destinos válidos desde `estadoActual` según el parámetro `transiciones_proyecto` -- el mismo
 *  criterio que ya usa `actualizarEstadoProyectoAction` para validar server-side. Si el parámetro
 *  no existe o no trae el estado, no hay destinos (el selector no se muestra). */
function destinosEstadoValidos(store: Pick<CotizadorCompatStore, 'parametros'>, estadoActual: string): string[] {
  const raw = store.parametros.obtenerPorClave('transiciones_proyecto')?.valorTexto
  return destinosProyectoValidos(estadoActual, raw)
}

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
  const { tarifaDev, tarifaAssembly, tarifaInstall } = tarifas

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
      await guardCrearEspacio(async () => {
        const espacioId = await materializarPlantillaAction(plantillaId, proyectoId)
        // El espacio nuevo llega por polling; no hace falta hacer nada más aquí.
        return espacioId
      })
    } catch (err) {
      mostrarError(err instanceof Error ? err.message : 'No se pudo insertar la plantilla en la cotización.')
    }
  }, [guardCrearEspacio, proyectoId, mostrarError])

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

  const moDev = espaciosActivos.reduce(
    (sum, e) => sum + parseNum(jornadasMap[e.id]?.dev ?? '0') * tarifaDev,
    0,
  )
  const moEns = espaciosActivos.reduce(
    (sum, e) => sum + parseNum(jornadasMap[e.id]?.ens ?? '0') * tarifaAssembly,
    0,
  )
  const moInst = espaciosActivos.reduce(
    (sum, e) => sum + parseNum(jornadasMap[e.id]?.inst ?? '0') * tarifaInstall,
    0,
  )
  const moTotal = moDev + moEns + moInst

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
              <span className="font-mono font-semibold text-brand">{formatCOP(total)}</span>
            </span>
            <span className="hidden shrink-0 text-xs text-text-muted sm:inline">
              Subtotal <span className="font-mono text-text-heading">{formatCOP(subtotal)}</span>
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
                <span className="font-mono text-text-heading">{formatCOP(materialesTotal)}</span>
              </div>
              <div>
                <div className="flex justify-between">
                  <span className="text-text-muted">Mano de Obra</span>
                  <span className="font-mono text-text-heading">{formatCOP(moTotal)}</span>
                </div>
                <div className="pl-3 mt-1 space-y-0.5 text-xs text-text-muted">
                  <div className="flex justify-between">
                    <span>Desarrollo técnico</span>
                    <span className="font-mono">{formatCOP(moDev)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Ensamblaje taller</span>
                    <span className="font-mono">{formatCOP(moEns)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Instalación obra</span>
                    <span className="font-mono">{formatCOP(moInst)}</span>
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
                <span className="font-mono text-text-heading">{formatCOP(subtotal)}</span>
              </div>
              {iva > 0 && (
                <div className="flex justify-between">
                  <span className="text-text-muted">IVA ({proyecto.porcentajeIva}%)</span>
                  <span className="font-mono text-text-heading">{formatCOP(iva)}</span>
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
          <p className="text-sm text-text-muted mt-1">Valor total: <span className="font-mono font-medium">{formatCOP(parseNum(contrato.valorTotal))}</span> · Estado: {contrato.estado}</p>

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
                  {h.tipo === 'percentage' ? `${h.montoOPorcentaje}%` : formatCOP(parseNum(h.montoOPorcentaje))}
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
            useDataStore() global — de lo contrario el subtotal no se actualiza al guardar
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
              await crearNotaReunionAction(data)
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
              {formatCOP(total)}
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

/**
 * P-03 — Detalle de cotización, solo lectura (disenio_p03_detalle_solo_lectura.md).
 * Misma ruta y mismos datos que P-04 (CotizadorPage) — todos los totales se
 * pasan ya calculados desde ahí para garantizar que coinciden exactamente con
 * el editor (CA-11), en vez de recalcularlos acá y arriesgar que diverjan.
 */
function VistaSoloLectura({
  proyecto,
  cliente,
  espaciosActivos,
  store,
  contrato,
  hitosList,
  tarifas,
  materialesTotal,
  moDev,
  moEns,
  moInst,
  moTotal,
  costosOperativos,
  imprevistos,
  descuento,
  ajuste,
  subtotal,
  iva,
  total,
}: {
  proyecto: NonNullable<ReturnType<CotizadorCompatStore['proyectos']['obtenerPorId']>>
  cliente: ReturnType<CotizadorCompatStore['clientes']['obtenerPorId']>
  espaciosActivos: EspacioVariante[]
  store: CotizadorCompatStore
  contrato: ReturnType<CotizadorCompatStore['contratos']['porProyecto']>
  hitosList: ReturnType<CotizadorCompatStore['hitos']['porContrato']>
  tarifas: TarifasMO
  materialesTotal: number
  moDev: number
  moEns: number
  moInst: number
  moTotal: number
  costosOperativos: number
  imprevistos: number
  descuento: number
  ajuste: number
  subtotal: number
  iva: number
  total: number
}) {
  const router = useRouter()
  const puedeEditar = ['activa', 'enviada', 'en_contrato'].includes(proyecto.estado)

  return (
    <div className="mx-auto max-w-5xl px-6 py-6">
      <div className="mb-4 rounded border border-gold-300 bg-gold-100/40 px-3 py-1.5 text-xs text-text-muted">
        Cotizador — Solo Lectura
      </div>

      {/* HeaderProyectoDisplay */}
      <div className="mb-6 rounded-lg border border-border-subtle bg-bg-raised p-5">
        <EntityHeader
          variant="stacked"
          className=""
          titulo={proyecto.nombreProyecto}
          subtitulo={
            <>
              {cliente && (
                <p>{cliente.nombre} · {cliente.telefono ?? 's/tel'} · {cliente.email ?? 's/email'}</p>
              )}
              {proyecto.direccionObra && <p className="text-xs mt-1">{proyecto.direccionObra}</p>}
            </>
          }
          badges={
            <>
              <Badge tone={proyecto.estado === 'activa' ? 'info' : proyecto.estado === 'produccion' ? 'danger' : 'warning'} dot>
                {proyecto.estado}
              </Badge>
              <Badge tone="neutral">{proyecto.tipoProyecto}</Badge>
            </>
          }
        />
        <div className="mt-3 grid grid-cols-2 gap-2 text-xs text-text-muted sm:grid-cols-4">
          <span>Costos operativos: {formatCOP(costosOperativos)}</span>
          <span>Imprevistos: {formatCOP(imprevistos)}</span>
          <span className={descuento > 0 ? 'text-red-600' : ''}>Descuento: {formatCOP(descuento)}</span>
          <span>IVA: {proyecto.aplicaIva ? `Sí (${proyecto.porcentajeIva}%)` : 'No'}</span>
          <span>Garantía: {proyecto.garantiaAnios} años</span>
        </div>
      </div>

      {/* EspacioCardReadOnly + ItemRowDisplay */}
      <section className="mb-6 space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-text-muted">Espacios</h2>
        {espaciosActivos.map((esp) => {
          const items = store.items.porVariante(esp.id)
          const contractuales = items.filter((it) => !it.esReferencial)
          const referenciales = items.filter((it) => it.esReferencial)
          return (
            <div key={esp.id} className="rounded-lg border border-border-subtle bg-bg-raised p-4">
              <div className="flex items-center gap-2 mb-2">
                <span className="font-medium text-text-heading">{esp.nombreEspacio}</span>
                <Badge tone="neutral">{esp.nombreVariante}</Badge>
              </div>
              {contractuales.map((item) => (
                <div key={item.id} className="flex justify-between text-sm border-b border-border-subtle/50 py-1 last:border-0">
                  <span className="text-text-heading">{item.nombrePersonalizado ?? 'Ítem'} · {item.cantidad}</span>
                  <span className="font-mono text-text-muted">{formatCOP(parseNum(item.precioUnitario))} → {formatCOP(parseNum(item.totalLinea))}</span>
                </div>
              ))}
              {referenciales.length > 0 && (
                <div className="mt-2 border-t border-dashed border-gold-300 pt-2">
                  <p className="text-[11px] font-semibold uppercase text-gold-700 mb-1">Presupuesto adicional (referencial)</p>
                  {referenciales.map((item) => (
                    <div key={item.id} className="flex items-center justify-between text-xs text-text-muted py-0.5">
                      <span className="flex items-center gap-1.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-gold-500" />
                        {item.nombrePersonalizado ?? 'Ítem'}
                      </span>
                      <span className="font-mono">{formatCOP(parseNum(item.totalLinea))}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )
        })}
      </section>

      {/* ManoObraDisplay */}
      <section className="mb-6 rounded-lg border border-border-subtle bg-bg-raised p-4">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-text-muted mb-3">Mano de Obra</h2>
        <div className="grid gap-2 text-sm sm:grid-cols-3">
          <p>Desarrollo técnico — Tarifa: {formatCOP(tarifas.tarifaDev)}/jornada — {formatCOP(moDev)}</p>
          <p>Ensamblaje taller — Tarifa: {formatCOP(tarifas.tarifaAssembly)}/jornada — {formatCOP(moEns)}</p>
          <p>Instalación obra — Tarifa: {formatCOP(tarifas.tarifaInstall)}/jornada — {formatCOP(moInst)}</p>
        </div>
        <p className="mt-2 text-sm font-semibold text-text-heading">Subtotal MO: {formatCOP(moTotal)}</p>
      </section>

      {/* ResumenTotals */}
      <section className="mb-6 rounded-lg border border-border-subtle bg-bg-paper p-6">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-text-muted mb-4">Resumen de Cotización</h2>
        <div className="space-y-1 text-sm">
          <div className="flex justify-between"><span className="text-text-muted">Materiales</span><span className="font-mono">{formatCOP(materialesTotal)}</span></div>
          <div className="flex justify-between"><span className="text-text-muted">Mano de Obra</span><span className="font-mono">{formatCOP(moTotal)}</span></div>
          {ajuste !== 0 && <div className="flex justify-between"><span className="text-text-muted">Ajuste</span><span className="font-mono">{formatCOP(ajuste)}</span></div>}
          <hr className="border-border-subtle" />
          <div className="flex justify-between font-semibold"><span>Subtotal</span><span className="font-mono">{formatCOP(subtotal)}</span></div>
          {iva > 0 && <div className="flex justify-between"><span className="text-text-muted">IVA</span><span className="font-mono">{formatCOP(iva)}</span></div>}
          <div className="flex justify-between text-lg font-semibold"><span>Total</span><span className="font-mono text-brand">{formatCOP(total)}</span></div>
        </div>
      </section>

      {/* ContratoDisplay */}
      <section className="mb-6 rounded-lg border border-border-subtle bg-bg-raised p-6">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-text-muted mb-3">Contrato</h2>
        {contrato ? (
          <>
            <p className="text-sm text-text-heading">{contrato.codigoContrato} · {formatCOP(parseNum(contrato.valorTotal))} · {contrato.estado}</p>
            {hitosList.length > 0 && (
              <div className="mt-3 space-y-1">
                {hitosList.map((h) => (
                  <div key={h.id} className="flex justify-between text-sm border-b border-border-subtle/50 py-1 last:border-0">
                    <span>{h.orden}. {h.razon}</span>
                    <span className="font-mono">{h.tipo === 'percentage' ? `${h.montoOPorcentaje}%` : formatCOP(parseNum(h.montoOPorcentaje))}</span>
                  </div>
                ))}
              </div>
            )}
            {contrato && (
              <div className="mt-4">
                <Button variant="ghost" size="md" onClick={() => window.open(`/erp/cotizador/${proyecto.id}/contrato`, '_blank')}>
                  Ver PDF
                </Button>
              </div>
            )}
          </>
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-text-muted italic">Sin contrato generado</p>
            {puedeEditar && (
              <Button variant="primary" size="md" onClick={() => router.push(`/erp/cotizador/${proyecto.id}`)}>
                Generar Contrato
              </Button>
            )}
          </div>
        )}
      </section>

      {/* FooterAcciones */}
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="md" onClick={() => router.push('/erp/comercial')}>
          ← Volver al Kanban
        </Button>
        {puedeEditar && (
          <Button variant="primary" size="md" onClick={() => router.push(`/erp/cotizador/${proyecto.id}`)}>
            Abrir Editor
          </Button>
        )}
      </div>
    </div>
  )
}

const FUENTE_REFERENCIAL_LABEL: Record<string, string> = {
  electrodomestico: 'Electrodoméstico',
  obra_civil: 'Obra civil',
  servicio_tercero: 'Servicio tercero',
  otro: 'Otro',
}

/**
 * Contenedor de un "espacio" (nombreEspacio) — puede tener varias variantes
 * alternativas (una activa, REGISTRO_DE_ENTIDADES). Las variantes son tabs
 * DENTRO de esta tarjeta, no tarjetas hermanas — la variante es un branch del
 * espacio, no un espacio distinto (AUDITORÍA 2, hallazgo 1).
 */
function EspacioGroup({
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
  const { mostrarError: mostrarErrorPlantilla, mostrarInfo: mostrarInfoPlantilla } = useToast()
  const [mostrarGuardarPlantilla, setMostrarGuardarPlantilla] = useState(false)
  const [nombrePlantillaTemp, setNombrePlantillaTemp] = useState('')
  const [guardandoPlantilla, setGuardandoPlantilla] = useState(false)

  // Copia la variante activa (grupos, subgrupos e ítems) como plantilla reutilizable.
  const guardarComoPlantilla = async () => {
    const nombre = nombrePlantillaTemp.trim()
    if (!nombre || guardandoPlantilla) return
    setGuardandoPlantilla(true)
    try {
      await guardarEspacioComoPlantillaAction(varianteActiva.id, nombre)
      setMostrarGuardarPlantilla(false)
      mostrarInfoPlantilla(`Plantilla "${nombre}" guardada.`)
    } catch (err) {
      mostrarErrorPlantilla(err instanceof Error ? err.message : 'No se pudo guardar la plantilla. Intenta de nuevo.')
    } finally {
      setGuardandoPlantilla(false)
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
        className="w-full flex items-center justify-between px-4 py-3 text-left hover:bg-bg-alt transition-colors duration-fast cursor-pointer"
      >
        <div className="flex items-center gap-2">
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
            <span className="font-mono text-sm text-text-heading">{formatCOP(totalGrupo)}</span>
            <span className={`text-sm transition-transform duration-fast ${expandido ? 'rotate-180' : ''}`}>&#9660;</span>
          </div>
        </div>
      </div>

      <Modal
        open={mostrarGuardarPlantilla}
        onClose={() => { if (!guardandoPlantilla) setMostrarGuardarPlantilla(false) }}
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
            <Button type="button" variant="ghost" size="md" disabled={guardandoPlantilla} onClick={() => setMostrarGuardarPlantilla(false)}>
              Cancelar
            </Button>
            <Button type="submit" variant="primary" size="md" disabled={!nombrePlantillaTemp.trim() || guardandoPlantilla}>
              {guardandoPlantilla ? 'Guardando...' : 'Guardar plantilla'}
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
const EspacioGroupMemo = memo(EspacioGroup)

/**
 * Contenido de UNA variante (la seleccionada en las tabs del EspacioGroup).
 * Sin borde/collapse propio — ese lo maneja el contenedor.
 */
function VarianteContenido({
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
  const hijosDe = (padreId: string) => grupos.filter((g) => g.padreId === padreId).sort((a, b) => a.orden - b.orden)
  const itemsDelGrupo = (grupoId: string) => itemsContractuales.filter((it) => it.grupoItemId === grupoId)
  const itemsSinGrupo = itemsContractuales.filter((it) => !it.grupoItemId)

  const [mostrarFormArtefacto, setMostrarFormArtefacto] = useState(false)
  const [editarArtefactoId, setEditarArtefactoId] = useState<string | null>(null)
  const [zoomFotosArtefacto, setZoomFotosArtefacto] = useState<{ urls: string[]; index: number } | null>(null)
  // 2026-09-30 (diagnóstico UX): antes 'normal' y 'referencial' eran dos botones gemelos
  // ("+ Buscar" y "+ Ítem ref") en dos secciones distintas de la pantalla, sin más diferencia
  // visual que el texto -- causa confirmada de que ítems reales terminaran marcados como
  // referenciales por error (feedback directo de Javier: "casi nunca se usa [referencial] y
  // sí me ha hecho equivocarme"). Un solo modo de búsqueda + un checkbox explícito (ver más
  // abajo) reemplaza los dos botones por un único camino.
  const [modoBusquedaItem, setModoBusquedaItem] = useState<'off' | 'normal'>('off')
  const [busquedaEsReferencial, setBusquedaEsReferencial] = useState(false)
  // 2026-09-30 (diagnóstico UX, simulación del flujo "definir un espacio desde cero"): antes
  // este bloque (fusión de "Detalles del espacio" + "Artefactos del espacio" en un solo
  // "Contexto del espacio") arrancaba siempre colapsado, al fondo de la tarjeta, después de
  // Ítems/Presupuesto Adicional/Subtotal -- pero el contexto físico del espacio (fotos,
  // acabados, artefactos determinantes) es lo primero que se conoce en la práctica, antes de
  // poder elegir bien qué ítems de catálogo corresponden. `contextoForzado` es el override
  // manual del usuario (null = todavía no tocó el toggle esta sesión); mientras no lo toque,
  // el bloque se calcula solo: expandido si el espacio está vacío de contexto (nada que
  // ocultar), colapsado a una fila de preview en cuanto ya tiene algo guardado -- así no
  // penaliza el caso más común (reabrir una cotización ya poblada) con una sección vacía
  // forzando scroll de más.
  const [contextoForzado, setContextoForzado] = useState<boolean | null>(null)
  const [creandoItemLibre, setCreandoItemLibre] = useState(false)
  const [modalItemId, setModalItemId] = useState<string | null>(null)
  const [contenedorModal, setContenedorModal] = useState<{
    grupoId: string
    contenedor: ContenedorDescriptivo | null
    cargando: boolean
    error: string | null
  } | null>(null)
  const [itemLibreNombre, setItemLibreNombre] = useState('')
  const [itemLibreCantidad, setItemLibreCantidad] = useState('1')
  const [itemLibrePrecio, setItemLibrePrecio] = useState('0')
  const [itemLibreEsRef, setItemLibreEsRef] = useState(false)
  // Form completo de producto dentro del cotizador (mismo modal que Catálogo): crear
  // desde la búsqueda/ítems, o editar el producto de catálogo de un ítem existente.
  const [crearProducto, setCrearProducto] = useState<{ descripcion?: string } | null>(null)
  const [productoAEditar, setProductoAEditar] = useState<ProductoCatalogo | null>(null)
  const { mostrarInfo } = useToast()
  // t-157: undefined = form cerrado; null = crear grupo raíz; string = crear subgrupo bajo ese id.
  const [creandoGrupoPadreId, setCreandoGrupoPadreId] = useState<string | null | undefined>(undefined)
  const [nombreNuevoGrupo, setNombreNuevoGrupo] = useState('')
  // t-160 (2026-10-29): selección múltiple para acciones en lote sobre items
  const { selected: itemsSeleccionados, toggle: toggleItemSelection, clearAll: clearItemSelection } = useItemSelection()
  const [menuAñadirAbierto, setMenuAñadirAbierto] = useState(false)
  const [itemDropdownAbierto, setItemDropdownAbierto] = useState<string | null>(null)
  const [grupoAñadiendo, setGrupoAñadiendo] = useState<string | null>(null)
  const [itemAnidando, setItemAnidando] = useState<string | null>(null)

  const artefactosList = store.artefactos.porEspacio(espacio.id)
  const tieneContexto = Boolean(espacio.descripcion) || ( espacio.fotosEspacio ?? [] ).length > 0 ||
    ( espacio.fotosDisenio ?? [] ).length > 0 || ( espacio.fotosReferencia ?? [] ).length > 0 ||
    acabadosDelEspacio.length > 0 || artefactosList.length > 0
  const mostrarContexto = contextoForzado ?? !tieneContexto

  const modalItem = modalItemId ? items.find((i) => i.id === modalItemId) : undefined
  const modalProd = modalItem?.catalogoId ? productMap.get(modalItem.catalogoId) : undefined

  const moDev = parseNum(jornadas.dev) * tarifas.tarifaDev
  const moEns = parseNum(jornadas.ens) * tarifas.tarifaAssembly
  const moInst = parseNum(jornadas.inst) * tarifas.tarifaInstall
  const moSubtotal = moDev + moEns + moInst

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
      {/* Contexto del espacio — fusiona lo que antes eran "Detalles del espacio" y "Artefactos
          del espacio" en un solo bloque, movido AL PRINCIPIO de la tarjeta (antes de Ítems).
          Ver la nota junto a `contextoForzado` más arriba: en la práctica el contexto físico
          (fotos, acabados, artefactos determinantes) se conoce antes de poder elegir bien qué
          módulos de catálogo corresponden -- tenerlo al fondo, detrás de dos disclosures
          separados, obligaba a bajar y subir la pantalla en el orden contrario al de la tarea real. */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-text-muted">Contexto del espacio</p>
          {mostrarContexto && (
            <button
              type="button"
              onClick={() => setContextoForzado(false)}
              className="text-xs text-text-muted hover:text-text-heading transition-colors duration-fast"
            >
              Cerrar
            </button>
          )}
        </div>

        {!mostrarContexto && (
          <button
            type="button"
            onClick={() => setContextoForzado(true)}
            className="w-full flex items-center gap-3 py-1 text-left hover:bg-bg-alt/50 rounded transition-colors duration-fast"
          >
            {(( espacio.fotosEspacio ?? [] )[0] ?? ( espacio.fotosDisenio ?? [] )[0]) ? (
              // eslint-disable-next-line @next/next/no-img-element -- URLs mock/blob:, no assets estáticos optimizables
              <img src={( espacio.fotosEspacio ?? [] )[0] ?? ( espacio.fotosDisenio ?? [] )[0]} alt="" className="w-10 h-10 rounded object-cover border border-border-subtle flex-shrink-0" />
            ) : (
              <div className="w-10 h-10 rounded border border-dashed border-border-subtle flex-shrink-0" />
            )}
            <div className="min-w-0 flex-1">
              <p className="text-xs text-text-muted truncate">{espacio.descripcion || '(sin descripción)'}</p>
              {nombresAcabadosDelEspacio.length > 0 && (
                <p className="text-[11px] text-text-muted truncate">{nombresAcabadosDelEspacio.join(', ')}</p>
              )}
            </div>
            {artefactosList.length > 0 && (
              <span className="text-[11px] text-text-muted shrink-0 font-mono">
                {artefactosList.length} artefacto{artefactosList.length === 1 ? '' : 's'}
                {artefactosList.some((a) => a.requiereVerificacion) ? ' · pendiente' : ''}
              </span>
            )}
            <span
              className="p-1 rounded text-text-muted hover:text-gold-600 flex-shrink-0"
              aria-label="Editar contexto del espacio"
              title="Editar contexto del espacio"
            >
              <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
                <path d="M11.5 2.5l2 2L5 13l-2.5.5.5-2.5 8.5-8.5z" strokeLinejoin="round" strokeLinecap="round" />
              </svg>
            </span>
          </button>
        )}

        {mostrarContexto && (
          <div className="space-y-4">
            <FormDetallesEspacio
              espacio={espacio}
              onGuardado={() => setContextoForzado(false)}
            />

            <div className="border-t border-border-subtle pt-3">
              <div className="flex items-center justify-between mb-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-text-muted">Artefactos del espacio</p>
                <button
                  type="button"
                  onClick={() => { setMostrarFormArtefacto(!mostrarFormArtefacto); setEditarArtefactoId(null) }}
                  className="text-xs text-gold-600 hover:text-gold-700 transition-colors duration-fast"
                >
                  {mostrarFormArtefacto ? 'Cancelar' : '+ Artefacto'}
                </button>
              </div>

              {mostrarFormArtefacto && (
                <FormArtefacto
                  espacioId={espacio.id}
                  onGuardado={() => setMostrarFormArtefacto(false)}
                  onCancelar={() => setMostrarFormArtefacto(false)}
                />
              )}

              {artefactosList.length === 0 && !mostrarFormArtefacto && (
                <p className="text-xs text-text-muted italic py-1">Sin artefactos registrados.</p>
              )}

              {artefactosList.map((artefacto) => {
                const editando = editarArtefactoId === artefacto.id
                const numFotos = artefacto.fotoUrls?.length ?? 0
                const numArchivos = artefacto.archivosUrls?.length ?? 0
                const artefactoConExtras = Boolean(artefacto.descripcion) || numFotos > 0 || numArchivos > 0
                return (
                  <div key={artefacto.id} className="border-b border-border-subtle/50 pb-2 last:pb-0 last:border-0">
                    {editando ? (
                      <FormArtefactoEdicion
                        artefacto={artefacto}
                        onGuardado={() => setEditarArtefactoId(null)}
                      />
                    ) : (
                      <>
                      <div
                        className="flex items-start justify-between text-sm cursor-pointer hover:bg-bg-alt/50 rounded px-2 py-1 -mx-2 transition-colors duration-fast"
                        onClick={() => setEditarArtefactoId(artefacto.id)}
                        title="Clic para editar"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <Badge tone={
                            artefacto.categoria === 'determinante' ? 'info' :
                            artefacto.categoria === 'bloqueante' ? 'danger' :
                            artefacto.categoria === 'electrodomestico' ? 'warning' :
                            'neutral'
                          }>
                            {artefacto.categoria === 'determinante' ? 'Determinante' :
                             artefacto.categoria === 'bloqueante' ? 'Bloqueante' :
                             artefacto.categoria === 'electrodomestico' ? 'Electrodom.' :
                             artefacto.categoria === 'obra_civil' ? 'Obra civil' :
                             'Serv. tercero'}
                          </Badge>
                          <span className="text-text-heading truncate">
                            {artefacto.tipoSpecifique || '(sin descripción)'}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 flex-shrink-0 ml-2">
                          {artefacto.ubicacion && (
                            <span className="text-xs text-text-muted">{artefacto.ubicacion}</span>
                          )}
                          {artefacto.dimensionesMm && (
                            <span className="text-xs text-text-muted font-mono">{artefacto.dimensionesMm}</span>
                          )}
                          {numFotos > 0 && (
                            <span className="text-[10px] font-mono text-text-muted" title="Fotos">{numFotos} foto(s)</span>
                          )}
                          {numArchivos > 0 && (
                            <span className="text-[10px] font-mono text-text-muted" title="Archivos">{numArchivos} archivo(s)</span>
                          )}
                          {artefacto.requiereVerificacion ? (
                            <Badge tone="warning">Pendiente</Badge>
                          ) : (
                            <Badge tone="info">Validado</Badge>
                          )}
                        </div>
                      </div>
                      {artefactoConExtras && (
                        <div className="-mx-2 mt-0.5 space-y-1 rounded bg-bg-alt/30 px-2 py-1">
                          {artefacto.descripcion && (
                            <p className="text-xs text-text-muted line-clamp-2">{artefacto.descripcion}</p>
                          )}
                          {numFotos > 0 && (
                            <div className="flex items-center gap-1">
                              {artefacto.fotoUrls.slice(0, 8).map((url, fotoIdx) => (
                                <button
                                  key={url}
                                  type="button"
                                  onClick={() => setZoomFotosArtefacto({ urls: artefacto.fotoUrls, index: fotoIdx })}
                                  aria-label={`Ver foto ${fotoIdx + 1} del artefacto ampliada`}
                                  title="Clic para ampliar"
                                  className="h-10 w-10 overflow-hidden rounded-sm border border-border-subtle bg-bg-paper cursor-zoom-in transition-opacity hover:opacity-80"
                                >
                                  {/* eslint-disable-next-line @next/next/no-img-element -- miniaturas de artefacto en el listado del cotizador */}
                                  <img src={url} alt="" className="h-full w-full object-cover" />
                                </button>
                              ))}
                              {numFotos > 8 && (
                                <span className="text-[10px] font-mono text-text-muted">+{numFotos - 8}</span>
                              )}
                            </div>
                          )}
                          {numArchivos > 0 && (
                            <div className="flex flex-wrap items-center gap-1">
                              {artefacto.archivosUrls.slice(0, 3).map((url) => (
                                <a
                                  key={url}
                                  href={url}
                                  target="_blank"
                                  rel="noreferrer"
                                  onClick={(e) => e.stopPropagation()}
                                  title={url}
                                  className="rounded-sm bg-gold-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wide text-gold-700 transition-colors duration-fast hover:bg-gold-500/25"
                                >
                                  {extensionArchivoUrl(url)}
                                </a>
                              ))}
                              {numArchivos > 3 && (
                                <span className="text-[10px] font-mono text-text-muted">+{numArchivos - 3}</span>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                      </>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </div>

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
          <>
            {isMobile ? (
            // Bottom Sheet de búsqueda de catálogo (móvil): foco de teclado, overlay flotante inferior.
            <div className="fixed inset-0 z-[70] flex flex-col bg-black/40 backdrop-blur-sm">
              {/* Overlay para cerrar al hacer clic fuera */}
              <button
                type="button"
                onClick={() => setModoBusquedaItem('off')}
                className="absolute inset-0 z-10"
                aria-label="Cerrar búsqueda de catálogo"
              />
              {/* Panel del bottom sheet */}
              <div className="absolute bottom-0 left-0 right-0 z-20 h-full sm:h-auto sm:max-h-[60vh] sm:bottom-auto sm:top-1/2 sm:-translate-y-1/2 bg-bg-raised rounded-t-2xl sm:rounded-2xl border-t border-t-border-subtle sm:border shadow-2xl flex flex-col overflow-hidden">
                <div className="p-4 border-b border-border-subtle bg-bg-paper flex items-center justify-between">
                  <span className="font-semibold text-text-heading">Buscar en catálogo</span>
                  <button
                    type="button"
                    onClick={() => setModoBusquedaItem('off')}
                    className="p-1.5 text-text-muted hover:text-gold-600 rounded hover:bg-bg-alt"
                    aria-label="Cerrar búsqueda"
                  >
                    <svg width="20" height="20" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
                      <path d="M6 6L10 10M10 6L6 10" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </button>
                </div>
                <div className="flex-1 overflow-y-auto p-4 space-y-4">
                  <div id={`panel-busqueda-item-${espacio.id}`} className={`space-y-2 ${busquedaEsReferencial ? 'border-dashed border-gold-400 bg-gold-50/30 p-2 rounded' : grupoAñadiendo ? 'border-dashed border-blue-400 bg-blue-50/30 p-2 rounded' : ''}`}>
                    {busquedaEsReferencial && (
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-gold-700">
                        Agregando a Presupuesto Adicional — no cuenta en el contrato
                      </p>
                    )}
                    {grupoAñadiendo && (
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-blue-700">
                        Agregando dentro del grupo — se anidarán automáticamente
                      </p>
                    )}
                    <SmartSearch
                      items={catalogo.map(p => ({ id: p.id, sku: p.sku, descripcion: p.descripcion, tipo: p.tipo, precioPublico: p.precioPublico, precioDirecto: p.precioDirecto, categoriaComercial: p.categoriaComercial }))}
                      onSelect={(producto) => {
                        // 2026-10-01: id generado ANTES de disparar la mutación -- se engancha al mismo
                        // id que usa la actualización optimista de caché (síncrona, antes de cualquier
                        // round-trip de red), así el resaltado de la fila nueva no espera al servidor
                        // (bug real reportado por Javier: "el feedback de agregación tarda mucho en salir").
                        const id = crypto.randomUUID()
                        void store.items.crear({
                          id,
                          varianteId: espacio.id,
                          catalogoId: producto.id,
                          nombrePersonalizado: null,
                          cantidad: '1',
                          precioUnitario: producto.precioPublico ?? '0',
                          esReferencial: busquedaEsReferencial,
                          grupoItemId: grupoAñadiendo ?? undefined,
                        })
                        // Móvil: la hoja queda abierta para agregar varios ítems seguidos (se cierra con "Listo").
                        setGrupoAñadiendo(null)
                        if (!isMobile) setModoBusquedaItem('off')
                      }}
                      onCreateNew={(descripcion) => {
                        setCrearProducto({ descripcion })
                        setModoBusquedaItem('off')
                      }}
                      createActionLabel={(q) => `+ Crear producto "${q}"`}
                      placeholder="Buscar en catálogo..."
                      label="Producto"
                      allowCreate
                      contexto="cotizador-items"
                    />
                    {/* 2026-09-30 (diagnóstico UX): checkbox explícito para el caso de entrar por
                        "+ Ítem de catálogo" y decidir ahí mismo que es referencial -- complementa, no
                        reemplaza, el camino directo de "+ Presupuesto adicional" (ver sección de abajo). */}
                    <label className="flex items-center gap-2 text-xs text-gold-700 cursor-pointer w-fit rounded border border-dashed border-gold-300 bg-gold-50/40 px-2 py-1.5">
                      <input
                        type="checkbox"
                        checked={busquedaEsReferencial}
                        onChange={(e) => setBusquedaEsReferencial(e.target.checked)}
                        className="rounded text-gold-500 focus:ring-gold-400"
                      />
                      <span>Es referencial (presupuesto adicional, no cuenta en el contrato)</span>
                    </label>
                  </div>
                </div>
                <div className="p-4 border-t border-border-subtle bg-bg-paper">
                  <button
                    type="button"
                    onClick={() => setModoBusquedaItem('off')}
                    className="w-full py-3 rounded bg-gold-600 text-white font-medium hover:bg-gold-700 transition-colors"
                  >
                    Listo
                  </button>
                </div>
              </div>
            </div>
          ) : (
            // Escritorio: panel inline sin overlay (HEAD~3).
            <div className="mb-3 space-y-2 rounded border border-border-subtle p-2 bg-bg-raised">
              <div className="flex items-center justify-between mb-2">
                <span className="font-semibold text-text-heading">Buscar en catálogo</span>
                <button
                  type="button"
                  onClick={() => setModoBusquedaItem('off')}
                  className="text-xs text-text-muted underline underline-offset-4 hover:text-gold-600"
                  aria-label="Cerrar búsqueda de catálogo"
                >
                  Cerrar
                </button>
              </div>
              <div id={`panel-busqueda-item-${espacio.id}`} className={`space-y-2 ${busquedaEsReferencial ? 'border-dashed border-gold-400 bg-gold-50/30 p-2 rounded' : grupoAñadiendo ? 'border-dashed border-blue-400 bg-blue-50/30 p-2 rounded' : ''}`}>
                {busquedaEsReferencial && (
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-gold-700">
                    Agregando a Presupuesto Adicional — no cuenta en el contrato
                  </p>
                )}
                {grupoAñadiendo && (
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-blue-700">
                    Agregando dentro del grupo — se anidarán automáticamente
                  </p>
                )}
                <SmartSearch
                  items={catalogo.map(p => ({ id: p.id, sku: p.sku, descripcion: p.descripcion, tipo: p.tipo, precioPublico: p.precioPublico, precioDirecto: p.precioDirecto, categoriaComercial: p.categoriaComercial }))}
                  onSelect={(producto) => {
                    const id = crypto.randomUUID()
                    void store.items.crear({
                      id,
                      varianteId: espacio.id,
                      catalogoId: producto.id,
                      nombrePersonalizado: null,
                      cantidad: '1',
                      precioUnitario: producto.precioPublico ?? '0',
                      esReferencial: busquedaEsReferencial,
                      grupoItemId: grupoAñadiendo ?? undefined,
                    })
                    setModoBusquedaItem('off')
                    setGrupoAñadiendo(null)
                  }}
                  onCreateNew={(descripcion) => {
                    setCrearProducto({ descripcion })
                    setModoBusquedaItem('off')
                  }}
                  createActionLabel={(q) => `+ Crear producto "${q}"`}
                  placeholder="Buscar en catálogo..."
                  label="Producto"
                  allowCreate
                  contexto="cotizador-items"
                />
                <label className="flex items-center gap-2 text-xs text-gold-700 cursor-pointer w-fit rounded border border-dashed border-gold-300 bg-gold-50/40 px-2 py-1.5">
                  <input
                    type="checkbox"
                    checked={busquedaEsReferencial}
                    onChange={(e) => setBusquedaEsReferencial(e.target.checked)}
                    className="rounded text-gold-500 focus:ring-gold-400"
                  />
                  <span>Es referencial (presupuesto adicional, no cuenta en el contrato)</span>
                </label>
              </div>
            </div>
          )}
          </>
          )}
        
        {(() => {
          const renderItemRow = (item: ItemVariante) => {
          const prod = item.catalogoId ? productMap.get(item.catalogoId) : undefined
          const cantidadNum = parseNum(item.cantidad)
          const precioNum = parseNum(item.precioUnitario)
          const total = cantidadNum * precioNum
          return (
            <div
              key={item.id}
              id={`item-row-${item.id}`}
              className={`
                flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-0 text-sm relative ${itemDropdownAbierto === item.id ? 'z-50' : ''}
                ${isMobile
                  ? 'border-l-3 border-gold-300 bg-surface-50 px-3 py-2 mb-2'
                  : 'sm:border-b sm:border-border-subtle/50 sm:border-l-0 sm:bg-transparent sm:pb-4 sm:pt-2 sm:pb-2 sm:pt-0 sm:last:pb-0 sm:last:border-0 sm:rounded sm:transition-colors sm:duration-500'}
              `}
              // Móvil: tocar el cuerpo de la fila abre la edición del ítem. Los controles
              // (± , cantidad, precio, ⋮, checkbox) son elementos propios y no disparan esto.
              // Se eliminó el "deslizar para editar": su panel de acciones absoluto cubría
              // la fila entera y bloqueaba el − / + / cantidad en el celular.
              onClick={isMobile
                ? (e) => {
                    if ((e.target as HTMLElement).closest('button, input, select, textarea, a, [role="option"]')) return
                    setModalItemId(item.id)
                  }
                : undefined}
              aria-label={`Ítem ${item.nombrePersonalizado ?? prod?.descripcion ?? 'sin nombre'}`}
            >
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-3 sm:gap-2">
                  {/* t-160: checkbox para selección múltiple */}
                  <input
                    type="checkbox"
                    checked={itemsSeleccionados.has(item.id)}
                    onChange={(e) => toggleItemSelection(item.id)}
                    aria-label={`Seleccionar ${item.nombrePersonalizado ?? 'ítem'}`}
                    className="shrink-0 w-4 h-4 rounded text-gold-500 cursor-pointer"
                  />
                  <ItemMiniatura producto={prod} fotoUrl={item.fotoUrl} onClick={() => setModalItemId(item.id)} />
                  <div className="flex flex-col min-w-0">
                    <span className="text-text-heading text-base sm:text-sm font-medium sm:font-normal truncate">
                      {item.nombrePersonalizado ?? prod?.descripcion ?? 'Ítem sin catálogo'}
                    </span>
                    {item.comentario && (
                      <input
                        type="text"
                        value={item.comentario}
                        onChange={(e) => actualizarComentario(item.id, e.target.value)}
                        placeholder="Comentario del ítem…"
                        className="w-full border-b border-border-subtle bg-transparent px-0 py-0.5 text-[10px] text-text-muted focus:border-brand focus:ring-0 placeholder-text-text-muted/40"
                        aria-label={`Comentario ${item.nombrePersonalizado ?? item.id}`}
                      />
                    )}
                  </div>
                </div>
              </div>
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-end gap-2 w-full sm:w-auto mt-3 sm:mt-0 bg-surface-100 sm:bg-transparent p-3 sm:p-0 rounded border border-border-subtle/50 sm:border-0">
                <div className="grid grid-cols-12 sm:flex items-center gap-2 w-full sm:w-auto">
                  <div className="col-span-3 sm:w-28">
                    {isMobile ? (
                      <div className="flex items-center justify-between gap-1 w-full border rounded border-border-subtle bg-bg-paper">
                        <button
                          type="button"
                          onClick={() => {
                            const n = Math.max(0, parseNum(item.cantidad) - 1)
                            void actualizarItem(item.id, 'cantidad', String(n))
                          }}
                          disabled={parseNum(item.cantidad) <= 0}
                          aria-label={`Disminuir cantidad de ${prod?.descripcion ?? item.id}`}
                          className="min-h-11 min-w-11 flex items-center justify-center text-lg text-text-muted hover:text-gold-600 hover:bg-bg-alt rounded-l disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          −
                        </button>
                        {/* Móvil: la cantidad es editable (teclado decimal, ej. 2,5 m²). Antes era un span fijo. */}
                        <NumberInput
                          value={item.cantidad}
                          onChange={(v) => actualizarItem(item.id, 'cantidad', v)}
                          step={1}
                          min={0}
                          label=""
                          inputMode="decimal"
                          className="w-14 text-center font-mono text-sm"
                          aria-label={`Cantidad ${prod?.descripcion ?? item.id}`}
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const n = parseNum(item.cantidad) + 1
                            void actualizarItem(item.id, 'cantidad', String(n))
                          }}
                          aria-label={`Aumentar cantidad de ${prod?.descripcion ?? item.id}`}
                          className="min-h-11 min-w-11 flex items-center justify-center text-lg text-text-muted hover:text-gold-600 hover:bg-bg-alt rounded-r"
                        >
                          +
                        </button>
                      </div>
                    ) : (
                      <NumberInput
                        value={item.cantidad}
                        onChange={(v) => actualizarItem(item.id, 'cantidad', v)}
                        step={0.1}
                        min={0}
                        label=""
                        className="w-full text-right font-mono text-sm"
                        aria-label={`Cantidad ${prod?.descripcion ?? item.id}`}
                      />
                    )}
                  </div>
                  <div className="col-span-1 text-center text-text-muted text-xs">×</div>
                  <div className="col-span-4 sm:w-28">
                    <MoneyInput
                      value={item.precioUnitario}
                      onChange={(v) => actualizarItem(item.id, 'precioUnitario', v)}
                      label=""
                      className="w-full text-right font-mono text-sm"
                      aria-label={`Precio ${prod?.descripcion ?? item.id}`}
                    />
                  </div>
                  <div className="col-span-4 text-right">
                    <span className="font-mono text-sm font-semibold text-text-heading">
                      {formatCOP(total)}
                    </span>
                  </div>
                </div>
                {/* Fase V: ⋮ abre Action Sheet flotante inferior en móvil en lugar de dropdown estático */}
                <div className="flex items-center justify-end gap-1 flex-shrink-0">
                  <div className="relative">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        setItemDropdownAbierto(itemDropdownAbierto === item.id ? null : item.id)
                      }}
                      aria-label="Más opciones"
                      title="Editar, mover, anidar, eliminar"
                      className="p-3 text-text-muted hover:text-gold-600 rounded hover:bg-bg-alt transition-colors duration-fast"
                    >
                      <svg width="20" height="20" viewBox="0 0 16 16" fill="currentColor">
                        <circle cx="8" cy="3" r="1.5" />
                        <circle cx="8" cy="8" r="1.5" />
                        <circle cx="8" cy="13" r="1.5" />
                      </svg>
                    </button>
                    {itemDropdownAbierto === item.id && (
                      <>
                        {isMobile ? (
                          <MobileActionSheet open onClose={() => setItemDropdownAbierto(null)} title="Opciones del ítem">
                            <div className="space-y-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setModalItemId(item.id)
                                    setItemDropdownAbierto(null)
                                  }}
                                  className="w-full text-left px-4 py-3 text-sm text-text-heading hover:bg-bg-alt border-b border-border-subtle/50 last:border-0"
                                  title="Editar ítem"
                                >
                                  Editar ítem
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const nombre = item.nombrePersonalizado ?? prod?.descripcion ?? 'Ítem'
                                    actualizarItem(item.id, 'esReferencial', !item.esReferencial)
                                    mostrarInfo(`"${nombre}" movido a ${item.esReferencial ? 'Ítems' : 'Presupuesto Adicional'}.`, {
                                      etiqueta: 'Deshacer',
                                      onClick: () => actualizarItem(item.id, 'esReferencial', !item.esReferencial),
                                    })
                                    setItemDropdownAbierto(null)
                                  }}
                                  className="w-full text-left px-4 py-3 text-sm text-text-heading hover:bg-bg-alt border-b border-border-subtle/50 last:border-0"
                                  title="Mover a ítems o presupuesto"
                                >
                                  ↔ Mover a {item.esReferencial ? 'Ítems' : 'Presupuesto'}
                                </button>
                                <div className="border-t border-border-subtle my-2" />
                                <button
                                  type="button"
                                  onClick={() => {
                                    setItemAnidando(item.id)
                                    setItemDropdownAbierto(null)
                                  }}
                                  className="w-full text-left px-4 py-3 text-sm text-text-heading hover:bg-bg-alt border-b border-border-subtle/50 last:border-0"
                                  title="Anidar este item en un grupo"
                                >
                                  Anidar en grupo
                                </button>
                                <div className="border-t border-border-subtle my-2" />
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await store.items.eliminar(item.id)
                                    setItemDropdownAbierto(null)
                                  }}
                                  className="w-full text-left px-4 py-3 text-sm text-text-heading hover:bg-bg-alt border-b border-border-subtle/50 last:border-0 text-red-600 font-medium"
                                  title="Eliminar ítem"
                                >
                                  <Trash2 className="w-4 h-4" /> Eliminar ítem
                                </button>
                              </div>
                          </MobileActionSheet>
                        ) : (
                          <div className="absolute right-0 top-full mt-1 w-44 bg-bg-raised border border-border-subtle rounded shadow-md z-50 py-1" onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              onClick={() => {
                                setModalItemId(item.id)
                                setItemDropdownAbierto(null)
                              }}
                              className="w-full text-left px-4 py-2 text-xs text-text-heading hover:bg-bg-alt transition-colors duration-fast"
                            >
                              Editar
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                const nombre = item.nombrePersonalizado ?? prod?.descripcion ?? 'Ítem'
                                actualizarItem(item.id, 'esReferencial', !item.esReferencial)
                                mostrarInfo(`"${nombre}" movido a ${item.esReferencial ? 'Ítems' : 'Presupuesto Adicional'}.`, {
                                  etiqueta: 'Deshacer',
                                  onClick: () => actualizarItem(item.id, 'esReferencial', !item.esReferencial),
                                })
                                setItemDropdownAbierto(null)
                              }}
                              className="w-full text-left px-4 py-2 text-xs text-text-heading hover:bg-bg-alt transition-colors duration-fast"
                            >
                              ↔ Mover a {item.esReferencial ? 'Ítems' : 'Presupuesto'}
                            </button>
                            <div className="border-t border-border-subtle my-1" />
                            <button
                              type="button"
                              onClick={() => {
                                setItemAnidando(item.id)
                                setItemDropdownAbierto(null)
                              }}
                              className="w-full text-left px-4 py-2 text-xs text-text-heading hover:bg-bg-alt transition-colors duration-fast"
                              title="Anidar este item en un grupo"
                            >
                              Anidar en grupo
                            </button>
                            <div className="border-t border-border-subtle my-1" />
                            <button
                              type="button"
                              onClick={async () => {
                                await store.items.eliminar(item.id)
                                setItemDropdownAbierto(null)
                              }}
                              className="w-full text-left px-4 py-2 text-xs text-text-heading hover:bg-bg-alt transition-colors duration-fast text-red-600 font-medium"
                              title="Eliminar ítem"
                            >
                              <Trash2 className="w-3 h-3" /> Eliminar ítem
                            </button>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )
          }

          // t-157: nodo de grupo/subgrupo — se llama a sí mismo para los subgrupos (recursión
          // libre, sin límite de profundidad, igual que `modulos.padreId` pero en tabla separada).
          const renderGrupoNodo = (grupo: GrupoItem, nivel: number): ReactElement => {
            const hijos = hijosDe(grupo.id)
            const itemsPropios = itemsDelGrupo(grupo.id)
            return (
              <div key={grupo.id} className="mb-2 ml-3">
                {/* t-160: Toolbar de grupo — diseñada para agregar items dentro de este grupo */}
                <div className="flex items-center justify-between gap-2 border-l-3 border-gold-400 bg-bg-raised/30 px-3 py-2">
                  <span className="text-xs font-semibold text-text-heading truncate">{grupo.nombre}</span>
                  <div className="flex items-center gap-2 flex-shrink-0">
                    <DropdownMenu
                      items={[
                        {
                          id: 'editar-grupo',
                          label: 'Editar nombre',
                          onClick: () => setNombreNuevoGrupo(grupo.nombre),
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
                            if (!ok) window.alert('No se puede eliminar: este grupo tiene subgrupos dentro. Elimínalos primero.')
                            setContenedorModal(null)
                          },
                          title: 'Eliminar grupo (los ítems pasan a Sin grupo)',
                        },
                      ]}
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
                <GrupoDescripcionEditor grupoId={grupo.id} />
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
                        await store.gruposItem.crear(espacio.id, nombreNuevoGrupo.trim(), grupo.id)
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
                  {hijos.map((h) => renderGrupoNodo(h, nivel + 1))}
                </div>
              </div>
            )
          }

          const hayGrupos = grupos.length > 0

          return (
            <>
              {gruposRaiz.map((g) => renderGrupoNodo(g, 0))}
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

      {/* Presupuesto Adicional (Referenciales) — D-09b: reubicado justo debajo de Ítems (2026-08-10, decisión
          Javier) porque leerlo tras el Subtotal se sentía desconectado de la lista. La distancia ya no es la
          señal de "no cuenta"; el borde punteado ámbar + el subtítulo explícito de abajo cumplen ese rol ahora. */}
      <div className="border-t-2 border-dashed border-gold-300 pt-3">
        <div className="flex items-center justify-between gap-3 mb-2">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-gold-700">Presupuesto Adicional (Referenciales)</p>
            <p className="text-[11px] text-text-muted">
              No suma al Subtotal Espacio ni al contrato — estimado informativo.
            </p>
          </div>
          {/* 2026-10-01 (diagnóstico UX, ronda 2): quitar el botón por completo (ronda 1) resolvía
              la confusión pero no era el diseño correcto -- la idea es jerarquizar con
              affordances, no borrar caminos (feedback directo de Javier). Este botón vive DENTRO
              de su sección (proximidad real, Gestalt) y usa el lenguaje visual ámbar/punteado de
              esta sección, no el gris neutro de los botones de Ítems -- nunca puede leerse como
              gemelo de "+ Ítem de catálogo" aunque abra el mismo panel de búsqueda (con el modo
              referencial ya marcado y el panel visiblemente re-coloreado, ver más arriba). */}
          <button
            type="button"
            onClick={() => { setModoBusquedaItem('normal'); setBusquedaEsReferencial(true) }}
            className="shrink-0 text-xs font-medium text-gold-700 border border-dashed border-gold-400 rounded px-2 py-1.5 hover:bg-gold-50"
          >
            + Presupuesto adicional
          </button>
        </div>

        {itemsReferenciales.length === 0 ? (
          <p className="text-xs text-text-muted italic py-1">Sin ítems referenciales.</p>
        ) : (
          <>
            {itemsReferenciales.map((item) => {
              const prod = item.catalogoId ? productMap.get(item.catalogoId) : undefined
              const total = parseNum(item.cantidad) * parseNum(item.precioUnitario)
              return (
                <div
                  key={item.id}
                  id={`item-row-${item.id}`}
                  className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-0 text-sm border-b border-border-subtle/50 pb-4 pt-2 sm:pb-2 sm:pt-1 last:pb-0 last:border-0 rounded transition-colors duration-500`}
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-3 sm:gap-2">
                      {/* Checkbox para selección múltiple */}
                      <input
                        type="checkbox"
                        checked={itemsSeleccionados.has(item.id)}
                        onChange={(e) => toggleItemSelection(item.id)}
                        aria-label={`Seleccionar ${item.nombrePersonalizado ?? 'ítem'}`}
                        className="shrink-0 w-4 h-4 rounded text-gold-500 cursor-pointer"
                      />
                      <ItemMiniatura producto={prod} fotoUrl={item.fotoUrl} onClick={() => setModalItemId(item.id)} />
                      <span className="w-2 h-2 sm:w-1.5 sm:h-1.5 rounded-full bg-gold-500 flex-shrink-0" title="Referencial" />
                      <div className="flex flex-col min-w-0">
                        <span className="text-text-heading text-base sm:text-sm font-medium sm:font-normal truncate">
                          {item.nombrePersonalizado ?? prod?.descripcion ?? 'Ítem sin catálogo'}
                        </span>
                        <div className="flex items-center gap-2 mt-1 sm:mt-0">
                          <select
                            value={item.fuenteReferencial ?? ''}
                            onChange={(e) => actualizarItem(item.id, 'fuenteReferencial', e.target.value)}
                            className="rounded border border-border-subtle bg-bg-paper px-1.5 py-0.5 text-xs text-text-heading focus:border-gold-400 focus:outline-none h-8 sm:h-6"
                            aria-label="Fuente del ítem referencial"
                          >
                            <option value="">Fuente…</option>
                            {Object.entries(FUENTE_REFERENCIAL_LABEL).map(([valor, label]) => (
                              <option key={valor} value={valor}>{label}</option>
                            ))}
                          </select>
                          <GrupoReferencialInput
                            value={item.grupoReferencial ?? ''}
                            onChange={(v) => actualizarItem(item.id, 'grupoReferencial', v)}
                          />
                          {item.comentario && (
                            <input
                              type="text"
                              value={item.comentario}
                              onChange={(e) => actualizarComentario(item.id, e.target.value)}
                              placeholder="Comentario del ítem…"
                              className="w-full border-b border-border-subtle bg-transparent px-0 py-0.5 text-[10px] text-text-muted focus:border-brand focus:ring-0 placeholder-text-text-muted/40 mt-1 sm:mt-0"
                              aria-label={`Comentario ${item.nombrePersonalizado ?? item.id}`}
                            />
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-end gap-2 w-full sm:w-auto mt-3 sm:mt-0 bg-surface-100 sm:bg-transparent p-3 sm:p-0 rounded border border-border-subtle/50 sm:border-0">
                    <div className="grid grid-cols-12 sm:flex items-center gap-2 w-full sm:w-auto">
                      <div className="col-span-3 sm:w-20">
                        <NumberInput
                          value={item.cantidad}
                          onChange={(v) => actualizarItem(item.id, 'cantidad', v)}
                          step={0.1}
                          min={0}
                          label=""
                          className="w-full text-right font-mono text-sm"
                          aria-label={`Cantidad ${prod?.descripcion ?? item.id}`}
                        />
                      </div>
                      <div className="col-span-1 text-center text-text-muted text-xs">×</div>
                      <div className="col-span-4 sm:w-28">
                        <MoneyInput
                          value={item.precioUnitario}
                          onChange={(v) => actualizarItem(item.id, 'precioUnitario', v)}
                          label=""
                          className="w-full text-right font-mono text-sm"
                          aria-label={`Precio ${prod?.descripcion ?? item.id}`}
                        />
                      </div>
                      <div className="col-span-4 text-right">
                        <span className="font-mono text-sm font-semibold text-text-heading">
                          {formatCOP(total)}
                        </span>
                      </div>
                    </div>
                    {/* Acciones simplificadas */}
                    <div className="flex items-center justify-end gap-1 mt-2 pt-2 border-t border-border-subtle/50 sm:mt-0 sm:pt-0 sm:border-0 flex-shrink-0">
                      {/* Delete button */}
                      <button
                        type="button"
                        onClick={async () => await store.items.eliminar(item.id)}
                        aria-label={`Eliminar ${item.nombrePersonalizado ?? 'ítem'}`}
                        title="Eliminar"
                        className="p-2 sm:p-1 text-text-muted hover:text-red-500 rounded transition-colors duration-fast"
                      >
                        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
                          <path d="M2.5 4h11M6.2 4V2.6h3.6V4M3.8 4l.65 9.3h7.1L12.2 4" strokeLinecap="round" strokeLinejoin="round" />
                          <path d="M6.6 7v4M9.4 7v4" strokeLinecap="round" />
                        </svg>
                      </button>

                      {/* Options dropdown */}
                      <div className="relative">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            setItemDropdownAbierto(itemDropdownAbierto === item.id ? null : item.id)
                          }}
                          aria-label="Más opciones"
                          title="Editar, mover"
                          className="p-2 sm:p-1 text-text-muted hover:text-gold-600 rounded transition-colors duration-fast"
                        >
                          <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor">
                            <circle cx="8" cy="3" r="1.5" />
                            <circle cx="8" cy="8" r="1.5" />
                            <circle cx="8" cy="13" r="1.5" />
                          </svg>
                        </button>
                        {itemDropdownAbierto === item.id && (
                      <div className="absolute top-full mt-1 w-full md:w-44 md:left-auto md:right-0 border border-border-subtle bg-bg-raised rounded shadow-md z-20 py-1" onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              onClick={() => {
                                setModalItemId(item.id)
                                setItemDropdownAbierto(null)
                              }}
                              className="w-full text-left px-4 py-2 text-xs text-text-heading hover:bg-bg-alt transition-colors duration-fast"
                            >
                              Editar
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                const nombre = item.nombrePersonalizado ?? prod?.descripcion ?? 'Ítem'
                                actualizarItem(item.id, 'esReferencial', false)
                                mostrarInfo(`"${nombre}" movido a Ítems — ahora cuenta en el contrato.`, {
                                  etiqueta: 'Deshacer',
                                  onClick: () => actualizarItem(item.id, 'esReferencial', true),
                                })
                                setItemDropdownAbierto(null)
                              }}
                              className="w-full text-left px-4 py-2 text-xs text-text-heading hover:bg-bg-alt transition-colors duration-fast"
                            >
                              ↔ Mover a Ítems
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )
            })}
            <div className="flex justify-between text-sm font-semibold mt-2 border-t border-border-subtle pt-2">
              <span className="text-text-heading">Total Referencial</span>
              <span className="font-mono text-gold-600">{formatCOP(totalReferencial)}</span>
            </div>
            <p className="text-[11px] text-text-muted italic mt-1">No incluido en el contrato — inversión estimada informativa para el cliente.</p>
          </>
        )}
      </div>

      {/* Subtotal Espacio (Materiales + MO) */}
      <div className="border-t border-border-subtle pt-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-text-muted mb-2">Subtotal Espacio</p>
        <div className="flex justify-between text-sm">
          <span className="text-text-muted">Materiales</span>
          <span className="font-mono text-text-heading">{formatCOP(subtotalItems)}</span>
        </div>
        <div className="flex justify-between text-sm mt-1">
          <span className="text-text-muted">Mano de Obra</span>
          <span className="font-mono text-text-heading">{formatCOP(moSubtotal)}</span>
        </div>
        <div className="flex justify-between text-sm font-semibold mt-1 border-t border-border-subtle pt-2">
          <span className="text-text-heading">Total Espacio</span>
          <span className="font-mono text-text-heading">{formatCOP(subtotalItems + moSubtotal)}</span>
        </div>
      </div>

      <div className="border-t border-border-subtle pt-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-text-muted mb-4 sm:mb-2">Jornadas de Mano de Obra</p>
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
            <span className="font-mono text-xs font-medium text-brand">{formatCOP(moSubtotal)}</span>
          </div>
        </div>

      {modalItem && (
        <ItemEditorModal
          item={modalItem}
          producto={modalProd}
          catalogo={catalogo}
          grupos={grupos}
          onClose={() => setModalItemId(null)}
          onSave={async (cambios) => {
            await store.items.actualizar(modalItem.id, cambios)
          }}
          onReemplazarProducto={async (nuevoProducto, mantenerPrecioActual) => {
            const nuevoPrecio = mantenerPrecioActual
              ? modalItem.precioUnitario
              : (nuevoProducto.precioPublico ?? modalItem.precioUnitario)
            await store.items.actualizar(modalItem.id, {
              catalogoId: nuevoProducto.id,
              nombrePersonalizado: null,
              precioUnitario: nuevoPrecio,
            })
          }}
          onEliminar={async () => {
            await store.items.eliminar(modalItem.id)
          }}
          onEditarProducto={(producto) => setProductoAEditar(producto)}
        />
      )}

      {/* Modal de detalles del grupo (Compartido con espacio vía ContenedorDescriptivo) */}
      {contenedorModal && (
        <Modal
          open={true}
          onClose={() => setContenedorModal(null)}
          title={contenedorModal.cargando ? 'Cargando detalles…' : `Detalles del grupo`}
          maxWidthClassName="max-w-2xl"
        >
          {contenedorModal.cargando ? (
            <p className="text-xs text-text-muted italic">Cargando detalles del grupo…</p>
          ) : contenedorModal.error ? (
            <div className="rounded border border-red-200 bg-red-50 p-3 text-sm text-red-700">
              {contenedorModal.error}
              <button
                type="button"
                onClick={() => {
                  setContenedorModal({ ...contenedorModal, cargando: true, error: null })
                  void obtenerContenedorDescriptivoGrupoAction(contenedorModal.grupoId).then(
                    (c) =>
                      setContenedorModal({
                        grupoId: contenedorModal.grupoId,
                        contenedor: c ?? null,
                        cargando: false,
                        error: null,
                      }),
                    (err) =>
                      setContenedorModal({
                        grupoId: contenedorModal.grupoId,
                        contenedor: null,
                        cargando: false,
                        error: err instanceof Error ? err.message : 'No se pudieron cargar los detalles.',
                      }),
                  )
                }}
                className="mt-2 underline text-sm text-red-600 hover:text-red-700"
              >
                Reintentar
              </button>
            </div>
          ) : !contenedorModal.contenedor ? (
            <div className="rounded border border-border-subtle bg-bg-paper p-4 text-sm text-text-muted">
              Este grupo aún no tiene detalles cargados.
            </div>
          ) : (
            <ContenedorDetalles contenedor={contenedorModal.contenedor} />
          )}
        </Modal>
      )}

      {/* Modal para anidar item en grupo */}
      {itemAnidando && (
        <Modal
          open={true}
          onClose={() => setItemAnidando(null)}
          title="Anidar Item en Grupo"
        >
          <div className="space-y-3">
            <p className="text-xs text-text-muted">
              Selecciona el grupo donde deseas anidar este item:
            </p>
            {grupos.length === 0 ? (
              <p className="text-xs text-text-muted italic">
                No hay grupos creados. Crea un grupo primero.
              </p>
            ) : (
              <div className="space-y-1 max-h-64 overflow-y-auto">
                {grupos.map((grupo) => (
                  <button
                    key={grupo.id}
                    type="button"
                    onClick={async () => {
                      await store.items.actualizar(itemAnidando, { grupoItemId: grupo.id })
                      setItemAnidando(null)
                    }}
                    className="w-full text-left px-3 py-2 rounded border border-border-subtle hover:bg-bg-alt hover:border-gold-400 transition-all text-xs text-text-heading"
                  >
                    {'  '.repeat(grupo.padreId ? 1 : 0)}{grupo.nombre}
                  </button>
                ))}
              </div>
            )}
            <div className="flex justify-end pt-2 border-t border-border-subtle">
              <Button
                variant="ghost"
                size="md"
                onClick={() => setItemAnidando(null)}
              >
                Cancelar
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {crearProducto && (
        <ProductoFormModal
          open={true}
          proyectoOrigenId={proyectoId}
          initialDescripcion={crearProducto.descripcion}
          catalogo={store.catalogo.listar()}
          proveedores={store.proveedores.listar()}
          crearProducto={store.catalogo.crear}
          actualizarProducto={store.catalogo.actualizar}
          eliminarProducto={store.catalogo.eliminar}
          crearProveedor={store.proveedores.crear}
          onClose={() => setCrearProducto(null)}
          onSaved={(producto) => {
            // Crear desde el cotizador = crear + agregar al espacio actual. El id se
            // genera acá para reutilizar el mismo resaltado optimista de la búsqueda.
            const id = crypto.randomUUID()
            void store.items.crear({
              id,
              varianteId: espacio.id,
              catalogoId: producto.id,
              nombrePersonalizado: null,
              cantidad: '1',
              precioUnitario: producto.precioPublico ?? '0',
              esReferencial: false,
            })
            setCrearProducto(null)
          }}
        />
      )}

      {productoAEditar && (
        <ProductoFormModal
          open={true}
          producto={productoAEditar}
          catalogo={store.catalogo.listar()}
          proveedores={store.proveedores.listar()}
          crearProducto={store.catalogo.crear}
          actualizarProducto={store.catalogo.actualizar}
          eliminarProducto={store.catalogo.eliminar}
          crearProveedor={store.proveedores.crear}
          onClose={() => setProductoAEditar(null)}
        />
      )}

      {creandoItemLibre && (
        <Modal
          open={true}
          onClose={() => setCreandoItemLibre(false)}
          title="Agregar Ítem a Medida (Sin Catálogo)"
        >
          <div className="space-y-3">
            <p className="text-xs text-text-muted">
              Crea un ítem a la medida para este espacio sin salir de la cotización.
            </p>
            <div>
              <label className="block text-xs font-medium text-text-muted mb-1">
                Descripción o Nombre del Ítem *
              </label>
              <input
                type="text"
                value={itemLibreNombre}
                onChange={(e) => setItemLibreNombre(e.target.value)}
                placeholder="Ej: Módulo especial a medida"
                className="w-full rounded border border-border-subtle bg-bg-paper px-2.5 py-1.5 text-xs text-text-heading focus:border-brand focus:outline-none"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-text-muted mb-1">Cantidad</label>
                <input
                  type="number"
                  min="1"
                  step="1"
                  value={itemLibreCantidad}
                  onChange={(e) => setItemLibreCantidad(e.target.value)}
                  className="w-full rounded border border-border-subtle bg-bg-paper px-2.5 py-1.5 font-mono text-xs text-text-heading focus:border-brand focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-text-muted mb-1">Precio Unitario (COP)</label>
                <MoneyInput
                  value={itemLibrePrecio}
                  onChange={setItemLibrePrecio}
                  className="w-full text-xs"
                />
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs text-gold-700 cursor-pointer w-fit rounded border border-dashed border-gold-300 bg-gold-50/40 px-2 py-1.5">
              <input
                type="checkbox"
                checked={itemLibreEsRef}
                onChange={(e) => setItemLibreEsRef(e.target.checked)}
                className="rounded text-gold-500 focus:ring-gold-400"
              />
              <span>Es referencial (presupuesto adicional, no cuenta en el contrato)</span>
            </label>
            {grupoAñadiendo && (
              <p className="text-[11px] font-semibold uppercase tracking-wide text-blue-700 rounded bg-blue-50/50 px-2 py-1">
                <Check className="w-3 h-3 shrink-0" /> Se agregará dentro del grupo
              </p>
            )}
            <div className="flex justify-end gap-2 pt-2 border-t border-border-subtle">
              <Button variant="ghost" size="md" onClick={() => {
                setCreandoItemLibre(false)
                setGrupoAñadiendo(null)
              }}>
                Cancelar
              </Button>
              <Button
                variant="primary"
                size="md"
                disabled={!itemLibreNombre.trim()}
                onClick={() => {
                  // 2026-10-01: mismo patrón que la búsqueda de catálogo -- id generado antes de
                  // disparar la mutación, para que el resaltado no espere al servidor.
                  const id = crypto.randomUUID()
                  void store.items.crear({
                    id,
                    varianteId: espacio.id,
                    catalogoId: null,
                    nombrePersonalizado: itemLibreNombre.trim(),
                    cantidad: itemLibreCantidad,
                    precioUnitario: itemLibrePrecio,
                    esReferencial: itemLibreEsRef,
                    grupoItemId: grupoAñadiendo ?? undefined,
                  })
                  setCreandoItemLibre(false)
                  setGrupoAñadiendo(null)
                  setItemLibreNombre('')
                  setItemLibreCantidad('1')
                  setItemLibrePrecio('0')
                }}
              >
                + Agregar a Cotización
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {zoomFotosArtefacto && (
        <GalleryOverlay
          imagenes={zoomFotosArtefacto.urls.map((url, i) => ({ url, alt: `Foto del artefacto ${i + 1}`, id: `${url}-${i}` }))}
          initialIndex={zoomFotosArtefacto.index}
          onClose={() => setZoomFotosArtefacto(null)}
        />
      )}
    </div>
  )
}

function extensionArchivoUrl(url: string): string {
  try {
    const base = decodeURIComponent(new URL(url).pathname.split('/').pop() ?? '').replace(/^\d+-/, '')
    const ext = base.split('.').pop()
    return ext && ext !== base ? ext.slice(0, 8).toUpperCase() : 'FILE'
  } catch {
    return 'FILE'
  }
}

function FormArtefacto({
  espacioId,
  onGuardado,
  onCancelar,
}: {
  espacioId: string
  onGuardado: () => void
  onCancelar: () => void
}) {
  const { store } = useCotizadorCompat()
  const [categoria, setCategoria] = useState<EspacioArtefacto['categoria']>('determinante')
  const [tipo, setTipo] = useState('')
  const [dimensiones, setDimensiones] = useState('')
  const [ubicacion, setUbicacion] = useState('')
  const [descripcion, setDescripcion] = useState('')
  const [fotoUrls, setFotoUrls] = useState<string[]>([])
  const [archivosUrls, setArchivosUrls] = useState<string[]>([])
  const { guard: guardCrearArtefacto, isPending: creandoArtefacto } = usePendingGuard()

  const handleGuardar = useCallback(async () => {
    if (!tipo.trim()) return
    await store.artefactos.crear({
      espacioVarianteId: espacioId,
      categoria,
      tipoSpecifique: tipo.trim(),
      dimensionesMm: dimensiones.trim() || null,
      ubicacion: ubicacion.trim() || null,
      descripcion: descripcion.trim() || null,
      fotoUrls,
      archivosUrls,
    })
    onGuardado()
  }, [espacioId, categoria, tipo, dimensiones, ubicacion, descripcion, fotoUrls, archivosUrls, store, onGuardado])

  return (
    <div className="space-y-2 rounded border border-border-subtle bg-bg-paper p-3">
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1">
          <span className="text-[11px] text-text-muted">Categoría</span>
          <select
            value={categoria}
            onChange={(e) => setCategoria(e.target.value as EspacioArtefacto['categoria'])}
            className="rounded border border-border-subtle bg-bg-paper px-2 py-1 text-xs text-text-heading focus:border-gold-400 focus:outline-none"
          >
            <option value="determinante">Determinante</option>
            <option value="electrodomestico">Electrodoméstico</option>
            <option value="bloqueante">Bloqueante</option>
            <option value="obra_civil">Obra civil</option>
            <option value="servicio_tercero">Servicio tercero</option>
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[11px] text-text-muted">Nombre / Modelo*</span>
          <input
            type="text"
            value={tipo}
            onChange={(e) => setTipo(e.target.value)}
            className="rounded border border-border-subtle bg-bg-paper px-2 py-1 text-xs text-text-heading focus:border-gold-400 focus:outline-none"
            placeholder="Ej. Impresora 4×4"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[11px] text-text-muted">Dimensiones (mm)</span>
          <input
            type="text"
            value={dimensiones}
            onChange={(e) => setDimensiones(e.target.value)}
            className="rounded border border-border-subtle bg-bg-paper px-2 py-1 text-xs text-text-heading focus:border-gold-400 focus:outline-none"
            placeholder="400×400×300"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[11px] text-text-muted">Ubicación</span>
          <input
            type="text"
            value={ubicacion}
            onChange={(e) => setUbicacion(e.target.value)}
            className="rounded border border-border-subtle bg-bg-paper px-2 py-1 text-xs text-text-heading focus:border-gold-400 focus:outline-none"
            placeholder="Isla central"
          />
        </label>
      </div>
      <label className="flex flex-col gap-1">
        <span className="text-[11px] text-text-muted">Descripción (opcional)</span>
        <textarea
          value={descripcion}
          onChange={(e) => setDescripcion(e.target.value)}
          rows={2}
          className="rounded border border-border-subtle bg-bg-paper px-2 py-1 text-xs text-text-heading focus:border-gold-400 focus:outline-none"
          placeholder="Notas técnicas, condiciones de instalación, referencias..."
        />
      </label>
      <ImagePicker label="Fotos (una o varias)" value={fotoUrls} onChange={setFotoUrls} uploadToR2 r2Prefix="cotizador/artefactos" />
      <FilePicker label="Fichas técnicas / archivos (PDF, planos...)" value={archivosUrls} onChange={setArchivosUrls} accept=".pdf,.dwg,.dxf,.doc,.docx,.xls,.xlsx,.zip"
        r2Prefix="cotizador/artefactos/archivos" />
      <div className="flex items-center gap-2 pt-1">
        <button
          type="button"
          onClick={() => guardCrearArtefacto(handleGuardar)}
          disabled={creandoArtefacto}
          className="rounded bg-gold-500 px-3 py-1 text-xs font-medium text-white hover:bg-gold-600 transition-colors duration-fast disabled:opacity-40 disabled:cursor-not-allowed"
        >
          {creandoArtefacto ? 'Guardando...' : 'Guardar'}
        </button>
        <button
          type="button"
          onClick={onCancelar}
          className="rounded border border-border-subtle px-3 py-1 text-xs text-text-muted hover:bg-bg-alt transition-colors duration-fast"
        >
          Cancelar
        </button>
      </div>
    </div>
  )
}

function FormArtefactoEdicion({
  artefacto,
  onGuardado,
}: {
  artefacto: EspacioArtefacto
  onGuardado: () => void
}) {
  const { store } = useCotizadorCompat()
  const [dimensiones, setDimensiones] = useState(artefacto.dimensionesMm ?? '')
  const [tipo, setTipo] = useState(artefacto.tipoSpecifique ?? '')
  const [ubicacion, setUbicacion] = useState(artefacto.ubicacion ?? '')
  const [descripcion, setDescripcion] = useState(artefacto.descripcion ?? '')
  const [fotoUrls, setFotoUrls] = useState<string[]>(artefacto.fotoUrls ?? [])
  const [archivosUrls, setArchivosUrls] = useState<string[]>(artefacto.archivosUrls ?? [])

  // Editar un artefacto existente es autoguardado: no hay "requeridos" que impidan guardar a
  // medias (crear uno nuevo sí exige nombre → ese form conserva su botón explícito).
  const cambios = useMemo(
    () => ({
      tipoSpecifique: tipo.trim() || null,
      dimensionesMm: dimensiones.trim() || null,
      ubicacion: ubicacion.trim() || null,
      descripcion: descripcion.trim() || null,
      fotoUrls,
      archivosUrls,
    }),
    [tipo, dimensiones, ubicacion, descripcion, fotoUrls, archivosUrls],
  )
  const autosave = useAutosave({
    valor: cambios,
    guardar: (patch) => store.artefactos.actualizar(artefacto.id, patch),
  })
  const cerrar = () => {
    autosave.flush()
    onGuardado()
  }

  return (
    <div className="space-y-2 rounded border border-border-subtle bg-bg-paper p-3">
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1">
          <span className="text-[11px] text-text-muted">Nombre / Modelo</span>
          <input
            type="text"
            value={tipo}
            onChange={(e) => setTipo(e.target.value)}
            className="rounded border border-border-subtle bg-bg-paper px-2 py-1 text-xs text-text-heading focus:border-gold-400 focus:outline-none"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[11px] text-text-muted">Dimensiones (mm)</span>
          <input
            type="text"
            value={dimensiones}
            onChange={(e) => setDimensiones(e.target.value)}
            className="rounded border border-border-subtle bg-bg-paper px-2 py-1 text-xs text-text-heading focus:border-gold-400 focus:outline-none"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[11px] text-text-muted">Ubicación</span>
          <input
            type="text"
            value={ubicacion}
            onChange={(e) => setUbicacion(e.target.value)}
            className="rounded border border-border-subtle bg-bg-paper px-2 py-1 text-xs text-text-heading focus:border-gold-400 focus:outline-none"
          />
        </label>
      </div>
      <label className="flex flex-col gap-1">
        <span className="text-[11px] text-text-muted">Descripción</span>
        <textarea
          value={descripcion}
          onChange={(e) => setDescripcion(e.target.value)}
          rows={2}
          className="rounded border border-border-subtle bg-bg-paper px-2 py-1 text-xs text-text-heading focus:border-gold-400 focus:outline-none"
          placeholder="Notas técnicas, condiciones de instalación, referencias..."
        />
      </label>
      <ImagePicker label="Fotos (una o varias)" value={fotoUrls} onChange={setFotoUrls} uploadToR2 r2Prefix="cotizador/artefactos" />
      <FilePicker label="Fichas técnicas / archivos (PDF, planos...)" value={archivosUrls} onChange={setArchivosUrls} accept=".pdf,.dwg,.dxf,.doc,.docx,.xls,.xlsx,.zip"
        r2Prefix="cotizador/artefactos/archivos" />
      <div className="flex items-center justify-between gap-2 pt-1">
        <AutosaveStatus estado={autosave.estado} onReintentar={autosave.reintentar} />
        <button
          type="button"
          onClick={cerrar}
          className="rounded border border-border-subtle px-3 py-1 text-xs text-text-muted hover:bg-bg-alt transition-colors duration-fast"
        >
          Listo
        </button>
      </div>
    </div>
  )
}

function FormDetallesEspacio({
  espacio,
  onGuardado,
}: {
  espacio: EspacioVariante
  onGuardado: () => void
}) {
  const { store } = useCotizadorCompat()
  const [descripcion, setDescripcion] = useState(espacio.descripcion ?? '')
  // t-175 (2026-09-30): catálogo de acabados leído una sola vez al abrir el form — se usa tanto
  // para hidratar la selección inicial como para pasarlo al picker.
  const catalogoAcabadosDisponibles = store.catalogoAcabados.listar()
  const [colores, setColores] = useState<AcabadoSeleccionado[]>(() => {
    return store.espacioVarianteAcabados
      .porEspacio(espacio.id)
      .map((asociacion): AcabadoSeleccionado | null => {
        const acabado = catalogoAcabadosDisponibles.find((c) => c.id === asociacion.acabadoId)
        if (!acabado) return null
        return {
          acabado: {
            id: acabado.id,
            nombre: acabado.nombre,
            familia: acabado.familia,
            colorHex: acabado.colorHex,
            imagenTexturaUrl: acabado.imagenTexturaUrl,
            textura: acabado.textura,
          },
          descripcionUso: asociacion.descripcionUso,
        }
      })
      .filter((x): x is AcabadoSeleccionado => x !== null)
  })
  // Forma completa (alt, pie, descripción). La proyección trae `imagenes*` desde la columna jsonb;
  // si no existe, cae a la lista vieja de URLs.
  const [fotosEspacio, setFotosEspacio] = useState<ImagenGuardada[]>(() => leerImagenes(espacio.imagenesEspacio ?? espacio.fotosEspacio))
  const [fotosDisenio, setFotosDisenio] = useState<ImagenGuardada[]>(() => leerImagenes(espacio.imagenesDisenio ?? espacio.fotosDisenio))
  const [fotosReferencia, setFotosReferencia] = useState<ImagenGuardada[]>(() => leerImagenes(espacio.imagenesReferencia ?? espacio.fotosReferencia))

  // 2026-10-29: autoguardado por sección. Cada grupo de campos es un patch coalescido
  // (debounce 700 ms + una sola escritura en vuelo) y las mutaciones van serializadas por
  // scope de TanStack, así el servidor termina con lo último que vio el usuario.
  const detalles = useMemo(
    () => ({ descripcion: descripcion.trim() || null, imagenesEspacio: fotosEspacio, imagenesDisenio: fotosDisenio, imagenesReferencia: fotosReferencia }),
    [descripcion, fotosEspacio, fotosDisenio, fotosReferencia],
  )
  const autosaveDetalles = useAutosave({
    valor: detalles,
    guardar: (patch) => store.espacios.actualizar(espacio.id, patch),
  })

  // t-175: reemplaza por completo a espacio.colores (jsonb) como fuente de verdad — relación
  // real con texto libre de destino por acabado. Es otra mutación (delete+insert), por eso
  // tiene su propio autoguardado.
  const acabadosAsociados = useMemo(
    () => colores.map((c) => ({ acabadoId: c.acabado.id, descripcionUso: c.descripcionUso })),
    [colores],
  )
  const autosaveAcabados = useAutosave({
    valor: acabadosAsociados,
    guardar: (items) => store.espacioVarianteAcabados.reemplazarTodos(espacio.id, items),
  })

  const estadoAutosave = combinarEstados(autosaveDetalles.estado, autosaveAcabados.estado)
  const reintentarAutosave = () => {
    autosaveDetalles.reintentar()
    autosaveAcabados.reintentar()
  }
  const cerrarSeccion = () => {
    autosaveDetalles.flush()
    autosaveAcabados.flush()
    onGuardado()
  }

  const ayudaCls = 'text-[11px] text-text-muted'

  return (
    <div className="space-y-3 rounded border border-border-subtle bg-bg-paper p-3">
      {/* 2026-09-30 (diagnóstico UX): "Nombre del espacio"/"Variante" se quitaron de este form --
          eran un tercer camino redundante para lo mismo que ya edita el ícono de lápiz en el
          header de la tarjeta (mismo patrón de "dos UI para un solo dato" ya corregido en el
          flujo de referenciales). Queda un solo lugar para renombrar: el lápiz del header. */}

      {/* Fotos del espacio por tipo (t-200): cada slot a ancho completo, con su colección y su panel */}
      <div className="flex flex-col gap-4">
        <SlotImagen slot={SLOT_ESPACIO_FOTOS} value={fotosEspacio} onChange={setFotosEspacio} r2Prefix="cotizador/espacio" />
        <SlotImagen slot={SLOT_ESPACIO_DISENIO} value={fotosDisenio} onChange={setFotosDisenio} r2Prefix="cotizador/disenio" />
        <SlotImagen slot={SLOT_ESPACIO_REFERENCIA} value={fotosReferencia} onChange={setFotosReferencia} r2Prefix="cotizador/referencia" />
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div className="col-span-2">
          <MarkdownField
            label="Descripción"
            value={descripcion}
            onChange={setDescripcion}
            height={150}
            placeholder="Describe el espacio: títulos, listas, negritas…"
            helpText="Se muestra en la propuesta pública y en el PDF."
          />
        </div>
      </div>

      <p className={ayudaCls}>
        La variante activa se controla desde el header del espacio, junto al ícono de ojo y el tab con punto verde.
      </p>

      {/* Selector visual de acabados de catálogo (ZU_04), relacional + alta rápida (t-175) */}
      <AcabadoPicker
        label="Colores y Acabados de la Variante"
        acabadosDisponibles={catalogoAcabadosDisponibles}
        value={colores}
        onChange={setColores}
        onCrearAcabado={(data) => store.catalogoAcabados.crear(data)}
      />

      <div className="flex items-center justify-between gap-2 pt-1">
        <AutosaveStatus estado={estadoAutosave} onReintentar={reintentarAutosave} />
        <button
          type="button"
          onClick={cerrarSeccion}
          className="rounded border border-border-subtle px-3 py-1 text-xs text-text-muted hover:bg-bg-alt transition-colors duration-fast"
        >
          Listo
        </button>
      </div>
    </div>
  )
}
