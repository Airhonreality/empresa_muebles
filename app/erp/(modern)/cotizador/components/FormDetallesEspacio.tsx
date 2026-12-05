'use client'

import { PREFIJO_COTIZADOR_ESPACIO_FOTOS, PREFIJO_COTIZADOR_ESPACIO_DISENIO, PREFIJO_COTIZADOR_ESPACIO_REFERENCIA } from '@/lib/r2/prefijos'
import { useState, useMemo } from 'react'
import { useCotizadorCompat } from '@/lib/data/queries/cotizador-compat'
import type { EspacioVariante } from '@/lib/data'
import type { ImagenGuardada } from '@/lib/imagen/tipos'
import { leerImagenes } from '@/lib/imagen/persistencia'
import { SlotImagen } from '@/components/imagen/slot-imagen'
import { SLOT_ESPACIO_FOTOS, SLOT_ESPACIO_DISENIO, SLOT_ESPACIO_REFERENCIA } from '@/lib/imagen/slots/cotizador'
import { MarkdownField } from '@/components/veta/markdown-field'
import { AcabadoPicker, type AcabadoSeleccionado } from '@/components/veta/acabado-picker'
import { useAutosave, combinarEstados } from '@/lib/hooks/autosave'
import { AutosaveStatus } from '@/components/veta/autosave-status'

export function FormDetallesEspacio({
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
        <SlotImagen slot={SLOT_ESPACIO_FOTOS} value={fotosEspacio} onChange={setFotosEspacio} r2Prefix={PREFIJO_COTIZADOR_ESPACIO_FOTOS} />
        <SlotImagen slot={SLOT_ESPACIO_DISENIO} value={fotosDisenio} onChange={setFotosDisenio} r2Prefix={PREFIJO_COTIZADOR_ESPACIO_DISENIO} />
        <SlotImagen slot={SLOT_ESPACIO_REFERENCIA} value={fotosReferencia} onChange={setFotosReferencia} r2Prefix={PREFIJO_COTIZADOR_ESPACIO_REFERENCIA} />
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
