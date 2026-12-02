'use client'

import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useStoreChange } from '@/lib/data'
import { garantiaKeys } from './queryKeys'

// Tablas que alimentan el snapshot de garantía (lecturas-garantia.ts).
const TABLAS_GARANTIA = new Set<string>([
  'casos_garantia',
  'citas_garantia',
  'modulos',
  'ordenes_trabajo',
  'proyectos',
  'clientes',
])

export function GarantiaSnapBridge() {
  const qc = useQueryClient()
  const storeChange = useStoreChange()

  useEffect(() => {
    const relevante = storeChange.tablas.length === 0
      || storeChange.tablas.some((tabla) => TABLAS_GARANTIA.has(tabla))
    if (!relevante) return
    const timer = setTimeout(() => {
      void qc.invalidateQueries({ queryKey: garantiaKeys.all })
    }, 300)
    return () => clearTimeout(timer)
  }, [qc, storeChange])

  return null
}
