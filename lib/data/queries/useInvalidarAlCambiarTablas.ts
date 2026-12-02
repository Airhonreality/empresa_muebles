'use client'

import { useEffect } from 'react'
import { useQueryClient, type QueryKey } from '@tanstack/react-query'
import { useStoreChange } from '@/lib/data/StoreChangeProvider'

/**
 * Invalida una clave de TanStack Query cuando el NOTIFY de la base toca alguna de las tablas
 * indicadas (o cuando llega un NOTIFY sin tablas, que significa "todo pudo cambiar"). Es el mismo
 * mecanismo que los *SnapBridge por dominio, con debounce de 300 ms, pero como hook para que una
 * pantalla lo use directamente sin montar un componente aparte.
 */
export function useInvalidarAlCambiarTablas(queryKey: QueryKey, tablas: readonly string[]) {
  const qc = useQueryClient()
  const storeChange = useStoreChange()
  const clave = JSON.stringify(queryKey)
  const tablasClave = tablas.join('|')

  useEffect(() => {
    const set = new Set(tablasClave.split('|'))
    const relevante = storeChange.tablas.length === 0 || storeChange.tablas.some((t) => set.has(t))
    if (!relevante) return
    const timer = setTimeout(() => {
      void qc.invalidateQueries({ queryKey: JSON.parse(clave) as QueryKey })
    }, 300)
    return () => clearTimeout(timer)
  }, [qc, storeChange, clave, tablasClave])
}
