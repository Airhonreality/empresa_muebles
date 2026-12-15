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
}

// Costos operativos e imprevistos: UN solo punto de edición (el popover de BotonCostosOperativos,
// en la fila de acciones del encabezado). La columna de inversión solo los muestra (F3, O5).
// Descuento y ajuste siguen editables en la columna: no tienen acceso propio en el encabezado.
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
        className="min-h-11 min-w-11 px-2.5 whitespace-nowrap"
        onClick={alternar}
        aria-expanded={abierto}
        aria-haspopup="dialog"
        aria-label="Costos operativos"
        title="Costos operativos e imprevistos"
      >
        <Calculator className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span className="hidden sm:inline">Costos operativos</span>
      </Button>
      {abierto && (
        <div
          role="dialog"
          aria-label="Costos operativos"
          className="absolute right-0 top-full z-20 mt-1 w-72 max-w-[calc(100vw-2rem)] space-y-3 rounded-md border border-border-subtle bg-bg-raised p-3 shadow-md"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-text-muted shrink-0">Costos operativos</span>
            <MoneyInput
              value={borradorCostos}
              onChange={setBorradorCostos}
              className="w-36 [&_input]:text-base sm:[&_input]:text-sm"
              aria-label="Costos operativos"
            />
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-text-muted shrink-0">Imprevistos de instalación</span>
            <MoneyInput
              value={borradorImprevistos}
              onChange={setBorradorImprevistos}
              className="w-36 [&_input]:text-base sm:[&_input]:text-sm"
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

function FilaCifra({ etiqueta, valor, clase = '' }: { etiqueta: string; valor: string; clase?: string }) {
  return (
    <div className={`flex items-center justify-between gap-3 ${clase}`}>
      <span className="text-text-muted">{etiqueta}</span>
      <span className="font-mono tabular-nums text-text-heading">{valor}</span>
    </div>
  )
}

// Columna lateral de inversión (F3 / rediseño de layout): ÚNICO resumen de costos del cotizador.
// Materiales, mano de obra con desglose, costos operativos, imprevistos (solo lectura),
// descuento y ajuste (editables), subtotal, IVA y total. Se usa en la columna sticky de escritorio
// y dentro de la hoja de móvil (mismo componente, sin duplicar lógica).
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
  const idTitulo = useId()
  const costosOperativos = Number(aDigitos(proyecto.costosOperativos)) || 0
  const imprevistos = Number(aDigitos(proyecto.imprevistosInstalacion)) || 0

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

      {/* Solo lectura: el valor se edita desde "Costos operativos" en el encabezado. */}
      <div className="flex items-center justify-between gap-3 pl-3 text-xs">
        <span className="text-text-muted">
          Imprevistos de instalación
          <span className="block text-[11px] text-text-muted/80">Se edita en Costos operativos</span>
        </span>
        <span className="font-mono tabular-nums text-text-muted">{formatCurrency(imprevistos)}</span>
      </div>

      <div className="flex items-center justify-between gap-3">
        <span className="text-text-muted">Descuento</span>
        <MoneyInput
          value={aDigitos(proyecto.descuentoComercial)}
          onChange={(v) => store.proyectos.actualizarParametrosFinancieros(proyecto.id, { descuentoComercial: v || '0' })}
          className="w-36 [&_input]:text-base sm:[&_input]:text-sm"
          aria-label="Descuento comercial"
        />
      </div>

      <div className="flex items-center justify-between gap-3">
        <span className="text-text-muted">Ajuste</span>
        <MoneyInput
          value={aDigitos(proyecto.ajusteArbitrario)}
          onChange={(v) => store.proyectos.actualizarParametrosFinancieros(proyecto.id, { ajusteArbitrario: v || '0' })}
          className="w-36 [&_input]:text-base sm:[&_input]:text-sm"
          aria-label="Ajuste arbitrario"
        />
      </div>

      <hr className="border-border-subtle" />

      <FilaCifra etiqueta="Subtotal" valor={formatCurrency(subtotal)} />
      {iva > 0 && <FilaCifra etiqueta={`IVA (${proyecto.porcentajeIva}%)`} valor={formatCurrency(iva)} />}

      <div className="border-l-2 border-gold-400 pl-3 pt-1">
        <span className="block text-xs font-medium text-text-muted">Inversión total</span>
        <span className="block font-mono tabular-nums text-2xl font-semibold text-brand">{formatCurrency(total)}</span>
      </div>
    </section>
  )
}
