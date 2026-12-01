'use client'

import { useState, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import { Badge } from '@/components/veta/badge'
import { Button } from '@/components/veta/button'
import { DataTable, type DataTableColumn } from '@/components/veta/data-table'
import { MoneyInput } from '@/components/veta/money-input'
import { Modal } from '@/components/veta/modal'
import { ProveedorFormModal } from '@/components/negocio/proveedor-form-modal'
import { useQueryClient } from '@tanstack/react-query'
import { type CuentaCobroProveedor, type EstadoCuentaCobro, type ObligacionPendiente, type OrdenCompra } from '@/lib/data'
import type { ProveedorLite } from '@/lib/data/queries/finanzas-types'
import { finanzasKeys } from '@/lib/data/queries/queryKeys'
import {
  useAdjuntarFacturaCuentaCobroMutation,
  useAnularCuentaCobroMutation,
  useCrearCuentaCobroMutation,
  useFinanzasSnapshot,
  useMarcarPagadaCuentaCobroMutation,
  useVincularOcCuentaCobroMutation,
} from '@/lib/data/queries/useFinanzasQueries'
import { usePendingGuard } from '@/lib/hooks/usePendingGuard'
import { formatCurrency } from '@/lib/utils/format'

function numDe(s: string | null | undefined): number {
  const n = Number(s)
  return Number.isFinite(n) ? n : 0
}

function formatDate(iso: string): string {
  const date = new Date(iso)
  return date.toLocaleDateString('es-CO', { year: 'numeric', month: 'short', day: 'numeric' })
}

const ESTADO_LABELS: Record<EstadoCuentaCobro, string> = {
  emitida: 'Emitida',
  vinculada: 'Vinculada',
  pagada: 'Pagada',
  anulada: 'Anulada',
}

function getEstadoBadgeTone(estado: EstadoCuentaCobro): 'neutral' | 'warning' | 'info' | 'danger' {
  switch (estado) {
    case 'vinculada': return 'info'
    case 'pagada': return 'info'
    case 'anulada': return 'danger'
    case 'emitida':
    default: return 'neutral'
  }
}

// Listas vacías estables: evitan que cada render cree un array nuevo mientras el snapshot carga.
const SIN_CUENTAS: CuentaCobroProveedor[] = []
const SIN_PROVEEDORES: ProveedorLite[] = []
const SIN_OCS: OrdenCompra[] = []
const SIN_OBLIGACIONES: ObligacionPendiente[] = []

export default function CuentasCobroPage() {
  const router = useRouter()
  const qc = useQueryClient()
  const { data: snap } = useFinanzasSnapshot()

  const cuentasRaw = snap?.cuentasCobro ?? SIN_CUENTAS
  const proveedores = snap?.proveedores ?? SIN_PROVEEDORES
  const ordenesCompra = snap?.ordenesCompra ?? SIN_OCS
  const obligaciones = snap?.obligaciones ?? SIN_OBLIGACIONES

  const { mutateAsync: crearCuentaAsync } = useCrearCuentaCobroMutation()
  const { mutateAsync: vincularOCAsync } = useVincularOcCuentaCobroMutation()
  const { mutateAsync: adjuntarFacturaAsync } = useAdjuntarFacturaCuentaCobroMutation()
  const { mutateAsync: marcarPagadaAsync } = useMarcarPagadaCuentaCobroMutation()
  const { mutateAsync: anularCuentaAsync } = useAnularCuentaCobroMutation()

  const proveedorMap = (() => {
    const m = new Map<string, ProveedorLite>()
    proveedores.forEach(p => m.set(p.id, p))
    return m
  })()

  const ocsPorProveedor = (() => {
    const m = new Map<string, OrdenCompra[]>()
    ordenesCompra.forEach(oc => {
      if (!m.has(oc.proveedorId)) m.set(oc.proveedorId, [])
      m.get(oc.proveedorId)!.push(oc)
    })
    return m
  })()

  const [filtroProveedor, setFiltroProveedor] = useState<string>('todos')
  const [filtroEstado, setFiltroEstado] = useState<EstadoCuentaCobro | 'todos'>('todos')

  const cuentasFiltradas = cuentasRaw
    .filter(c => {
      if (filtroProveedor !== 'todos' && c.proveedorId !== filtroProveedor) return false
      if (filtroEstado !== 'todos' && c.estado !== filtroEstado) return false
      return true
    })
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())

  const [mostrarCrear, setMostrarCrear] = useState(false)
  const [proveedorModalAbierto, setProveedorModalAbierto] = useState(false)
  const [cuentaAVincular, setCuentaAVincular] = useState<CuentaCobroProveedor | null>(null)
  const [cuentaAFactura, setCuentaAFactura] = useState<CuentaCobroProveedor | null>(null)
  const [urlFactura, setUrlFactura] = useState('')
  const [cuentaAAnular, setCuentaAAnular] = useState<CuentaCobroProveedor | null>(null)

  const [formCrear, setFormCrear] = useState({
    proveedorId: '',
    concepto: '',
    valor: '',
    firmaDigital: '',
    fechaEmision: new Date().toISOString().slice(0, 10),
    fechaVencimiento: '',
  })

  const tieneObligacionPagada = useCallback((cuenta: CuentaCobroProveedor): boolean => {
    // P-23 Fix: usar obligacionId específica en vez de matchear cualquier obligación del proveedor.
    if (!cuenta.obligacionId) return false
    return obligaciones.some(o => o.id === cuenta.obligacionId && o.estado === 'pagado')
  }, [obligaciones])

  const { guard: guardCrearCuenta, isPending: creandoCuenta } = usePendingGuard()

  const handleCrearCuenta = useCallback(async () => {
    const result = await crearCuentaAsync({
      proveedorId: formCrear.proveedorId,
      concepto: formCrear.concepto,
      valor: formCrear.valor,
      firmaDigital: formCrear.firmaDigital,
      fechaEmision: formCrear.fechaEmision,
      fechaVencimiento: formCrear.fechaVencimiento || null,
    })

    if (result) {
      setMostrarCrear(false)
      setFormCrear({
        proveedorId: '',
        concepto: '',
        valor: '',
        firmaDigital: '',
        fechaEmision: new Date().toISOString().slice(0, 10),
        fechaVencimiento: '',
      })
    }
  }, [formCrear, crearCuentaAsync])

  const handleVincularOC = useCallback(async (cuentaId: string, ocId: string) => {
    await vincularOCAsync({ id: cuentaId, ordenCompraId: ocId })
    setCuentaAVincular(null)
  }, [vincularOCAsync])

  const handleAdjuntarFactura = useCallback(async () => {
    if (!cuentaAFactura || !urlFactura.trim()) return
    await adjuntarFacturaAsync({ id: cuentaAFactura.id, urlDocumento: urlFactura.trim() })
    setCuentaAFactura(null)
    setUrlFactura('')
  }, [cuentaAFactura, urlFactura, adjuntarFacturaAsync])

  const handleMarcarPagada = useCallback(async (id: string) => {
    await marcarPagadaAsync(id)
  }, [marcarPagadaAsync])

  const handleAnular = useCallback(async () => {
    if (!cuentaAAnular) return
    await anularCuentaAsync(cuentaAAnular.id)
    setCuentaAAnular(null)
  }, [cuentaAAnular, anularCuentaAsync])

  const columnas: DataTableColumn<CuentaCobroProveedor>[] = [
    {
      key: 'proveedor',
      header: 'Proveedor',
      sortValue: (c) => proveedorMap.get(c.proveedorId)?.nombre ?? c.proveedorId,
      render: (c) => <span className="text-sm">{proveedorMap.get(c.proveedorId)?.nombre ?? c.proveedorId}</span>,
    },
    {
      key: 'concepto',
      header: 'Concepto',
      sortValue: (c) => c.concepto,
      render: (c) => <span className="text-text-heading">{c.concepto}</span>,
    },
    {
      key: 'valor',
      header: 'Valor',
      align: 'center',
      sortValue: (c) => numDe(c.valor),
      render: (c) => <span className="font-mono">{formatCurrency(numDe(c.valor))}</span>,
    },
    {
      key: 'estado',
      header: 'Estado',
      align: 'center',
      sortValue: (c) => ESTADO_LABELS[c.estado],
      render: (c) => (
        <Badge tone={getEstadoBadgeTone(c.estado)} dot>
          {ESTADO_LABELS[c.estado]}
        </Badge>
      ),
    },
    {
      key: 'emision',
      header: 'Emisión',
      align: 'center',
      sortValue: (c) => c.fechaEmision,
      render: (c) => <span className="text-xs font-mono text-text-muted">{formatDate(c.fechaEmision)}</span>,
    },
    {
      key: 'vencimiento',
      header: 'Vencimiento',
      align: 'center',
      sortValue: (c) => c.fechaVencimiento ?? '',
      render: (c) => <span className="text-xs font-mono text-text-muted">{c.fechaVencimiento ? formatDate(c.fechaVencimiento) : '—'}</span>,
    },
    {
      key: 'oc',
      header: 'OC',
      align: 'center',
      sortValue: (c) => c.ordenCompraId ? ordenesCompra.find(o => o.id === c.ordenCompraId)?.codigoOrden ?? '' : '',
      render: (c) => {
        const oc = c.ordenCompraId ? ordenesCompra.find(o => o.id === c.ordenCompraId) : null
        return <span className="text-xs font-mono text-text-muted">{oc ? oc.codigoOrden : '—'}</span>
      },
    },
    {
      key: 'acciones',
      header: 'Acciones',
      align: 'center',
      render: (c) => {
        const puedeMarcarPagada = c.estado === 'vinculada' && tieneObligacionPagada(c)
        return (
          <div className="flex items-center gap-1 justify-center">
            {c.estado !== 'anulada' && (
              <>
                {!c.ordenCompraId && (
                  <Button variant="ghost" size="md" className="text-xs" onClick={() => setCuentaAVincular(c)}>
                    Vincular OC
                  </Button>
                )}
                {!c.urlDocumento && (
                  <Button variant="ghost" size="md" className="text-xs" onClick={() => { setCuentaAFactura(c); setUrlFactura('') }}>
                    Factura
                  </Button>
                )}
                {puedeMarcarPagada && (
                  <Button variant="secondary" size="md" className="text-xs" onClick={() => handleMarcarPagada(c.id)}>
                    Marcar pagada
                  </Button>
                )}
                <Button variant="ghost" size="md" className="text-xs text-red-600" onClick={() => setCuentaAAnular(c)}>
                  Anular
                </Button>
              </>
            )}
          </div>
        )
      },
    },
  ]

  return (
    <div className="mx-auto max-w-5xl px-6 py-6">
      <header className="mb-8 flex items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-text-heading">Cuentas de cobro</h1>
          <p className="text-sm text-text-muted mt-1">Facturas y cuentas de cobro a proveedores</p>
        </div>
        <Button variant="ghost" size="md" onClick={() => router.back()}>
          ← Volver
        </Button>
      </header>

      <div className="mb-6 flex items-center justify-between gap-4">
        <h2 className="font-semibold text-text-heading">Cuentas de cobro</h2>
        <Button variant="primary" size="md" onClick={() => setMostrarCrear(true)}>
          + Crear cuenta de cobro
        </Button>
      </div>

      <section className="mb-6 rounded-lg border border-border-subtle bg-bg-paper p-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
          <label className="flex flex-col gap-1">
            <span className="text-xs text-text-muted">Proveedor</span>
            <select
              value={filtroProveedor}
              onChange={(e) => setFiltroProveedor(e.target.value)}
              className="rounded border border-border-subtle bg-bg-raised px-2 py-1 text-xs text-text-heading focus:border-gold-400 focus:outline-none"
            >
              <option value="todos">Todos los proveedores</option>
              {proveedores.map(p => (
                <option key={p.id} value={p.id}>{p.nombre}</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs text-text-muted">Estado</span>
            <select
              value={filtroEstado}
              onChange={(e) => setFiltroEstado(e.target.value as typeof filtroEstado)}
              className="rounded border border-border-subtle bg-bg-raised px-2 py-1 text-xs text-text-heading focus:border-gold-400 focus:outline-none"
            >
              <option value="todos">Todos los estados</option>
              {Object.entries(ESTADO_LABELS).map(([key, label]) => (
                <option key={key} value={key}>{label}</option>
              ))}
            </select>
          </label>
        </div>
      </section>

      <section className="rounded-lg border border-border-subtle bg-bg-raised overflow-hidden">
        <DataTable
          rows={cuentasFiltradas}
          columns={columnas}
          rowKey={(c) => c.id}
          density="compact"
          caption="Cuentas de cobro de proveedores"
          empty="Sin cuentas de cobro registradas."
        />
      </section>

      <Modal
        open={mostrarCrear}
        onClose={() => setMostrarCrear(false)}
        title="Crear cuenta de cobro"
      >
        <div className="space-y-3 text-sm">
          <div className="flex items-end gap-2">
            <label className="flex flex-1 flex-col gap-1">
              <span className="text-xs text-text-muted">Proveedor*</span>
              <select
                value={formCrear.proveedorId}
                onChange={(e) => setFormCrear(prev => ({ ...prev, proveedorId: e.target.value }))}
                className="rounded border border-border-subtle bg-bg-raised px-2 py-1 text-xs text-text-heading focus:border-gold-400 focus:outline-none"
              >
                <option value="">Seleccionar proveedor</option>
                {proveedores.map(p => (
                  <option key={p.id} value={p.id}>{p.nombre}</option>
                ))}
              </select>
            </label>
            <Button variant="secondary" size="md" onClick={() => setProveedorModalAbierto(true)}>
              + Nuevo
            </Button>
          </div>
          <label className="flex flex-col gap-1">
            <span className="text-xs text-text-muted">Concepto*</span>
            <input
              type="text"
              value={formCrear.concepto}
              onChange={(e) => setFormCrear(prev => ({ ...prev, concepto: e.target.value }))}
              placeholder="Ej. Materiales para cocina"
              className="rounded border border-border-subtle bg-bg-paper px-2 py-1 text-xs text-text-heading focus:border-gold-400 focus:outline-none"
            />
          </label>
          <MoneyInput
            label="Valor*"
            value={formCrear.valor}
            onChange={(v) => setFormCrear(prev => ({ ...prev, valor: v }))}
            placeholder="0"
          />
          <label className="flex flex-col gap-1">
            <span className="text-xs text-text-muted">Firma digital*</span>
            <input
              type="text"
              value={formCrear.firmaDigital}
              onChange={(e) => setFormCrear(prev => ({ ...prev, firmaDigital: e.target.value }))}
              placeholder="Firma o hash de autorización"
              className="rounded border border-border-subtle bg-bg-paper px-2 py-1 text-xs text-text-heading focus:border-gold-400 focus:outline-none"
            />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-xs text-text-muted">Fecha emisión*</span>
              <input
                type="date"
                value={formCrear.fechaEmision}
                onChange={(e) => setFormCrear(prev => ({ ...prev, fechaEmision: e.target.value }))}
                className="rounded border border-border-subtle bg-bg-paper px-2 py-1 text-xs text-text-heading focus:border-gold-400 focus:outline-none"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs text-text-muted">Fecha vencimiento</span>
              <input
                type="date"
                value={formCrear.fechaVencimiento}
                onChange={(e) => setFormCrear(prev => ({ ...prev, fechaVencimiento: e.target.value }))}
                className="rounded border border-border-subtle bg-bg-paper px-2 py-1 text-xs text-text-heading focus:border-gold-400 focus:outline-none"
              />
            </label>
          </div>
          <div className="flex gap-2 pt-2">
            <Button
              variant="primary"
              size="md"
              onClick={() => guardCrearCuenta(handleCrearCuenta)}
              disabled={creandoCuenta}
              loading={creandoCuenta}
            >
              Crear cuenta
            </Button>
            <Button variant="ghost" size="md" onClick={() => setMostrarCrear(false)}>
              Cancelar
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        open={!!cuentaAVincular}
        onClose={() => setCuentaAVincular(null)}
        title="Vincular orden de compra"
      >
        {cuentaAVincular && (
          <div className="space-y-3 text-sm">
            <p className="text-xs text-text-muted">
              Cuenta de cobro para: {proveedorMap.get(cuentaAVincular.proveedorId)?.nombre || '—'}
            </p>
            <p className="text-xs text-text-muted">
              Concepto: {cuentaAVincular.concepto}
            </p>
            <div className="space-y-2">
              <span className="text-xs text-text-muted">Órdenes de compra del mismo proveedor:</span>
              {(ocsPorProveedor.get(cuentaAVincular.proveedorId) ?? []).map((oc: OrdenCompra) => (
                <div key={oc.id} className="rounded border border-border-subtle bg-bg-paper p-2 flex items-center justify-between">
                  <div>
                    <p className="font-medium text-text-heading">{oc.codigoOrden}</p>
                    <p className="text-xs text-text-muted">
                      {formatCurrency(numDe(oc.montoTotal))} · {formatDate(oc.createdAt)}
                    </p>
                  </div>
                  <Button
                    variant="secondary"
                    size="md"
                    onClick={() => handleVincularOC(cuentaAVincular.id, oc.id)}
                  >
                    Vincular
                  </Button>
                </div>
              ))}
            </div>
            <div className="flex justify-end pt-2">
              <Button variant="ghost" size="md" onClick={() => setCuentaAVincular(null)}>
                Cancelar
              </Button>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={!!cuentaAFactura}
        onClose={() => setCuentaAFactura(null)}
        title="Adjuntar factura electrónica"
      >
        {cuentaAFactura && (
          <div className="space-y-3 text-sm">
            <p className="text-xs text-text-muted">
              La factura se recibe por correo o la emite el contador en Aliado. Pegue la URL del documento.
            </p>
            <label className="flex flex-col gap-1">
              <span className="text-xs text-text-muted">URL del documento*</span>
              <input
                type="url"
                value={urlFactura}
                onChange={(e) => setUrlFactura(e.target.value)}
                placeholder="https://..."
                className="rounded border border-border-subtle bg-bg-paper px-2 py-1 text-xs text-text-heading focus:border-gold-400 focus:outline-none"
              />
            </label>
            <div className="flex gap-2 pt-2">
              <Button variant="primary" size="md" onClick={handleAdjuntarFactura} disabled={!urlFactura.trim()}>
                Adjuntar
              </Button>
              <Button variant="ghost" size="md" onClick={() => setCuentaAFactura(null)}>
                Cancelar
              </Button>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={!!cuentaAAnular}
        onClose={() => setCuentaAAnular(null)}
        title="Anular cuenta de cobro"
      >
        {cuentaAAnular && (
          <div className="space-y-3 text-sm">
            <p className="text-xs text-text-muted">
              ¿Anular la cuenta de cobro &quot;{cuentaAAnular.concepto}&quot; por {formatCurrency(numDe(cuentaAAnular.valor))}? Esta acción no se puede deshacer.
            </p>
            <div className="flex gap-2 pt-2">
              <Button variant="destructive" size="md" onClick={handleAnular}>
                Anular
              </Button>
              <Button variant="ghost" size="md" onClick={() => setCuentaAAnular(null)}>
                Cancelar
              </Button>
            </div>
          </div>
        )}
      </Modal>

      <ProveedorFormModal
        open={proveedorModalAbierto}
        onClose={() => setProveedorModalAbierto(false)}
        onSaved={(proveedor) => {
          // ProveedorFormModal sigue escribiendo por DataStore: el proveedor nuevo no llega al
          // snapshot TanStack hasta invalidarlo, si no no aparece en el selector.
          void qc.invalidateQueries({ queryKey: finanzasKeys.all })
          setFormCrear(prev => ({ ...prev, proveedorId: proveedor.id }))
        }}
      />
    </div>
  )
}
