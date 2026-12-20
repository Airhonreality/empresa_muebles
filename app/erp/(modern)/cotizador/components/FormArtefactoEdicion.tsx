'use client'

import { useState, useMemo } from 'react'
import { PREFIJO_COTIZADOR_ARTEFACTO_FOTOS, PREFIJO_COTIZADOR_ARTEFACTO_ARCHIVOS } from '@/lib/r2/prefijos'
import { useCotizadorCompat } from '@/lib/data/queries/cotizador-compat'
import type { EspacioArtefacto } from '@/lib/data'
import { useAutosave } from '@/lib/hooks/autosave'
import { SlotImagen } from '@/components/imagen/slot-imagen'
import { SLOT_ARTEFACTO_FOTOS } from '@/lib/imagen/slots/internos'
import { leerImagenes } from '@/lib/imagen/persistencia'
import type { ImagenGuardada } from '@/lib/imagen/tipos'
import { FilePicker } from '@/components/veta/file-picker'
import { AutosaveStatus } from '@/components/veta/autosave-status'

export function FormArtefactoEdicion({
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
  const [fotoUrls, setFotoUrls] = useState<ImagenGuardada[]>(leerImagenes(artefacto.fotoUrls))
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
      <SlotImagen slot={SLOT_ARTEFACTO_FOTOS} value={fotoUrls} onChange={setFotoUrls} r2Prefix={PREFIJO_COTIZADOR_ARTEFACTO_FOTOS} />
      <FilePicker label="Fichas técnicas / archivos (PDF, planos...)" value={archivosUrls} onChange={setArchivosUrls} accept=".pdf,.dwg,.dxf,.doc,.docx,.xls,.xlsx,.zip"
        r2Prefix={PREFIJO_COTIZADOR_ARTEFACTO_ARCHIVOS} />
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
