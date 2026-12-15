'use client'

import { useCallback, useSyncExternalStore } from 'react'

/**
 * Resuelve una media query leyendo el valor real del navegador desde el primer render del cliente
 * (useSyncExternalStore, sin efecto ni salto escritorio→móvil). Durante el render del servidor y la
 * hidratación usa `false` (getServerSnapshot) para no romper la hidratación; si el cliente difiere,
 * React re-renderiza con el valor real antes de pintar.
 */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      if (typeof window === 'undefined') return () => {}
      const mql = window.matchMedia(query)
      mql.addEventListener('change', onChange)
      return () => mql.removeEventListener('change', onChange)
    },
    [query],
  )

  const getSnapshot = useCallback(
    () => (typeof window === 'undefined' ? false : window.matchMedia(query).matches),
    [query],
  )

  const getServerSnapshot = useCallback(() => false, [])

  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
}

/**
 * Breakpoint de decisión del plan Cotizador Responsive:
 *  Móvil   = < sm   (max-width: 639px)
 *  Escritorio = ≥ sm  (min-width: 640px)
 */
export function useIsMobile(): boolean {
  return useMediaQuery('(max-width: 639px)')
}
