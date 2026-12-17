'use client'

import { useMemo, useState } from 'react'
import { useParams } from 'next/navigation'
import { Badge } from '@/components/veta/badge'
import { DataTable, type DataTableColumn } from '@/components/veta/data-table'
import { Button, LinkButton } from '@/components/veta/button'
import { useComprasSnapshot, TABLAS_COMPRAS } from '@/lib/data/queries/useComprasQueries'
import { useInvalidarAlCambiarTablas } from '@/lib/data/queries/useInvalidarAlCambiarTablas'
import { comprasKeys } from '@/lib/data/queries/queryKeys'
import { CuentasBancariasProveedorModal } from '@/components/negocio/cuentas-bancarias-proveedor-modal'
import { formatCurrency } from '@/lib/utils/format'

type EstadoOrdenCompra = 'solicitada' | 'aprobada' | 'en_pago' | 'pagada' | 'recibida_verificada' | 'rechazada' | 'cancelada'
type EstadoCuentaCobro = 'emitida' | 'vinculada' | 'pagada' | 'anulada'
type EstadoObligacion = 'pendiente' | 'parcial' | 'pagado' | 'atrasada'

const ESTADOS_OC_TONE: Record<EstadoOrdenCompra, 'info' | 'warning' | 'danger' | 'neutral'> = {
  solicitada: 'info',
  aprobada: 'info',
  en_pago: 'warning',
  pagada: 'info',
  recibida_verificada: 'info',
  rechazada: 'danger',
  cancelada: 'danger',
}

const ESTADOS_CC_TONE: Record<EstadoCuentaCobro, 'info' | 'warning' | 'danger' | 'neutral'> = {
  emitida: 'warning',
  vinculada: 'warning',
  pagada: 'info',
  anulada: 'danger',
}

// D-08a (re-auditoría 2026-08-10): mismas etiquetas que compras/page.tsx, cuentas-cobro/page.tsx y
// obligaciones/page.tsx -- acá se mostraban estados crudos ("en_pago", "vinculada") y montos con
// `${...toLocaleString(..., {minimumFractionDigits: 2})}` a mano (2 decimales, inconsistente con
// formatCurrency() -- 0 decimales -- que usa el resto del ERP).
const ESTADO_OC_LABELS: Record<EstadoOrdenCompra, string> = {
  solicitada: 'Solicitada',
  aprobada: 'Aprobada',
  en_pago: 'En pago',
  pagada: 'Pagada',
  recibida_verificada: 'Recibida verificada',
  rechazada: 'Rechazada',
  cancelada: 'Cancelada',
}

const ESTADO_CC_LABELS: Record<EstadoCuentaCobro, string> = {
  emitida: 'Emitida',
  vinculada: 'Vinculada',
  pagada: 'Pagada',
  anulada: 'Anulada',
}

const ESTADO_OBLIGACION_LABELS: Record<EstadoObligacion, string> = {
  pendiente: 'Pendiente',
  parcial: 'Parcial',
  pagado: 'Pagado',
  atrasada: 'Atrasada',
}

