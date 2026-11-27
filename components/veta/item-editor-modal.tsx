'use client'

import { useState } from 'react'
import Image from 'next/image'
import { Modal } from '@/components/veta/modal'
import { Button } from '@/components/veta/button'
import { SmartSearch } from '@/components/veta/smart-search'
import { MoneyInput } from '@/components/veta/money-input'
import { ImagePicker } from '@/components/veta/image-picker'
import { EntityFields } from '@/components/veta/entity-fields'
import { useToast } from '@/components/veta/toast-provider'
import { fichaTecnicaFormFields, type FichaTecnicaValues } from '@/lib/forms/ficha-tecnica-form-spec'
import { FUENTE_REFERENCIAL_POR_DEFECTO, MENSAJE_REFERENCIAL_SIN_CATALOGO } from '@/lib/cotizador/plantilla-estancia'
import type { CampoPersonalizadoProducto, GrupoItem, ItemVariante, ProductoCatalogo } from '@/lib/data'

interface ItemEditorModalProps {
  item: ItemVariante
  producto: ProductoCatalogo | undefined
  catalogo: ProductoCatalogo[]
  /** t-157 (2026-09-10): grupos/subgrupos disponibles en el espacio de este ítem, para asignarlo. */
  grupos: GrupoItem[]
  /** Destino del ítem. En 'plantilla' se ocultan los campos que una plantilla no guarda (foto, ficha
   *  técnica, campos personalizados, jornadas) y la fuente referencial no admite "sin especificar". */
  destino?: 'proyecto' | 'plantilla'
  onClose: () => void
  onSave: (cambios: Partial<ItemVariante>) => Promise<void>
  onReemplazarProducto: (nuevoProducto: ProductoCatalogo, mantenerPrecioActual: boolean) => Promise<void>
  onEliminar: () => Promise<void>
  /** Abre el form completo de producto (mismo modal que catálogo/cotizador) sin cerrar este. */
  onEditarProducto?: (producto: ProductoCatalogo) => void
}

/** Nombre "Grupo › Subgrupo" para que el select se lea sin ambigüedad cuando hay anidamiento. */
function rutaGrupo(grupo: GrupoItem, porId: Map<string, GrupoItem>): string {
  const partes: string[] = [grupo.nombre]
  let actual = grupo
  while (actual.padreId) {
    const padre = porId.get(actual.padreId)
    if (!padre) break
    partes.unshift(padre.nombre)
    actual = padre
  }
  return partes.join(' › ')
}

function parseNum(s: string | null | undefined): number {
  if (!s) return 0
  const n = Number(s)
  return Number.isFinite(n) ? n : 0
}

function formatCOP(amount: number): string {
  return new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount)
}

/* Iconos SVG hardcodeados (patrón del proyecto: sin librería de iconos, inline y stroke=currentColor). */
function IconoEditar() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" />
    </svg>
  )
}

function IconoReemplazo() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M21 12a9 9 0 0 0-15.5-6.3L3 8" />
      <path d="M3 3v5h5" />
      <path d="M3 12a9 9 0 0 0 15.5 6.3L21 16" />
      <path d="M21 21v-5h-5" />
    </svg>
  )
}

function IconoEliminar() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 6h18" />
      <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
      <path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
      <line x1="10" y1="11" x2="10" y2="17" />
      <line x1="14" y1="11" x2="14" y2="17" />
    </svg>
  )
}

const FUENTES_REFERENCIALES = [
  { valor: 'electrodomestico', etiqueta: 'Electrodoméstico' },
  { valor: 'obra_civil', etiqueta: 'Obra civil' },
  { valor: 'servicio_tercero', etiqueta: 'Servicio de tercero' },
  { valor: 'otro', etiqueta: 'Otro' },
] as const

