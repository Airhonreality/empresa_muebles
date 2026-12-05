'use client'

import { useState } from 'react'
import { MoneyInput } from '@/components/veta/money-input'
import { formatCurrency } from '@/lib/utils/format'
import { useCotizadorCompat } from '@/lib/data/queries/cotizador-compat'
import { aDigitos } from '@/lib/cotizador/tarifas'

// Barra de resumen financiero del cotizador (fila de Total/Subtotal + Costos Operativos + desglose
// colapsable). Extraída tal cual de la página; el toggle del desglose vive aquí porque nadie más lo usa.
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
  return (
    <>
        {/* Resumen financiero — Costos Operativos siempre visible (pedido explícito de Javier);
            el resto del desglose (materiales, MO por categoría, imprevistos, descuento, ajuste,
            IVA) se abre con el toggle, sin bloquear permanentemente espacio de pantalla. */}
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
          <div className="ml-auto flex flex-col sm:flex-row sm:items-center gap-1.5 w-full sm:w-auto">
            <span className="text-xs text-text-muted">Costos Op.</span>
            <MoneyInput
              value={aDigitos(proyecto.costosOperativos)}
              onChange={(v) => store.proyectos.actualizarParametrosFinancieros(proyecto.id, { costosOperativos: v || '0' })}
              className="w-full sm:w-40"
              aria-label="Costos operativos"
            />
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
                  <span className="text-text-muted shrink-0">Imprevistos</span>
                  <MoneyInput
                    value={aDigitos(proyecto.imprevistosInstalacion)}
                    onChange={(v) => store.proyectos.actualizarParametrosFinancieros(proyecto.id, { imprevistosInstalacion: v || '0' })}
                    className="w-32"
                    aria-label="Imprevistos de instalación"
                  />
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
