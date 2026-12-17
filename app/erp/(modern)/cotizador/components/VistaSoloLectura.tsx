'use client'

import { useRouter } from 'next/navigation'
import { Badge } from '@/components/veta/badge'
import { Button } from '@/components/veta/button'
import { EntityHeader } from '@/components/veta/entity-header'

import { type EspacioVariante } from '@/lib/data'
import { type CotizadorCompatStore } from '@/lib/data/queries/cotizador-compat'
import { parseNum, type TarifasConErrores } from '@/lib/cotizador/tarifas'
import { formatCurrency } from '@/lib/utils/format'

/**
 * P-03 — Detalle de cotización, solo lectura (disenio_p03_detalle_solo_lectura.md).
 * Misma ruta y mismos datos que P-04 (CotizadorPage) — todos los totales se
 * pasan ya calculados desde ahí para garantizar que coinciden exactamente con
 * el editor (CA-11), en vez de recalcularlos acá y arriesgar que diverjan.
 */
export function VistaSoloLectura({
  proyecto,
  cliente,
  espaciosActivos,
  store,
  contrato,
  hitosList,
  tarifas,
  materialesTotal,
  moDev,
  moEns,
  moInst,
  moTotal,
  costosOperativos,
  imprevistos,
  descuento,
  ajuste,
  subtotal,
  iva,
  total,
}: {
  proyecto: NonNullable<ReturnType<CotizadorCompatStore['proyectos']['obtenerPorId']>>
  cliente: ReturnType<CotizadorCompatStore['clientes']['obtenerPorId']>
  espaciosActivos: EspacioVariante[]
  store: CotizadorCompatStore
  contrato: ReturnType<CotizadorCompatStore['contratos']['porProyecto']>
  hitosList: ReturnType<CotizadorCompatStore['hitos']['porContrato']>
  tarifas: TarifasConErrores
  materialesTotal: number
  moDev: number
  moEns: number
  moInst: number
  moTotal: number
  costosOperativos: number
  imprevistos: number
  descuento: number
  ajuste: number
  subtotal: number
  iva: number
  total: number
}) {
  const router = useRouter()
  const puedeEditar = ['activa', 'enviada', 'en_contrato'].includes(proyecto.estado)

  return (
    <div className="mx-auto max-w-5xl px-6 py-6">
      <div className="mb-4 rounded border border-gold-300 bg-gold-100/40 px-3 py-1.5 text-xs text-text-muted">
        Cotizador — Solo Lectura
      </div>

      {/* HeaderProyectoDisplay */}
      <div className="mb-6 rounded-lg border border-border-subtle bg-bg-raised p-5">
        <EntityHeader
          variant="stacked"
          className=""
          titulo={proyecto.nombreProyecto}
          subtitulo={
            <>
              {cliente && (
                <p>{cliente.nombre} · {cliente.telefono ?? 's/tel'} · {cliente.email ?? 's/email'}</p>
              )}
              {proyecto.direccionObra && <p className="text-xs mt-1">{proyecto.direccionObra}</p>}
            </>
          }
          badges={
            <>
              <Badge tone={proyecto.estado === 'activa' ? 'info' : proyecto.estado === 'produccion' ? 'danger' : 'warning'} dot>
                {proyecto.estado}
              </Badge>
              <Badge tone="neutral">{proyecto.tipoProyecto}</Badge>
            </>
          }
        />
        <div className="mt-3 grid grid-cols-2 gap-2 text-xs text-text-muted sm:grid-cols-4">
          <span>Costos operativos: {formatCurrency(costosOperativos)}</span>
          <span>Imprevistos: {formatCurrency(imprevistos)}</span>
          <span className={descuento > 0 ? 'text-red-600' : ''}>Descuento: {formatCurrency(descuento)}</span>
          <span>IVA: {proyecto.aplicaIva ? `Sí (${proyecto.porcentajeIva}%)` : 'No'}</span>
          <span>Garantía: {proyecto.garantiaAnios} años</span>
        </div>
      </div>

      {/* EspacioCardReadOnly + ItemRowDisplay */}
      <section className="mb-6 space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-text-muted">Espacios</h2>
        {espaciosActivos.map((esp) => {
          const items = store.items.porVariante(esp.id)
          const contractuales = items.filter((it) => !it.esReferencial)
          const referenciales = items.filter((it) => it.esReferencial)
          return (
            <div key={esp.id} className="rounded-lg border border-border-subtle bg-bg-raised p-4">
              <div className="flex items-center gap-2 mb-2">
                <span className="font-medium text-text-heading">{esp.nombreEspacio}</span>
                <Badge tone="neutral">{esp.nombreVariante}</Badge>
              </div>
              {contractuales.map((item) => (
                <div key={item.id} className="flex justify-between text-sm border-b border-border-subtle/50 py-1 last:border-0">
                  <span className="text-text-heading">{item.nombrePersonalizado ?? 'Ítem'} · {item.cantidad}</span>
                  <span className="font-mono text-text-muted">{formatCurrency(parseNum(item.precioUnitario))} → {formatCurrency(parseNum(item.totalLinea))}</span>
                </div>
              ))}
              {referenciales.length > 0 && (
                <div className="mt-2 border-t border-dashed border-gold-300 pt-2">
                  <p className="text-[11px] font-semibold uppercase text-gold-700 mb-1">Presupuesto adicional (referencial)</p>
                  {referenciales.map((item) => (
                    <div key={item.id} className="flex items-center justify-between text-xs text-text-muted py-0.5">
                      <span className="flex items-center gap-1.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-gold-500" />
                        {item.nombrePersonalizado ?? 'Ítem'}
                      </span>
                      <span className="font-mono">{formatCurrency(parseNum(item.totalLinea))}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )
        })}
      </section>

      {/* ManoObraDisplay */}
      <section className="mb-6 rounded-lg border border-border-subtle bg-bg-raised p-4">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-text-muted mb-3">Mano de Obra</h2>
        <div className="grid gap-2 text-sm sm:grid-cols-3">
          <p>Desarrollo técnico — Tarifa: {formatCurrency(tarifas.tarifaDev)}/jornada — {formatCurrency(moDev)}</p>
          <p>Ensamblaje taller — Tarifa: {formatCurrency(tarifas.tarifaAssembly)}/jornada — {formatCurrency(moEns)}</p>
          <p>Instalación obra — Tarifa: {formatCurrency(tarifas.tarifaInstall)}/jornada — {formatCurrency(moInst)}</p>
        </div>
        {tarifas.errores.map((e) => (
          <p key={e} role="alert" className="mt-2 text-sm text-error-text">{e}</p>
        ))}
        <p className="mt-2 text-sm font-semibold text-text-heading">Subtotal MO: {formatCurrency(moTotal)}</p>
      </section>

      {/* ResumenTotals */}
      <section className="mb-6 rounded-lg border border-border-subtle bg-bg-paper p-6">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-text-muted mb-4">Resumen de Cotización</h2>
        <div className="space-y-1 text-sm">
          <div className="flex justify-between"><span className="text-text-muted">Materiales</span><span className="font-mono">{formatCurrency(materialesTotal)}</span></div>
          <div className="flex justify-between"><span className="text-text-muted">Mano de Obra</span><span className="font-mono">{formatCurrency(moTotal)}</span></div>
          {ajuste !== 0 && <div className="flex justify-between"><span className="text-text-muted">Ajuste</span><span className="font-mono">{formatCurrency(ajuste)}</span></div>}
          <hr className="border-border-subtle" />
          <div className="flex justify-between font-semibold"><span>Subtotal</span><span className="font-mono">{formatCurrency(subtotal)}</span></div>
          {iva > 0 && <div className="flex justify-between"><span className="text-text-muted">IVA</span><span className="font-mono">{formatCurrency(iva)}</span></div>}
          <div className="flex justify-between text-lg font-semibold"><span>Total</span><span className="font-mono text-brand">{formatCurrency(total)}</span></div>
        </div>
      </section>

      {/* ContratoDisplay */}
      <section className="mb-6 rounded-lg border border-border-subtle bg-bg-raised p-6">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-text-muted mb-3">Contrato</h2>
        {contrato ? (
          <>
            <p className="text-sm text-text-heading">{contrato.codigoContrato} · {formatCurrency(parseNum(contrato.valorTotal))} · {contrato.estado}</p>
            {hitosList.length > 0 && (
              <div className="mt-3 space-y-1">
                {hitosList.map((h) => (
                  <div key={h.id} className="flex justify-between text-sm border-b border-border-subtle/50 py-1 last:border-0">
                    <span>{h.orden}. {h.razon}</span>
                    <span className="font-mono">{h.tipo === 'percentage' ? `${h.montoOPorcentaje}%` : formatCurrency(parseNum(h.montoOPorcentaje))}</span>
                  </div>
                ))}
              </div>
            )}
            {contrato && (
              <div className="mt-4">
                <Button variant="ghost" size="md" onClick={() => window.open(`/erp/cotizador/${proyecto.id}/contrato`, '_blank')}>
                  Ver PDF
                </Button>
              </div>
            )}
          </>
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-text-muted italic">Sin contrato generado</p>
            {puedeEditar && (
              <Button variant="primary" size="md" onClick={() => router.push(`/erp/cotizador/${proyecto.id}`)}>
                Generar Contrato
              </Button>
            )}
          </div>
        )}
      </section>

      {/* FooterAcciones */}
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="md" onClick={() => router.push('/erp/cotizador')}>
          ← Volver al cotizador
        </Button>
        {puedeEditar && (
          <Button variant="primary" size="md" onClick={() => router.push(`/erp/cotizador/${proyecto.id}`)}>
            Abrir Editor
          </Button>
        )}
      </div>
    </div>
  )
}
