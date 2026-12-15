'use client'

import { useEffect, useRef, useState } from 'react'
import { MoneyInput } from '@/components/veta/money-input'
import { Button } from '@/components/veta/button'
import { formatCurrency } from '@/lib/utils/format'
import { useCotizadorCompat } from '@/lib/data/queries/cotizador-compat'
import { aDigitos } from '@/lib/cotizador/tarifas'
import { useToast } from '@/components/veta/toast-provider'
import { Calculator } from 'lucide-react'

type ProyectoCostos = {
  id: string
  costosOperativos: string
  imprevistosInstalacion: string
}

// Costos operativos e imprevistos: UN solo punto de edición (el popover de BotonCostosOperativos,
// en la fila 3 del encabezado). La barra y el desglose solo muestran el valor (F3, O5).
// Descuento y ajuste siguen editables en el desglose: no tienen acceso propio en la fila 3.
export function BotonCostosOperativos({ proyecto, className = '' }: { proyecto: ProyectoCostos; className?: string }) {
  const { store } = useCotizadorCompat()
  const { mostrarError } = useToast()
  const [abierto, setAbierto] = useState(false)
  const [borradorCostos, setBorradorCostos] = useState('')
  const [borradorImprevistos, setBorradorImprevistos] = useState('')
  const wrapRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!abierto) return
    const onMouseDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setAbierto(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAbierto(false)
    }
    document.addEventListener('mousedown', onMouseDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onMouseDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [abierto])

  const alternar = () => {
    if (!abierto) {
      setBorradorCostos(aDigitos(proyecto.costosOperativos))
      setBorradorImprevistos(aDigitos(proyecto.imprevistosInstalacion))
    }
    setAbierto((v) => !v)
  }

  const guardar = () => {
    // Misma escritura parcial (PATCH) que usaba la barra: pasa por la función de la entidad.
    store.proyectos
      .actualizarParametrosFinancieros(proyecto.id, {
        costosOperativos: borradorCostos || '0',
        imprevistosInstalacion: borradorImprevistos || '0',
      })
      .catch((err) => {
        mostrarError(err instanceof Error ? err.message : 'No se pudieron guardar los costos. Revisa tu conexión e intenta de nuevo.')
      })
    setAbierto(false)
  }

  return (
    <div ref={wrapRef} className={`relative shrink-0 ${className}`}>
      <Button
        type="button"
        variant="secondary"
        size="md"
        className="min-h-11 w-full justify-center text-xs sm:text-sm whitespace-normal text-center"
        onClick={alternar}
        aria-expanded={abierto}
        aria-haspopup="dialog"
      >
        <Calculator className="h-4 w-4 shrink-0" aria-hidden="true" />
        Costos operativos
      </Button>
      {abierto && (
        <div
          role="dialog"
          aria-label="Costos operativos"
          className="absolute left-0 right-0 sm:left-auto sm:right-0 top-full z-20 mt-1 w-full sm:w-72 space-y-3 rounded border border-border-subtle bg-bg-raised p-3 shadow-md"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-text-muted shrink-0">Costos operativos</span>
            <MoneyInput
              value={borradorCostos}
              onChange={setBorradorCostos}
              className="w-36"
              aria-label="Costos operativos"
            />
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-text-muted shrink-0">Imprevistos de instalación</span>
            <MoneyInput
              value={borradorImprevistos}
              onChange={setBorradorImprevistos}
              className="w-36"
              aria-label="Imprevistos de instalación"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={() => setAbierto(false)}>
              Cancelar
            </Button>
            <Button type="button" variant="primary" size="sm" onClick={guardar}>
              Guardar
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}

// Barra de resumen financiero del cotizador (fila de Total/Subtotal + Costos Operativos de solo lectura
// + desglose colapsable). Los costos operativos se editan desde BotonCostosOperativos (fila 3).
export function ResumenFinancieroCotizador({
  proyecto,
  materialesTotal,
  moTotal,
  moDev,
  moEns,
  moInst,
  subtotal,
  iva,
  total,
}: {
  proyecto: { costosOperativos: string; imprevistosInstalacion: string; descuentoComercial: string; ajusteArbitrario: string; porcentajeIva: string; id: string }
  materialesTotal: number
  moTotal: number
  moDev: number
  moEns: number
  moInst: number
  subtotal: number
  iva: number
  total: number
}) {
  const { store } = useCotizadorCompat()
  const [mostrarDesgloseFooter, setMostrarDesgloseFooter] = useState(false)
  const costosOperativos = Number(aDigitos(proyecto.costosOperativos)) || 0
  return (
    <>
        {/* Resumen financiero: Total/Subtotal y Costos Op. (solo lectura, se editan en la fila 3);
            el resto del desglose se abre con el toggle, sin bloquear espacio de pantalla. */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 border-t border-border-subtle px-4 py-1.5 sm:px-6 gap-y-2">
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <span className="shrink-0 text-sm">
              <span className="text-text-muted">Total</span>{' '}
              <span className="font-mono font-semibold text-brand">{formatCurrency(total)}</span>
            </span>
            <span className="hidden shrink-0 text-xs text-text-muted sm:inline">
              Subtotal <span className="font-mono text-text-heading">{formatCurrency(subtotal)}</span>
            </span>
          </div>
          <div className="ml-auto flex items-center gap-1.5 w-full sm:w-auto">
            <span className="text-xs text-text-muted">Costos Op.</span>
            <span className="font-mono text-xs text-text-heading">{formatCurrency(costosOperativos)}</span>
          </div>
          <div className="w-full sm:w-auto flex justify-end sm:justify-start">
            <button
              type="button"
              onClick={() => setMostrarDesgloseFooter((v) => !v)}
              className="flex shrink-0 items-center gap-1 text-xs text-text-muted hover:text-text-heading transition-colors duration-fast"
              aria-expanded={mostrarDesgloseFooter}
              aria-label="Ver desglose de la cotización"
            >
              {mostrarDesgloseFooter ? '▲' : '▼'} Desglose
            </button>
          </div>
        </div>

        {mostrarDesgloseFooter && (
          <div className="max-h-[50vh] overflow-y-auto border-t border-border-subtle px-4 py-4 sm:px-6">
            <div className="mx-auto max-w-5xl space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-text-muted">Materiales</span>
                <span className="font-mono text-text-heading">{formatCurrency(materialesTotal)}</span>
              </div>
              <div>
                <div className="flex justify-between">
                  <span className="text-text-muted">Mano de Obra</span>
                  <span className="font-mono text-text-heading">{formatCurrency(moTotal)}</span>
                </div>
                <div className="pl-3 mt-1 space-y-0.5 text-xs text-text-muted">
                  <div className="flex justify-between">
                    <span>Desarrollo técnico</span>
                    <span className="font-mono">{formatCurrency(moDev)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Ensamblaje taller</span>
                    <span className="font-mono">{formatCurrency(moEns)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Instalación obra</span>
                    <span className="font-mono">{formatCurrency(moInst)}</span>
                  </div>
                </div>
              </div>
              <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2 pt-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-text-muted shrink-0">Imprevistos (en Costos operativos)</span>
                  <span className="font-mono text-text-heading">{formatCurrency(Number(aDigitos(proyecto.imprevistosInstalacion)) || 0)}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-text-muted shrink-0">Descuento</span>
                  <MoneyInput
                    value={aDigitos(proyecto.descuentoComercial)}
                    onChange={(v) => store.proyectos.actualizarParametrosFinancieros(proyecto.id, { descuentoComercial: v || '0' })}
                    className="w-32"
                    aria-label="Descuento comercial"
                  />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-text-muted shrink-0">Ajuste</span>
                  <MoneyInput
                    value={aDigitos(proyecto.ajusteArbitrario)}
                    onChange={(v) => store.proyectos.actualizarParametrosFinancieros(proyecto.id, { ajusteArbitrario: v || '0' })}
                    className="w-32"
                    aria-label="Ajuste arbitrario"
                  />
                </div>
              </div>
              <hr className="border-border-subtle" />
              <div className="flex justify-between font-semibold">
                <span className="text-text-heading">Subtotal</span>
                <span className="font-mono text-text-heading">{formatCurrency(subtotal)}</span>
              </div>
              {iva > 0 && (
                <div className="flex justify-between">
                  <span className="text-text-muted">IVA ({proyecto.porcentajeIva}%)</span>
                  <span className="font-mono text-text-heading">{formatCurrency(iva)}</span>
                </div>
          )}
        </div>
        </div>
        )}
    </>
  )
}
