'use client'

import { Button } from '@/components/veta/button'
import { formatCurrency } from '@/lib/utils/format'
import { parseNum } from '@/lib/cotizador/tarifas'
import type { Contrato, HitoPago } from '@/lib/data/contracts'

// Resumen del contrato emitido dentro del cotizador (valor, plan de pagos y acceso al PDF).
// Extraído tal cual de la página; sin cambios de comportamiento.
export function ContratoResumen({
  contrato,
  hitosList,
  proyectoId,
}: {
  contrato: Contrato
  hitosList: HitoPago[]
  proyectoId: string
}) {
  return (
    <>
      
        <section className="mt-6 rounded-lg border border-border-subtle bg-bg-raised p-6">
          <h3 className="font-semibold text-text-heading">Contrato · {contrato.codigoContrato}</h3>
          <p className="text-sm text-text-muted mt-1">Valor total: <span className="font-mono font-medium">{formatCurrency(parseNum(contrato.valorTotal))}</span> · Estado: {contrato.estado}</p>

          <div className="mt-3 flex items-center gap-2">
            <Button variant="primary" size="md" onClick={() => window.open(`/erp/cotizador/${proyectoId}/contrato`, '_blank')}>
              Ver PDF del Contrato
            </Button>
          </div>

          {contrato.objetoItems && (
            <div className="mt-4">
              <p className="text-xs font-semibold uppercase text-text-muted">Objeto</p>
              <p className="text-sm text-text-heading mt-1">{contrato.objetoItems}</p>
            </div>
          )}

          <div className="mt-4">
            <p className="text-xs font-semibold uppercase text-text-muted mb-2">Plan de Pagos</p>
            {hitosList.length === 0 && (
              <p className="text-xs text-text-muted italic">Sin hitos definidos.</p>
            )}
            {hitosList.map((h) => (
              <div key={h.id} className="flex items-center justify-between border-b border-border-subtle py-2 text-sm last:border-0">
                <div>
                  <span className="font-mono font-medium text-text-heading">{h.orden}.</span>
                  <span className="ml-2 text-text-heading">{h.razon}</span>
                </div>
                <span className="font-mono text-text-heading">
                  {h.tipo === 'percentage' ? `${h.montoOPorcentaje}%` : formatCurrency(parseNum(h.montoOPorcentaje))}
                </span>
              </div>
            ))}

            {hitosList.length > 0 && (
              <div className="mt-3 flex justify-between text-sm font-semibold border-t border-border-subtle pt-2">
                <span className="text-text-muted">Suma de hitos</span>
                <span className="font-mono text-text-heading">
                  {hitosList.reduce((s, h) => s + parseNum(h.montoOPorcentaje), 0)}%
                </span>
              </div>
            )}
           </div>
          </section>
    </>
  )
}