export function ItemEditorModal({
  item,
  producto,
  catalogo,
  grupos,
  destino = 'proyecto',
  onClose,
  onSave,
  onReemplazarProducto,
  onEliminar,
  onEditarProducto,
}: ItemEditorModalProps) {
  const [modo, setModo] = useState<'edicion' | 'reemplazo'>('edicion')
  const esPlantilla = destino === 'plantilla'
  
  // Campos editables
  const [nombrePersonalizado, setNombrePersonalizado] = useState(
    item.nombrePersonalizado ?? producto?.descripcion ?? ''
  )
  const [cantidad, setCantidad] = useState(item.cantidad)
  const [precioUnitario, setPrecioUnitario] = useState(item.precioUnitario)
  const [esReferencial, setEsReferencial] = useState(item.esReferencial)
  // Referencial: fuente + grupo (schema items_variante.fuente_referencial / grupo_referencial).
  const [fuenteReferencial, setFuenteReferencial] = useState<ItemVariante['fuenteReferencial']>(
    item.fuenteReferencial ?? null
  )
  const [grupoReferencial, setGrupoReferencial] = useState(item.grupoReferencial ?? '')
  // t-157 (2026-09-10): grupo/subgrupo al que pertenece este ítem dentro de su espacio.
  const [grupoItemId, setGrupoItemId] = useState(item.grupoItemId ?? '')
  // Reinicio modal 2026-09-18: foto propia del ítem (precedencia sobre imagen de catálogo).
  const [fotoUrl, setFotoUrl] = useState(item.fotoUrl ?? '')
  // Ficha técnica por ítem (2026-09-22, aprobado por Supervisor): 6 campos universales + clave/valor.
  const [marca, setMarca] = useState(item.marca ?? '')
  const [referencia, setReferencia] = useState(item.referencia ?? '')
  const [color, setColor] = useState(item.color ?? '')
  const [dimensiones, setDimensiones] = useState(item.dimensiones ?? '')
  const [acabado, setAcabado] = useState(item.acabado ?? '')
  const [espesor, setEspesor] = useState(item.espesor ?? '')
  const [camposPersonalizados, setCamposPersonalizados] = useState<CampoPersonalizadoProducto[]>(
    item.camposPersonalizados ?? []
  )
  // 🆕 Jornadas por item (Fase 3.2, 2026-10-29)
  const [jornadasDesarrolloTecnico, setJornadasDesarrolloTecnico] = useState(item.jornadasDesarrolloTecnico ?? '0')
  const [jornadasEnsamblajeTaller, setJornadasEnsamblajeTaller] = useState(item.jornadasEnsamblajeTaller ?? '0')
  const [jornadasInstalacionObra, setJornadasInstalacionObra] = useState(item.jornadasInstalacionObra ?? '0')
  const gruposPorId = new Map(grupos.map((g) => [g.id, g]))

  const fichaTecnicaValues: FichaTecnicaValues = { marca, referencia, color, dimensiones, acabado, espesor }
  const setFichaTecnicaCampo = (campo: keyof FichaTecnicaValues, valor: string) => {
    switch (campo) {
      case 'marca': setMarca(valor); break
      case 'referencia': setReferencia(valor); break
      case 'color': setColor(valor); break
      case 'dimensiones': setDimensiones(valor); break
      case 'acabado': setAcabado(valor); break
      case 'espesor': setEspesor(valor); break
    }
  }

  const setCampoPersonalizado = (idx: number, patch: Partial<CampoPersonalizadoProducto>) => {
    setCamposPersonalizados((prev) => prev.map((c, i) => (i === idx ? { ...c, ...patch } : c)))
  }
  const agregarCampoPersonalizado = () => {
    setCamposPersonalizados((prev) => [...prev, { clave: '', valor: '' }])
  }
  const quitarCampoPersonalizado = (idx: number) => {
    setCamposPersonalizados((prev) => prev.filter((_, i) => i !== idx))
  }

  // Reemplazo
  const [productoSeleccionado, setProductoSeleccionado] = useState<ProductoCatalogo | null>(null)
  const [mantenerPrecioActual, setMantenerPrecioActual] = useState(true)

  const { mostrarError } = useToast()

  const totalCalculado = parseNum(cantidad) * parseNum(precioUnitario)
  // En plantilla, un referencial que pasa a Ítems debe tener producto vinculado: se avisa aquí y no se guarda.
  const bloqueoReferencial = esPlantilla && !esReferencial && !item.catalogoId

  // t-175: las tres mutaciones de abajo (actualizar/reemplazar/eliminar ítem) ya son optimistas
  // -- la fila detrás de este modal cambia al instante, antes de que el servidor responda. Antes
  // el modal esperaba el roundtrip completo para cerrarse (guardando/eliminando atados a
  // `await`), lo que se sentía lento aunque el dato ya hubiera cambiado. Ahora el modal cierra en
  // cuanto se dispara la acción; si falla después, el ToastProvider lo avisa (antes era un
  // rechazo de promesa sin capturar -- el botón se desbloqueaba solo sin decir nada).
  const handleGuardarCambios = () => {
    if (bloqueoReferencial) return
    onSave({
      nombrePersonalizado: nombrePersonalizado.trim() || null,
      cantidad,
      precioUnitario,
      esReferencial,
      fuenteReferencial: esReferencial ? (fuenteReferencial || (esPlantilla ? FUENTE_REFERENCIAL_POR_DEFECTO : null)) : null,
      grupoReferencial: esReferencial ? (grupoReferencial.trim() || null) : null,
      grupoItemId: grupoItemId || null,
      fotoUrl: fotoUrl.trim() || null,
      marca: marca.trim() || null,
      referencia: referencia.trim() || null,
      color: color.trim() || null,
      dimensiones: dimensiones.trim() || null,
      acabado: acabado.trim() || null,
      espesor: espesor.trim() || null,
      camposPersonalizados: camposPersonalizados
        .map((c) => ({ clave: c.clave.trim(), valor: c.valor.trim() }))
        .filter((c) => c.clave || c.valor),
      // 🆕 Jornadas por item (Fase 3.2, 2026-10-29)
      jornadasDesarrolloTecnico,
      jornadasEnsamblajeTaller,
      jornadasInstalacionObra,
    }).catch((err) => {
      mostrarError(err instanceof Error ? err.message : 'No se pudo guardar el ítem. Revisa tu conexión e intenta de nuevo.')
    })
    onClose()
  }

  const handleConfirmarReemplazo = () => {
    if (!productoSeleccionado) return
    onReemplazarProducto(productoSeleccionado, mantenerPrecioActual).catch((err) => {
      mostrarError(err instanceof Error ? err.message : 'No se pudo reemplazar el producto. Revisa tu conexión e intenta de nuevo.')
    })
    onClose()
  }

  const handleEliminar = () => {
    if (window.confirm('¿Seguro que deseas eliminar este ítem de la cotización?')) {
      onEliminar().catch((err) => {
        mostrarError(err instanceof Error ? err.message : 'No se pudo eliminar el ítem. Revisa tu conexión e intenta de nuevo.')
      })
      onClose()
    }
  }

  const titulo = producto?.descripcion || item.nombrePersonalizado || 'Editar Ítem'

  return (
    <Modal open={true} onClose={onClose} title={titulo}>
      {/* Selector de Pestañas / Modos */}
      <div className="mb-4 flex border-b border-border-subtle">
        <button
          type="button"
          onClick={() => setModo('edicion')}
          className={`px-4 py-2 text-xs font-semibold transition-colors duration-fast border-b-2 ${
            modo === 'edicion'
              ? 'border-gold-500 text-gold-600 bg-bg-alt/40'
              : 'border-transparent text-text-muted hover:text-text-heading'
          }`}
        >
          <span className="inline-flex items-center gap-1.5">
            <IconoEditar />
            Detalles y Edición
          </span>
        </button>
        <button
          type="button"
          onClick={() => setModo('reemplazo')}
          className={`px-4 py-2 text-xs font-semibold transition-colors duration-fast border-b-2 ${
            modo === 'reemplazo'
              ? 'border-gold-500 text-gold-600 bg-bg-alt/40'
              : 'border-transparent text-text-muted hover:text-text-heading'
          }`}
        >
          <span className="inline-flex items-center gap-1.5">
            <IconoReemplazo />
            Reemplazar por Otro SKU
          </span>
        </button>
      </div>

      {modo === 'edicion' ? (
        <div className="space-y-4">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
            {/* Imagen propia del Ítem (editable) + referencia de catálogo */}
            <div className="sm:w-1/3 space-y-3">
              {!esPlantilla && (
              <div>
                <label className="block text-xs font-medium text-text-muted mb-1">
                  Imagen del ítem
                </label>
                <ImagePicker
                  label="Foto propia del ítem"
                  value={fotoUrl ? [fotoUrl] : []}
                  onChange={(v) => setFotoUrl(v[0] ?? '')}
                  multiple={false}
                  r2Prefix="cotizador/items/"
                  hideGrid={true}
                />
                {fotoUrl && (
                  // eslint-disable-next-line @next/next/no-img-element -- URLs mock/blob temporales
                  <img
                    src={fotoUrl}
                    alt="Foto del ítem"
                    className="mt-1 aspect-[4/3] w-full rounded-sm border border-border-subtle object-cover shadow-xs"
                  />
                )}
              </div>
              )}

              {producto && (
                <div className="flex items-center gap-2 rounded-sm border border-border-subtle bg-bg-alt/40 p-1.5">
                  {producto.imagenUrl ? (
                    <Image
                      src={producto.imagenUrl}
                      alt=""
                      width={48}
                      height={36}
                      unoptimized
                      className="aspect-[4/3] h-9 w-12 shrink-0 rounded-sm object-cover"
                    />
                  ) : (
                    <div className="flex h-9 w-12 shrink-0 items-center justify-center rounded-sm bg-bg-paper text-[10px] text-text-muted">
                      Sin img
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[11px] font-medium text-text-heading">
                      Catálogo: {producto.descripcion}
                    </p>
                    {producto.sku && (
                      <p className="font-mono text-[10px] text-text-muted">SKU: {producto.sku}</p>
                    )}
                  </div>
                  {onEditarProducto && (
                    <button
                      type="button"
                      onClick={() => onEditarProducto(producto)}
                      className="shrink-0 text-[11px] font-medium text-gold-700 transition-colors hover:underline"
                    >
                      Editar producto
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Formulario de Edición */}
            <div className="sm:w-2/3 space-y-3">
              <div>
                <label className="block text-xs font-medium text-text-muted mb-1">
                  Descripción o Nombre en Cotización
                </label>
                <input
                  type="text"
                  value={nombrePersonalizado}
                  onChange={(e) => setNombrePersonalizado(e.target.value)}
                  className="w-full rounded-sm border border-border-subtle bg-bg-paper px-2.5 py-1.5 text-xs text-text-heading focus:border-brand focus:outline-none"
                  placeholder="Ej: Mueble superior modificado"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-text-muted mb-1">
                    Cantidad ({producto?.unidadMedida || 'und'})
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    value={cantidad}
                    onChange={(e) => setCantidad(e.target.value)}
                    className="w-full rounded-sm border border-border-subtle bg-bg-paper px-2.5 py-1.5 font-mono text-xs text-text-heading focus:border-brand focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-text-muted mb-1">
                    Precio Unitario (COP)
                  </label>
                  <MoneyInput
                    value={precioUnitario}
                    onChange={setPrecioUnitario}
                    className="w-full text-xs"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between rounded bg-bg-alt/50 p-2 border border-border-subtle">
                <span className="text-xs text-text-muted">Total de esta línea:</span>
                <span className="font-mono text-sm font-bold text-brand">
                  {formatCOP(totalCalculado)}
                </span>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <label className="flex items-center gap-2 text-xs text-text-muted cursor-pointer">
                  <input
                    type="checkbox"
                    checked={esReferencial}
                    onChange={(e) => setEsReferencial(e.target.checked)}
                    className="rounded text-gold-500 focus:ring-gold-400"
                  />
                  <span>Presupuesto referencial / obra civil (no contractual)</span>
                </label>
              </div>

              {esReferencial && (
                <div className="space-y-2 rounded-sm border border-border-subtle bg-bg-alt/30 p-2">
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-xs font-medium text-text-muted mb-1">
                        Fuente referencial
                      </label>
                      <select
                        value={esPlantilla ? (fuenteReferencial ?? FUENTE_REFERENCIAL_POR_DEFECTO) : (fuenteReferencial ?? '')}
                        onChange={(e) => setFuenteReferencial((e.target.value || null) as ItemVariante['fuenteReferencial'])}
                        className="w-full rounded-sm border border-border-subtle bg-bg-paper px-2.5 py-1.5 text-xs text-text-heading focus:border-brand focus:outline-none"
                      >
                        {!esPlantilla && <option value="">Sin especificar</option>}
                        {FUENTES_REFERENCIALES.map((f) => (
                          <option key={f.valor} value={f.valor}>{f.etiqueta}</option>
                        ))}
                      </select>
                      {esPlantilla && (
                        <p className="mt-1 text-[11px] text-text-muted">Sin fuente elegida, la plantilla guarda «Otro».</p>
                      )}
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-text-muted mb-1">
                        Grupo referencial
                      </label>
                      <input
                        type="text"
                        value={grupoReferencial}
                        onChange={(e) => setGrupoReferencial(e.target.value)}
                        placeholder="Ej: Obra Civil / Ventanas"
                        className="w-full rounded-sm border border-border-subtle bg-bg-paper px-2.5 py-1.5 text-xs text-text-heading focus:border-brand focus:outline-none"
                      />
                    </div>
                  </div>
                  <p className="text-[11px] text-text-muted">
                    No suma a Grand Totals ni al objeto de contrato — inversión estimada con terceros.
                  </p>
                </div>
              )}

              {grupos.length > 0 && (
                <div>
                  <label className="block text-xs font-medium text-text-muted mb-1">
                    Grupo (dentro de este espacio)
                  </label>
                  <select
                    value={grupoItemId}
                    onChange={(e) => setGrupoItemId(e.target.value)}
                    className="w-full rounded-sm border border-border-subtle bg-bg-paper px-2.5 py-1.5 text-xs text-text-heading focus:border-brand focus:outline-none"
                  >
                    <option value="">Sin grupo</option>
                    {grupos.map((g) => (
                      <option key={g.id} value={g.id}>{rutaGrupo(g, gruposPorId)}</option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          </div>

          {/* Ficha técnica (2026-09-22): 6 campos universales + claves personalizadas. */}
          {!esPlantilla && (
          <div className="space-y-2 rounded-sm border border-border-subtle bg-bg-alt/30 px-3 py-2">
            <span className="block text-xs font-semibold text-text-heading">Ficha técnica</span>
            <EntityFields
              className="grid grid-cols-2 gap-2 sm:grid-cols-3"
              fields={fichaTecnicaFormFields}
              values={fichaTecnicaValues}
              onChange={setFichaTecnicaCampo}
            />

            <div className="flex items-center justify-between pt-1">
              <span className="text-[11px] font-medium text-text-muted">Campos personalizados</span>
              <button
                type="button"
                onClick={agregarCampoPersonalizado}
                className="text-xs text-gold-700 transition-colors duration-fast hover:underline"
              >
                + Agregar campo
              </button>
            </div>
            {camposPersonalizados.length === 0 && (
              <p className="text-[11px] text-text-muted italic">
                Sin campos. Ej. &quot;Ciclo de aperturas&quot; {'\u2192'} &quot;60000&quot;.
              </p>
            )}
            {camposPersonalizados.map((c, i) => (
              <div key={i} className="flex items-center gap-2">
                <input
                  value={c.clave}
                  onChange={(e) => setCampoPersonalizado(i, { clave: e.target.value })}
                  placeholder="Clave (ej. Ciclo de aperturas)"
                  className="min-w-0 flex-[3] rounded-sm border border-border-subtle bg-bg-paper px-2.5 py-1.5 text-xs text-text-heading focus:border-brand focus:outline-none"
                />
                <input
                  value={c.valor}
                  onChange={(e) => setCampoPersonalizado(i, { valor: e.target.value })}
                  placeholder="Valor (ej. 60000)"
                  className="min-w-0 flex-[2] rounded-sm border border-border-subtle bg-bg-paper px-2.5 py-1.5 text-xs text-text-heading focus:border-brand focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => quitarCampoPersonalizado(i)}
                  aria-label="Quitar campo"
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs leading-none text-text-muted transition-colors duration-fast hover:bg-red-600 hover:text-white"
                >
                  ×
                </button>
              </div>
            ))}
          </div>
          )}

          {/* 🆕 Jornadas por item (Fase 3.2, 2026-10-29): horas de trabajo por fase */}
          {!esPlantilla && (
          <div className="space-y-2 rounded-sm border border-border-subtle bg-bg-alt/30 px-3 py-2">
            <span className="block text-xs font-semibold text-text-heading">Jornadas de trabajo</span>
            <p className="text-[11px] text-text-muted mb-2">Horas estimadas de trabajo requeridas por este ítem:</p>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-xs font-medium text-text-muted mb-1">
                  Desarrollo Técnico
                </label>
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  value={jornadasDesarrolloTecnico}
                  onChange={(e) => setJornadasDesarrolloTecnico(e.target.value)}
                  className="w-full rounded-sm border border-border-subtle bg-bg-paper px-2.5 py-1.5 font-mono text-xs text-text-heading focus:border-brand focus:outline-none"
                  title="Horas de desarrollo técnico"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-text-muted mb-1">
                  Ensamblaje Taller
                </label>
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  value={jornadasEnsamblajeTaller}
                  onChange={(e) => setJornadasEnsamblajeTaller(e.target.value)}
                  className="w-full rounded-sm border border-border-subtle bg-bg-paper px-2.5 py-1.5 font-mono text-xs text-text-heading focus:border-brand focus:outline-none"
                  title="Horas de ensamblaje en taller"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-text-muted mb-1">
                  Instalación en Obra
                </label>
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  value={jornadasInstalacionObra}
                  onChange={(e) => setJornadasInstalacionObra(e.target.value)}
                  className="w-full rounded-sm border border-border-subtle bg-bg-paper px-2.5 py-1.5 font-mono text-xs text-text-heading focus:border-brand focus:outline-none"
                  title="Horas de instalación en obra"
                />
              </div>
            </div>
          </div>
          )}

          {bloqueoReferencial && (
            <p role="alert" className="text-xs text-red-700">{MENSAJE_REFERENCIAL_SIN_CATALOGO}</p>
          )}

          {/* Footer de Acciones */}
          <div className="flex items-center justify-between border-t border-border-subtle pt-3 mt-4">
            <button
              type="button"
              onClick={handleEliminar}
              className="rounded px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50 hover:text-red-700 transition-colors disabled:opacity-50"
            >
              <span className="inline-flex items-center gap-1.5">
                <IconoEliminar />
                Eliminar Ítem
              </span>
            </button>
            <div className="flex gap-2">
              <Button variant="ghost" size="md" onClick={onClose}>
                Cancelar
              </Button>
              <Button
                variant="primary"
                size="md"
                onClick={handleGuardarCambios}
                disabled={bloqueoReferencial}
              >
                Guardar Cambios
              </Button>
            </div>
          </div>
        </div>
      ) : (
        /* Modo Reemplazo In-Situ */
        <div className="space-y-4">
          <p className="text-xs text-text-muted">
            Busca y selecciona un nuevo producto del catálogo para reemplazar el actual. Se conservarán la cantidad ({cantidad} und) y la posición en la cotización.
          </p>

          <SmartSearch
            items={catalogo.map((p) => ({
              id: p.id,
              sku: p.sku,
              descripcion: p.descripcion,
              tipo: p.tipo,
              precioPublico: p.precioPublico,
              precioDirecto: p.precioDirecto,
              categoriaComercial: p.categoriaComercial,
            }))}
            onSelect={(p) => {
              const full = catalogo.find((c) => c.id === p.id)
              if (full) setProductoSeleccionado(full)
            }}
            placeholder="Buscar nuevo SKU o descripción..."
          />

          {productoSeleccionado && (
            <div className="rounded border border-gold-400/60 bg-gold-50/20 p-3 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-gold-700 bg-gold-100 px-1.5 py-0.5 rounded">
                    Nuevo Producto Seleccionado
                  </span>
                  <p className="font-semibold text-xs text-text-heading mt-1">
                    {productoSeleccionado.descripcion}
                  </p>
                  <p className="font-mono text-[11px] text-text-muted">
                    SKU: {productoSeleccionado.sku} · Precio catálogo: {formatCOP(parseNum(productoSeleccionado.precioPublico))}
                  </p>
                </div>
                {productoSeleccionado.imagenUrl && (
                  <div className="h-12 w-12 shrink-0 overflow-hidden rounded border border-border-subtle">
                    {/* eslint-disable-next-line @next/next/no-img-element -- URLs mock/blob temporales */}
                    <img
                      src={productoSeleccionado.imagenUrl}
                      alt=""
                      className="h-full w-full object-cover"
                    />
                  </div>
                )}
              </div>

              {/* Opción de Precios */}
              <div className="border-t border-border-subtle/80 pt-2 space-y-1.5 text-xs">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="radio"
                    name="opcionPrecio"
                    checked={mantenerPrecioActual}
                    onChange={() => setMantenerPrecioActual(true)}
                    className="text-gold-500"
                  />
                  <span>
                    Mantener precio cotizado actual (<strong>{formatCOP(parseNum(precioUnitario))}</strong>)
                  </span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="radio"
                    name="opcionPrecio"
                    checked={!mantenerPrecioActual}
                    onChange={() => setMantenerPrecioActual(false)}
                    className="text-gold-500"
                  />
                  <span>
                    Adoptar nuevo precio de catálogo (<strong>{formatCOP(parseNum(productoSeleccionado.precioPublico))}</strong>)
                  </span>
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <Button variant="ghost" size="md" onClick={() => setProductoSeleccionado(null)}>
                  Elegir otro
                </Button>
                <Button
                  variant="primary"
                  size="md"
                  onClick={handleConfirmarReemplazo}
                >
                  Confirmar Reemplazo In-Situ
                </Button>
              </div>
            </div>
          )}

          <div className="flex justify-end pt-2 border-t border-border-subtle">
            <Button variant="ghost" size="md" onClick={() => setModo('edicion')}>
              Volver a detalles
            </Button>
          </div>
        </div>
      )}
    </Modal>
  )
}
