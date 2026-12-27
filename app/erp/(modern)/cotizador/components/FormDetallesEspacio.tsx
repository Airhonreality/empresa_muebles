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

/**
 * Estado y autoguardado de los detalles de un espacio (texto, imágenes y acabados).
 * Vive en el padre (VarianteContenido) para que las subsecciones puedan abrirse y cerrarse
 * sin perder ni re-hidratar el estado; los autoguardados se vacían al desmontar el padre.
 */
export function useFormDetallesEspacio(espacio: EspacioVariante) {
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

  return {
    descripcion,
    setDescripcion,
    fotosEspacio,
    setFotosEspacio,
    fotosDisenio,
    setFotosDisenio,
    fotosReferencia,
    setFotosReferencia,
    colores,
    setColores,
    catalogoAcabadosDisponibles,
    estadoAutosave,
    reintentarAutosave,
  }
}

export type FormDetallesEspacioState = ReturnType<typeof useFormDetallesEspacio>

/** Subsección "Detalle de espacio (texto)": descripción en markdown + estado de autoguardado. */
export function SeccionTextoEspacio({ form }: { form: FormDetallesEspacioState }) {
  return (
    <div className="space-y-3">
      <MarkdownField
        label="Descripción"
        value={form.descripcion}
        onChange={form.setDescripcion}
        height={150}
        placeholder="Describe el espacio: títulos, listas, negritas…"
        helpText="Se muestra en la propuesta pública y en el PDF."
      />

      <p className="text-[11px] text-text-muted">
        La variante activa se controla desde el header del espacio, junto al ícono de ojo y el tab con punto verde.
      </p>

      <div className="flex justify-end">
        <AutosaveStatus estado={form.estadoAutosave} onReintentar={form.reintentarAutosave} />
      </div>
    </div>
  )
}

/** Subsección "Imágenes": los tres slots de imagen del espacio, cada uno con su título individual. */
export function SeccionImagenesEspacio({ form }: { form: FormDetallesEspacioState }) {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold text-text-muted">{SLOT_ESPACIO_FOTOS.etiqueta}</h3>
        <SlotImagen slot={SLOT_ESPACIO_FOTOS} value={form.fotosEspacio} onChange={form.setFotosEspacio} r2Prefix={PREFIJO_COTIZADOR_ESPACIO_FOTOS} />
      </div>
      <div className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold text-text-muted">{SLOT_ESPACIO_DISENIO.etiqueta}</h3>
        <SlotImagen slot={SLOT_ESPACIO_DISENIO} value={form.fotosDisenio} onChange={form.setFotosDisenio} r2Prefix={PREFIJO_COTIZADOR_ESPACIO_DISENIO} />
      </div>
      <div className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold text-text-muted">{SLOT_ESPACIO_REFERENCIA.etiqueta}</h3>
        <SlotImagen slot={SLOT_ESPACIO_REFERENCIA} value={form.fotosReferencia} onChange={form.setFotosReferencia} r2Prefix={PREFIJO_COTIZADOR_ESPACIO_REFERENCIA} />
      </div>
    </div>
  )
}

/** Subsección "Colores y acabados": selector relacional de acabados de catálogo (ZU_04, t-175). */
export function SeccionAcabadosEspacio({ form }: { form: FormDetallesEspacioState }) {
  const { store } = useCotizadorCompat()
  return (
    <AcabadoPicker
      label="Colores y Acabados de la Variante"
      acabadosDisponibles={form.catalogoAcabadosDisponibles}
      value={form.colores}
      onChange={form.setColores}
      onCrearAcabado={(data) => store.catalogoAcabados.crear(data)}
    />
  )
}
