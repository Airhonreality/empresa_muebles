'use client'

import { useEffect, useId, useRef, useState } from 'react'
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
  descuentoComercial: string
  ajusteArbitrario: string
}

type Borradores = {
  costosOperativos: string
  imprevistosInstalacion: string
  descuentoComercial: string
  ajusteArbitrario: string
}

// Costos e imprevistos: UN solo punto de edición de los parámetros de costo del cotizador
// (costos operativos, imprevistos de instalación, descuento comercial y ajuste). Vive en la
// fila de acciones del encabezado. La columna de inversión solo los lee.
export function BotonCostosOperativos({ proyecto, className = '' }: { proyecto: ProyectoCostos; className?: string }) {
  const { store } = useCotizadorCompat()
  const { mostrarError } = useToast()
  const [abierto, setAbierto] = useState(false)
  const [borradores, setBorradores] = useState<Borradores>({
    costosOperativos: '',
    imprevistosInstalacion: '',
    descuentoComercial: '',
    ajusteArbitrario: '',
  })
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
      setBorradores({
        costosOperativos: aDigitos(proyecto.costosOperativos),
        imprevistosInstalacion: aDigitos(proyecto.imprevistosInstalacion),
        descuentoComercial: aDigitos(proyecto.descuentoComercial),
        ajusteArbitrario: aDigitos(proyecto.ajusteArbitrario),
      })
    }
    setAbierto((v) => !v)
  }

  const guardar = () => {
    // Misma escritura parcial (PATCH) que usaba la barra: pasa por la función de la entidad.
    store.proyectos
      .actualizarParametrosFinancieros(proyecto.id, {
        costosOperativos: borradores.costosOperativos || '0',
        imprevistosInstalacion: borradores.imprevistosInstalacion || '0',
        descuentoComercial: borradores.descuentoComercial || '0',
        ajusteArbitrario: borradores.ajusteArbitrario || '0',
      })
      .catch((err) => {
        mostrarError(err instanceof Error ? err.message : 'No se pudieron guardar los costos. Revisa tu conexión e intenta de nuevo.')
      })
    setAbierto(false)
  }

  const campo = (clave: keyof Borradores, etiqueta: string) => (
    <div className="flex items-center justify-between gap-2">
      <span className="text-xs text-text-muted shrink-0">{etiqueta}</span>
      <MoneyInput
        value={borradores[clave]}
        onChange={(v) => setBorradores((prev) => ({ ...prev, [clave]: v }))}
        className="w-36 [&_input]:text-base sm:[&_input]:text-sm"
        aria-label={etiqueta}
      />
    </div>
  )

  return (
    <div ref={wrapRef} className={`relative shrink-0 ${className}`}>
      <Button
        type="button"
        variant="secondary"
        size="md"
        className="min-h-11 min-w-11 px-2.5 whitespace-nowrap"
        onClick={alternar}
        aria-expanded={abierto}
        aria-haspopup="dialog"
        aria-label="Costos e imprevistos"
        title="Costos e imprevistos"
      >
        <Calculator className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span className="sm:hidden">Costos</span>
        <span className="hidden sm:inline">Costos e imprevistos</span>
      </Button>
      {abierto && (
        <div
          role="dialog"
          aria-label="Costos e imprevistos"
          className="absolute right-0 top-full z-20 mt-1 w-80 max-w-[calc(100vw-2rem)] space-y-3 rounded-md border border-border-subtle bg-bg-raised p-3 shadow-md"
        >
          {campo('costosOperativos', 'Costos operativos')}
          {campo('imprevistosInstalacion', 'Imprevistos de instalación')}
          {campo('descuentoComercial', 'Descuento comercial')}
          {campo('ajusteArbitrario', 'Ajuste')}
          <p className="text-xs text-text-muted">
            Ajuste: monto que se suma al subtotal. Para restar, usa Descuento comercial.
          </p>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" size="md" onClick={() => setAbierto(false)}>
              Cancelar
            </Button>
            <Button type="button" variant="primary" size="md" onClick={guardar}>
              Guardar
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}

function FilaCifra({ etiqueta, valor, clase = '' }: { etiqueta: string; valor: string; clase?: string }) {
  return (
    <div className={`flex items-center justify-between gap-3 ${clase}`}>
      <span className="text-text-muted">{etiqueta}</span>
      <span className="font-mono tabular-nums text-text-heading">{valor}</span>
    </div>
  )
}

// Columna lateral de inversión (solo lectura). Materiales, mano de obra con desglose,
// costos operativos, subtotal, IVA y total. Descuento, ajuste e imprevistos se editan en
// "Costos e imprevistos" (encabezado). Se usa en la columna sticky (xl+) y dentro de la hoja
// de inversión (menor de xl). Mismo componente, sin duplicar lógica.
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
  proyecto: { costosOperativos: string; porcentajeIva: string; id: string }
  materialesTotal: number
  moTotal: number
  moDev: number
  moEns: number
  moInst: number
  subtotal: number
  iva: number
  total: number
}) {
  const idTitulo = useId()
  const costosOperativos = Number(aDigitos(proyecto.costosOperativos)) || 0

  return (
    <section
      aria-labelledby={idTitulo}
      className="rounded-lg border border-border-subtle bg-bg-raised p-4 shadow-sm text-sm space-y-3"
    >
      <h2 id={idTitulo} className="text-xs font-semibold uppercase tracking-wide text-text-muted">
        Inversión
      </h2>

      <FilaCifra etiqueta="Materiales" valor={formatCurrency(materialesTotal)} />

      <div className="space-y-1">
        <FilaCifra etiqueta="Mano de obra" valor={formatCurrency(moTotal)} />
        <div className="pl-3 space-y-0.5 text-xs">
          <FilaCifra etiqueta="Desarrollo técnico" valor={formatCurrency(moDev)} />
          <FilaCifra etiqueta="Ensamblaje taller" valor={formatCurrency(moEns)} />
          <FilaCifra etiqueta="Instalación obra" valor={formatCurrency(moInst)} />
        </div>
      </div>

      <FilaCifra etiqueta="Costos operativos" valor={formatCurrency(costosOperativos)} />

      <hr className="border-border-subtle" />

      <FilaCifra etiqueta="Subtotal" valor={formatCurrency(subtotal)} />
      {iva > 0 && <FilaCifra etiqueta={`IVA (${proyecto.porcentajeIva}%)`} valor={formatCurrency(iva)} />}

      <div className="border-l-2 border-gold-400 pl-3 pt-1">
        <span className="block text-xs font-medium text-text-muted">Total del proyecto</span>
        <span className="block font-mono tabular-nums text-2xl font-semibold text-brand">{formatCurrency(total)}</span>
      </div>
    </section>
  )
}
