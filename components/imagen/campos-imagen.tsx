'use client'
// Capa 3 (t-200): inputs de la imagen seleccionada. Renderiza lo que el slot declara:
// alt y pie (atributos base, según `atributosBase`) y los `campos` por tipo.
// Mapa fijo de tipos a inputs: texto → input/textarea, seleccion → select, booleano → checkbox.
// Los nombres de campo vienen siempre del slot: aquí no hay claves literales.
import { useId, type ReactNode } from 'react'
import type { CamposSlot, ImagenItem, SlotImagen, TipoCampo } from '@/lib/imagen/tipos'
import { LIMITES } from '@/lib/imagen/persistencia'

export interface CamposImagenProps<C extends CamposSlot> {
  slot: SlotImagen<C>
  item: ImagenItem<C>
  onBase: (parcial: { alt?: string; pie?: string }) => void
  onValores: (parcial: Record<string, string | boolean>) => void
}

const campoCls =
  'min-h-[44px] w-full rounded-sm border border-border-subtle bg-bg-paper px-3 py-2 text-sm text-text-primary outline-none focus:border-brand focus:shadow-ring-focus'

export function CamposImagen<C extends CamposSlot>({ slot, item, onBase, onValores }: CamposImagenProps<C>) {
  const id = useId()
  const mostrarAlt = slot.atributosBase?.alt !== false
  const mostrarPie = slot.atributosBase?.pie !== false
  const campos = Object.entries(slot.campos ?? {}) as Array<[string, TipoCampo]>
  const alt = item.base.alt ?? ''
  const pie = item.base.pie ?? ''
  const sinAlt = mostrarAlt && alt.trim() === ''

  return (
    <div className="flex flex-col gap-3">
      {(mostrarAlt || mostrarPie) && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {mostrarAlt && (
            <Campo
              id={`${id}-alt`}
              etiqueta="Texto alternativo"
              alerta={sinAlt}
              contador={sinAlt ? <span className="text-red-700">Falta</span> : `${alt.length}/${LIMITES.alt}`}
            >
              <input
                id={`${id}-alt`}
                type="text"
                maxLength={LIMITES.alt}
                value={alt}
                onChange={(e) => onBase({ alt: e.target.value })}
                className={campoCls}
              />
            </Campo>
          )}
          {mostrarPie && (
            <Campo id={`${id}-pie`} etiqueta="Pie de foto" contador={`${pie.length}/${LIMITES.pie}`}>
              <input
                id={`${id}-pie`}
                type="text"
                maxLength={LIMITES.pie}
                value={pie}
                onChange={(e) => onBase({ pie: e.target.value })}
                className={campoCls}
              />
            </Campo>
          )}
        </div>
      )}
      {campos.map(([clave, def]) => {
        const valor = (item.valores as Record<string, unknown>)[clave]
        const campoId = `${id}-${clave}`
        const chip = <ChipVisibilidad publica={def.publica === true} />
        if (def.tipo === 'booleano') {
          return (
            <label key={clave} htmlFor={campoId} className="flex min-h-[44px] items-center gap-2 text-sm text-text-heading">
              <input id={campoId} type="checkbox" checked={valor === true} onChange={(e) => onValores({ [clave]: e.target.checked })} className="h-5 w-5" />
              {def.etiqueta}
              {chip}
            </label>
          )
        }
        if (def.tipo === 'seleccion') {
          return (
            <Campo key={clave} id={campoId} etiqueta={def.etiqueta} chip={chip}>
              <select id={campoId} value={typeof valor === 'string' ? valor : ''} onChange={(e) => onValores({ [clave]: e.target.value })} className={campoCls}>
                <option value="">—</option>
                {def.opciones.map((o) => <option key={o} value={o}>{o}</option>)}
              </select>
            </Campo>
          )
        }
        const texto = typeof valor === 'string' ? valor : ''
        const max = def.maxLength
        const control = def.multilinea ? (
          <textarea id={campoId} rows={4} maxLength={max} value={texto} onChange={(e) => onValores({ [clave]: e.target.value })} className={campoCls} />
        ) : (
          <input id={campoId} type="text" maxLength={max} value={texto} onChange={(e) => onValores({ [clave]: e.target.value })} className={campoCls} />
        )
        return (
          <Campo
            key={clave}
            id={campoId}
            etiqueta={def.etiqueta}
            chip={chip}
            contador={max ? `${texto.length}/${max}` : undefined}
          >
            {control}
          </Campo>
        )
      })}
    </div>
  )
}

function ChipVisibilidad({ publica }: { publica: boolean }) {
  return (
    <span
      className={`ml-1 rounded-sm px-1.5 py-px text-[10px] font-medium ${
        publica ? 'bg-bg-alt text-text-heading' : 'bg-bg-paper text-text-muted'
      }`}
    >
      {publica ? 'Pública' : 'Interna'}
    </span>
  )
}

function Campo({
  id,
  etiqueta,
  alerta,
  chip,
  contador,
  children,
}: {
  id: string
  etiqueta: string
  alerta?: boolean
  chip?: ReactNode
  contador?: ReactNode
  children: ReactNode
}) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between gap-2">
        <span className="flex min-w-0 items-center">
          <label htmlFor={id} className={`truncate text-xs font-medium ${alerta ? 'text-red-700' : 'text-text-heading'}`}>
            {etiqueta}
          </label>
          {chip}
        </span>
        {contador && <span className="shrink-0 font-mono text-[11px] text-text-muted">{contador}</span>}
      </div>
      {children}
    </div>
  )
}
