'use client'

import { useDebouncedInput } from '@/lib/hooks/useDebouncedInput'

/* Wrapper local para el input de "Grupo referencial": vive dentro de un `.map()`, así que el hook
   no puede llamarse directamente en el callback del map (violaría Rules of Hooks) -- por eso se
   envuelve en su propio componente, igual que NumberInput/MoneyInput envuelven useDebouncedInput. */
export function GrupoReferencialInput({ value, onChange }: { value: string; onChange: (value: string) => void }) {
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
