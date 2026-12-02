'use client'

import { useState, type FormEvent } from 'react'
import { Modal } from '@/components/veta/modal'
import { Button } from '@/components/veta/button'

export interface RenombrarGrupoModalProps {
  nombreActual: string
  onGuardar: (nombre: string) => Promise<void>
  onClose: () => void
}

/** Renombrado de un grupo de plantilla, en modal propio en lugar del diálogo nativo. Solo guarda si el nombre cambió. */
export function RenombrarGrupoModal({ nombreActual, onGuardar, onClose }: RenombrarGrupoModalProps) {
  const [nombre, setNombre] = useState(nombreActual)
  const limpio = nombre.trim()

  const guardar = (e: FormEvent) => {
    e.preventDefault()
    if (!limpio || limpio === nombreActual) {
      onClose()
      return
    }
    void onGuardar(limpio)
  }

  return (
    <Modal open={true} onClose={onClose} title="Renombrar grupo">
      <form onSubmit={guardar} className="space-y-4">
        <div>
          <label htmlFor="renombrar-grupo-nombre" className="block text-xs font-medium text-text-muted mb-1">
            Nombre del grupo
          </label>
          <input
            id="renombrar-grupo-nombre"
            type="text"
            autoFocus
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            className="w-full rounded-sm border border-border-subtle bg-bg-paper px-2.5 py-1.5 text-xs text-text-heading focus:border-brand focus:outline-none"
          />
          {!limpio && <p className="mt-1 text-[11px] text-red-700">El nombre del grupo no puede estar vacío.</p>}
        </div>
        <div className="flex justify-end gap-2 border-t border-border-subtle pt-3">
          <Button variant="ghost" size="md" type="button" onClick={onClose}>Cancelar</Button>
          <Button variant="primary" size="md" type="submit" disabled={!limpio}>Guardar</Button>
        </div>
      </form>
    </Modal>
  )
}
