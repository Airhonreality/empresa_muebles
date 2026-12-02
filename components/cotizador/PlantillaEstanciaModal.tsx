'use client'

import { Button } from '@/components/veta/button'
import { Modal } from '@/components/veta/modal'
import { EstanciaEditor } from '@/components/cotizador/EstanciaEditor'
import { usePlantillaEstanciaModal } from '@/components/cotizador/usePlantillaEstanciaModal'
import { TIPOS_ESPACIO } from '@/lib/catalogos/tipos-espacio'
import type { ProductoCatalogo } from '@/lib/data/contracts'

export interface PlantillaEstanciaModalProps {
  /** Plantilla a editar; undefined = nueva (se crea al guardar la cabecera). */
  plantillaId: string | undefined
  productos: ProductoCatalogo[]
  onCambio: () => void
  onClose: () => void
}

/** Editor de plantilla del catálogo: cabecera (nombre y tipo de espacio), variantes y, para la variante
 *  activa, el mismo editor de estancia que usa el cotizador (destino plantilla). */
export function PlantillaEstanciaModal({ plantillaId, productos, onCambio, onClose }: PlantillaEstanciaModalProps) {
  const editor = usePlantillaEstanciaModal(plantillaId, onCambio)
  const { varianteActiva, variantes, edicionVariante } = editor

  return (
    <Modal
      open={true}
      onClose={onClose}
      title={plantillaId ? 'Editar plantilla de espacio' : 'Nueva plantilla de espacio'}
      maxWidthClassName="max-w-5xl"
    >
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
          <div className="sm:col-span-2">
            <label htmlFor="plantilla-nombre" className="block text-xs font-medium text-text-muted mb-1">Nombre de la plantilla</label>
            <input
              id="plantilla-nombre"
              type="text"
              value={editor.nombre}
              onChange={(e) => editor.setNombre(e.target.value)}
              placeholder="Ej. Cocina Integral Estándar"
              className="rounded border border-border-subtle bg-bg-paper px-3 py-2 text-sm text-text-heading focus:outline-none focus:border-gold-400 w-full"
            />
          </div>
          <div>
            <label htmlFor="plantilla-tipo" className="block text-xs font-medium text-text-muted mb-1">Tipo de espacio</label>
            <select
              id="plantilla-tipo"
              value={editor.tipoEspacio}
              onChange={(e) => editor.setTipoEspacio(e.target.value)}
              className="rounded border border-border-subtle bg-bg-paper px-3 py-2 text-sm text-text-heading focus:outline-none focus:border-gold-400 w-full"
            >
              {TIPOS_ESPACIO.map((t) => (
                <option key={t.codigo} value={t.codigo}>{t.label}</option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-3 flex justify-end">
            <Button variant="secondary" size="md" onClick={() => void editor.guardarCabecera()} disabled={editor.ocupado}>
              {editor.plantillaId ? 'Guardar cabecera' : 'Crear plantilla'}
            </Button>
          </div>
        </div>

        {editor.error && <p role="alert" className="text-sm text-red-700">{editor.error}</p>}

        {!editor.plantillaId && (
          <p className="text-xs text-text-muted italic">Crea la plantilla para agregar variantes e ítems.</p>
        )}

        {editor.plantillaId && (
          <>
            <div className="flex flex-wrap items-center gap-2 border-t border-border-subtle pt-3">
              {variantes.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  aria-pressed={v.id === varianteActiva?.id}
                  onClick={() => editor.seleccionarVariante(v.id)}
                  className={`rounded-full border px-3 py-1 text-xs transition-colors ${v.id === varianteActiva?.id ? 'border-gold-400 bg-gold-50 text-gold-700' : 'border-border-subtle text-text-muted hover:border-gold-300'}`}
                >
                  {v.nombreVariante}
                </button>
              ))}
              <Button variant="ghost" size="sm" onClick={editor.iniciarNueva} disabled={editor.ocupado}>+ Variante</Button>
              {varianteActiva && (
                <Button variant="ghost" size="sm" onClick={editor.iniciarRenombrar} disabled={editor.ocupado}>Renombrar</Button>
              )}
              {varianteActiva && variantes.length > 1 && (
                <Button variant="destructive" size="sm" onClick={() => void editor.eliminarVariante()} disabled={editor.ocupado}>
                  Eliminar variante
                </Button>
              )}
              {variantes.length === 1 && (
                <p className="w-full text-[11px] text-text-muted">
                  Una plantilla conserva al menos una variante. Para quitarla completa, elimínala desde el listado.
                </p>
              )}
            </div>

            {edicionVariante && (
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  autoFocus
                  value={edicionVariante.texto}
                  onChange={(e) => editor.setTextoVariante(e.target.value)}
                  placeholder="Nombre de la variante (ej. Con isla)"
                  aria-label="Nombre de la variante"
                  className="flex-1 min-w-[12rem] rounded border border-border-subtle bg-bg-paper px-3 py-1.5 text-sm text-text-heading focus:outline-none focus:border-gold-400"
                />
                <Button variant="primary" size="sm" onClick={() => void editor.confirmarVariante()} disabled={editor.ocupado}>
                  {edicionVariante.modo === 'nueva' ? 'Crear variante' : 'Guardar nombre'}
                </Button>
                <Button variant="ghost" size="sm" onClick={editor.cancelarEdicionVariante}>Cancelar</Button>
              </div>
            )}

            {varianteActiva && (
              <EstanciaEditor
                key={varianteActiva.id}
                destino={{ tipo: 'plantilla', plantillaEspacioId: varianteActiva.id, nombreVariante: varianteActiva.nombreVariante }}
                catalogo={productos}
                proyectoId={null}
              />
            )}
          </>
        )}
      </div>
    </Modal>
  )
}