export default function ProveedorPerfilPage() {
  const params = useParams()
  const { data: snap } = useComprasSnapshot()
  useInvalidarAlCambiarTablas(comprasKeys.snapshot, TABLAS_COMPRAS)

  const proveedorId = params.proveedorId as string
  const [cuentasModalAbierto, setCuentasModalAbierto] = useState(false)

  const proveedor = useMemo(() => snap?.proveedores.find((p) => p.id === proveedorId), [snap, proveedorId])
  const ordenesCompra = useMemo(
    () => (snap?.ordenesCompra ?? []).filter((o) => o.proveedorId === proveedorId),
    [snap, proveedorId]
  )
  const obligacionesPendientes = useMemo(
    () => (snap?.obligacionesPendientes ?? []).filter((o) => o.proveedorId === proveedorId),
    [snap, proveedorId]
  )
  const cuentasCobroProveedor = useMemo(
    () => (snap?.cuentasCobroProveedor ?? []).filter((c) => c.proveedorId === proveedorId),
    [snap, proveedorId]
  )
  // Mismo orden que la fachada anterior: principal primero, luego activas primero.
  const cuentasBancarias = useMemo(
    () => (snap?.proveedoresCuentasBancarias ?? [])
      .filter((c) => c.proveedorId === proveedorId)
      .sort((a, b) => Number(b.esPrincipal) - Number(a.esPrincipal) || Number(b.activa) - Number(a.activa)),
    [snap, proveedorId]
  )
  const bancosPorId = useMemo(() => new Map((snap?.bancos ?? []).map((b) => [b.id, b])), [snap])

  if (!proveedor) {
    return (
      <div className="mx-auto max-w-6xl px-6 py-6">
        <div className="rounded-lg border border-border-subtle bg-bg-paper p-8 text-center">
          <p className="text-text-muted mb-4">Proveedor no encontrado</p>
          <LinkButton href="/erp/proveedores" variant="ghost">Volver a Proveedores</LinkButton>
        </div>
      </div>
    )
  }

  type OrdenFila = (typeof ordenesCompra)[number]
  type CuentaCobroFila = (typeof cuentasCobroProveedor)[number]

  const columnasOC: DataTableColumn<OrdenFila>[] = [
    {
      key: 'codigo',
      header: 'Código',
      sortValue: (oc) => oc.codigoOrden,
      render: (oc) => <span className="text-text-heading">{oc.codigoOrden}</span>,
    },
    {
      key: 'monto',
      header: 'Monto',
      align: 'right',
      sortValue: (oc) => Number(oc.montoTotal) || 0,
      render: (oc) => <span className="text-right text-text-heading">{formatCurrency(oc.montoTotal)}</span>,
    },
    {
      key: 'estado',
      header: 'Estado',
      sortValue: (oc) => ESTADO_OC_LABELS[oc.estado as EstadoOrdenCompra],
      render: (oc) => (
        <Badge tone={ESTADOS_OC_TONE[oc.estado as EstadoOrdenCompra]}>
          {ESTADO_OC_LABELS[oc.estado as EstadoOrdenCompra]}
        </Badge>
      ),
    },
  ]

  const columnasCuentasCobro: DataTableColumn<CuentaCobroFila>[] = [
    {
      key: 'concepto',
      header: 'Concepto',
      sortValue: (cc) => cc.concepto,
      render: (cc) => <span className="text-text-heading">{cc.concepto}</span>,
    },
    {
      key: 'valor',
      header: 'Valor',
      align: 'right',
      sortValue: (cc) => Number(cc.valor) || 0,
      render: (cc) => <span className="text-right text-text-heading">{formatCurrency(cc.valor)}</span>,
    },
    {
      key: 'estado',
      header: 'Estado',
      sortValue: (cc) => ESTADO_CC_LABELS[cc.estado as EstadoCuentaCobro],
      render: (cc) => (
        <Badge tone={ESTADOS_CC_TONE[cc.estado as EstadoCuentaCobro]}>
          {ESTADO_CC_LABELS[cc.estado as EstadoCuentaCobro]}
        </Badge>
      ),
    },
  ]

  return (
    <div className="mx-auto max-w-6xl px-6 py-6">
      {/* Header */}
      <div className="mb-8 flex items-center justify-between gap-4">
        <div>
          <LinkButton href="/erp/proveedores" variant="ghost" size="md">← Volver</LinkButton>
          <h1 className="font-display text-3xl font-semibold text-text-heading mt-4">
            {proveedor.nombre}
          </h1>
          <p className="text-sm text-text-muted mt-2">
            Perfil de proveedor
          </p>
        </div>
      </div>

      {/* Contenido en grid */}
      <div className="grid gap-6 lg:grid-cols-3">
        {/* Columna izquierda: datos de contacto y logística */}
        <div className="space-y-6 lg:col-span-1">
          {/* Datos de contacto */}
          <div className="rounded-lg border border-border-subtle bg-bg-raised p-6">
            <h2 className="font-semibold text-text-heading mb-4">Datos de contacto</h2>
            <div className="space-y-3">
              <div>
                <p className="text-xs font-semibold uppercase text-text-muted mb-1">NIT</p>
                <p className="text-sm text-text-heading">
                  {proveedor.nit || '(no registrado)'}
                </p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase text-text-muted mb-1">Contacto</p>
                <p className="text-sm text-text-heading">{proveedor.contactoNombre || '(no registrado)'}</p>
                <p className="text-xs text-text-muted">{proveedor.contactoCargo || 'Sin cargo'}</p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase text-text-muted mb-1">Correo</p>
                <p className="text-sm text-text-heading">{proveedor.email || '(no registrado)'}</p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase text-text-muted mb-1">Teléfonos</p>
                <p className="text-sm text-text-heading">{proveedor.telefonoComercial || '(no registrado)'}</p>
                {proveedor.whatsapp && <p className="text-xs text-text-muted">WhatsApp: {proveedor.whatsapp}</p>}
                {proveedor.telefonoAlterno && <p className="text-xs text-text-muted">Alterno: {proveedor.telefonoAlterno}</p>}
              </div>
            </div>
          </div>

          {/* Datos de logística */}
          <div className="rounded-lg border border-border-subtle bg-bg-raised p-6">
            <h2 className="font-semibold text-text-heading mb-4">Logística</h2>
            <div className="space-y-3">
              <div>
                <p className="text-xs font-semibold uppercase text-text-muted mb-1">Dirección de Despacho</p>
                <p className="text-sm text-text-heading">
                  {proveedor.direccionDespacho || '(no registrada)'}
                </p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase text-text-muted mb-1">Ciudad</p>
                <p className="text-sm text-text-heading">
                  {proveedor.ciudad || '(no registrada)'}
                </p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase text-text-muted mb-1">Medio de Pago</p>
                <p className="text-sm text-text-heading">
                  {proveedor.medioPago || '(no definido)'}
                </p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase text-text-muted mb-1">Días Entrega (default)</p>
                <p className="text-sm text-text-heading">
                  {proveedor.diasEntregaDefault ? `${proveedor.diasEntregaDefault} días` : '(no definido)'}
                </p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase text-text-muted mb-1">Transportadora</p>
                <p className="text-sm text-text-heading">
                  {proveedor.transportadora || '(no registrada)'}
                </p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase text-text-muted mb-1">Tarifa Flete</p>
                <p className="text-sm text-text-heading">
                  {proveedor.tarifaFlete || '(no registrada)'}
                </p>
              </div>
            </div>
          </div>

          {/* Cuentas de consignación (2026-10-17): banco, Nequi, Daviplata, Bre-B... */}
          <div className="rounded-lg border border-border-subtle bg-bg-raised p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-semibold text-text-heading">Cuentas de consignación</h2>
              <Button variant="ghost" size="md" className="text-xs" onClick={() => setCuentasModalAbierto(true)}>
                Administrar
              </Button>
            </div>
            {cuentasBancarias.length === 0 ? (
              <p className="text-sm text-text-muted">Sin cuentas registradas</p>
            ) : (
              <div className="space-y-2">
                {cuentasBancarias.map((c) => (
                  <div key={c.id} className="rounded border border-border-subtle p-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-medium text-text-heading">{c.alias || (c.bancoId ? bancosPorId.get(c.bancoId)?.nombre : null) || c.tipo}</p>
                      {c.esPrincipal && <Badge tone="info" dot>Principal</Badge>}
                      {!c.activa && <Badge tone="danger">Inactiva</Badge>}
                    </div>
                    <p className="mt-1 font-mono text-xs text-text-muted">
                      {c.tipo === 'banco'
                        ? `${c.bancoId ? bancosPorId.get(c.bancoId)?.nombre ?? 'Banco' : 'Banco'} ${c.tipoCuenta ?? ''} · ${c.numeroCuenta ?? ''}`
                        : `${c.tipo} · ${c.llave ?? ''}`}
                    </p>
                    {c.titular && <p className="text-xs text-text-muted">{c.titular}</p>}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Columna derecha: órdenes de compra y saldos */}
        <div className="space-y-6 lg:col-span-2">
          {/* Órdenes de compra */}
          <div className="rounded-lg border border-border-subtle bg-bg-raised p-6">
            <h2 className="font-semibold text-text-heading mb-4">
              Órdenes de compra ({ordenesCompra.length})
            </h2>
            {ordenesCompra.length === 0 ? (
              <p className="text-sm text-text-muted">Sin órdenes de compra</p>
            ) : (
              <DataTable
              rows={ordenesCompra}
              columns={columnasOC}
              rowKey={(oc) => oc.id}
              density="compact"
              caption="Órdenes de compra del proveedor"
              empty="Sin órdenes de compra"
            />
            )}
          </div>

          {/* Obligaciones pendientes hacia el proveedor */}
          <div className="rounded-lg border border-border-subtle bg-bg-raised p-6">
            <h2 className="font-semibold text-text-heading mb-4">Deuda pendiente (obligaciones)</h2>
            {obligacionesPendientes.length === 0 ? (
              <p className="text-sm text-text-muted">Sin deudas pendientes</p>
            ) : (
              <div className="space-y-3">
                {obligacionesPendientes.map((oblig) => (
                  <div key={oblig.id} className="rounded border border-border-subtle p-3">
                    <div className="flex items-start justify-between gap-2 mb-2">
                      <div className="flex-1">
                        <p className="text-sm font-semibold text-text-heading">{oblig.descripcion}</p>
                        <p className="text-xs text-text-muted mt-1">
                          Vencimiento: {new Date(oblig.fechaVencimiento).toLocaleDateString('es-CO')}
                        </p>
                      </div>
                      <Badge
                        tone={
                          oblig.estado === 'pagado' ? 'info' :
                          oblig.estado === 'atrasada' ? 'danger' :
                          'warning'
                        }
                      >
                        {ESTADO_OBLIGACION_LABELS[oblig.estado]}
                      </Badge>
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2 text-xs">
                      <div>
                        <span className="text-text-muted">Monto total:</span>
                        <span className="ml-2 font-semibold text-text-heading">
                          {formatCurrency(oblig.montoTotal)}
                        </span>
                      </div>
                      <div>
                        <span className="text-text-muted">Pagado:</span>
                        <span className="ml-2 font-semibold text-text-heading">
                          {formatCurrency(oblig.montoPagado)}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Cuentas de cobro del proveedor */}
          <div className="rounded-lg border border-border-subtle bg-bg-raised p-6">
            <h2 className="font-semibold text-text-heading mb-4">Cuentas de cobro ({cuentasCobroProveedor.length})</h2>
            {cuentasCobroProveedor.length === 0 ? (
              <p className="text-sm text-text-muted">Sin cuentas de cobro</p>
            ) : (
              <DataTable
              rows={cuentasCobroProveedor}
              columns={columnasCuentasCobro}
              rowKey={(cc) => cc.id}
              density="compact"
              caption="Cuentas de cobro del proveedor"
              empty="Sin cuentas de cobro"
            />
            )}
          </div>
        </div>
      </div>

      {cuentasModalAbierto && (
        <CuentasBancariasProveedorModal
          open={true}
          proveedor={proveedor}
          onClose={() => setCuentasModalAbierto(false)}
        />
      )}
    </div>
  )
}
