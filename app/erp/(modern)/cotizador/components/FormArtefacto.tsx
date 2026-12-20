'use client'

import { useState, useCallback } from 'react'
import { PREFIJO_COTIZADOR_ARTEFACTO_FOTOS, PREFIJO_COTIZADOR_ARTEFACTO_ARCHIVOS } from '@/lib/r2/prefijos'
import { useCotizadorCompat } from '@/lib/data/queries/cotizador-compat'
import type { EspacioArtefacto } from '@/lib/data'
import { usePendingGuard } from '@/lib/hooks/usePendingGuard'
import { SlotImagen } from '@/components/imagen/slot-imagen'
import { SLOT_ARTEFACTO_FOTOS } from '@/lib/imagen/slots/internos'
import type { ImagenGuardada } from '@/lib/imagen/tipos'
import { FilePicker } from '@/components/veta/file-picker'

export function FormArtefacto({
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
  const [fotoUrls, setFotoUrls] = useState<ImagenGuardada[]>([])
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
      <SlotImagen slot={SLOT_ARTEFACTO_FOTOS} value={fotoUrls} onChange={setFotoUrls} r2Prefix={PREFIJO_COTIZADOR_ARTEFACTO_FOTOS} />
      <FilePicker label="Fichas técnicas / archivos (PDF, planos...)" value={archivosUrls} onChange={setArchivosUrls} accept=".pdf,.dwg,.dxf,.doc,.docx,.xls,.xlsx,.zip"
        r2Prefix={PREFIJO_COTIZADOR_ARTEFACTO_ARCHIVOS} />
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
