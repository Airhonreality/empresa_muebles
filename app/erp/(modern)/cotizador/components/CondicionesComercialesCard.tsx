'use client'

// Tarjeta "Condiciones comerciales" del cotizador: garantía, días de entrega, abonos y textos de garantía
// que la propuesta pública y el contrato van a mostrar. Escribe SOLO por guardarCondicionesComercialesAction
// (valida y guarda el bloque completo). Lo que se deja vacío hereda del contrato y de los parámetros.
import { useEffect, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/veta/button'
import { InputField } from '@/components/veta/input-field'
import { cotizadorKeys } from '@/lib/data/queries/queryKeys'
import {
  guardarCondicionesComercialesAction,
  obtenerParametrosCondicionesAction,
} from '@/lib/data/actions/condiciones-comerciales'
import {
  DEFAULTS_PARAMETROS_CONDICIONES,
  PLAN_PAGO_DEFAULT,
  validarAbonosCondiciones,
  type CondicionesComercialesProyecto,
  type ParametrosCondiciones,
} from '@/lib/propuesta/condiciones-comerciales'
import type { Proyecto } from '@/lib/data/contracts'

interface FilaAbono {
  razon: string
  porcentaje: string
}

const CLASES_AREA =
  'w-full min-h-[88px] rounded-sm border border-border-subtle bg-bg-paper px-3 py-2 text-base text-text-primary outline-none focus:border-brand'

function filasDesde(cc: CondicionesComercialesProyecto | null | undefined): FilaAbono[] {
  return (cc?.abonos ?? []).map((a) => ({ razon: a.razon, porcentaje: String(a.porcentaje) }))
}

export function CondicionesComercialesCard({ proyecto }: { proyecto: Proyecto }) {
  const queryClient = useQueryClient()
  const cc = proyecto.condicionesComerciales ?? null

  const [garantia, setGarantia] = useState(cc?.garantiaAnios?.toString() ?? '')
  const [dias, setDias] = useState(cc?.diasEntrega?.toString() ?? '')
  const [abonos, setAbonos] = useState<FilaAbono[]>(() => filasDesde(cc))
  const [textoModular, setTextoModular] = useState(cc?.textoGarantiaModular ?? '')
  const [textoHerrajes, setTextoHerrajes] = useState(cc?.textoGarantiaHerrajes ?? '')
  const [defaults, setDefaults] = useState<ParametrosCondiciones>({})
  const [guardando, setGuardando] = useState(false)
  const [mensaje, setMensaje] = useState<{ tipo: 'ok' | 'error'; texto: string } | null>(null)

  useEffect(() => {
    let vigente = true
    obtenerParametrosCondicionesAction()
      .then((p) => { if (vigente) setDefaults(p) })
      .catch(() => { /* sin parámetros se muestran los valores de respaldo */ })
    return () => { vigente = false }
  }, [])

  const valorAbono = (fila: FilaAbono) => Number(fila.porcentaje.replace(',', '.'))
  const sumaAbonos = abonos.reduce((acc, f) => acc + (Number.isFinite(valorAbono(f)) ? valorAbono(f) : 0), 0)
  const sumaOk = abonos.length === 0 || Math.round(sumaAbonos * 100) === 10000

  const herenciaAbonos = (defaults.abonos ?? PLAN_PAGO_DEFAULT.map((h) => ({ razon: h.razon, porcentaje: Number(h.montoOPorcentaje) })))
  const garantiaHereda = DEFAULTS_PARAMETROS_CONDICIONES.garantiaAnios

  async function guardar(entrada: Parameters<typeof guardarCondicionesComercialesAction>[1]) {
    setGuardando(true)
    setMensaje(null)
    try {
      await guardarCondicionesComercialesAction(proyecto.id, entrada)
      await queryClient.invalidateQueries({ queryKey: cotizadorKeys.detalle(proyecto.id) })
      setMensaje({ tipo: 'ok', texto: 'Condiciones guardadas. Las próximas versiones publicadas usarán estos valores.' })
    } catch (e) {
      setMensaje({ tipo: 'error', texto: e instanceof Error ? e.message : 'No se pudieron guardar las condiciones.' })
    } finally {
      setGuardando(false)
    }
  }

  function enviar() {
    const g = garantia.trim() === '' ? null : Number(garantia)
    if (g !== null && (!Number.isInteger(g) || g < 1 || g > 10)) {
      setMensaje({ tipo: 'error', texto: 'La garantía debe ser un número entero de años entre 1 y 10.' })
      return
    }
    const d = dias.trim() === '' ? null : Number(dias)
    if (d !== null && (!Number.isInteger(d) || d < 1 || d > 365)) {
      setMensaje({ tipo: 'error', texto: 'Los días de entrega deben ser un entero entre 1 y 365.' })
      return
    }
    let abonosEntrada: { razon: string; porcentaje: number }[] | null = null
    if (abonos.length > 0) {
      const crudos = abonos.map((f) => ({ razon: f.razon, porcentaje: valorAbono(f) }))
      const validacion = validarAbonosCondiciones(crudos)
      if (!validacion.ok) {
        setMensaje({ tipo: 'error', texto: validacion.error })
        return
      }
      abonosEntrada = validacion.abonos
    }
    void guardar({
      garantiaAnios: g,
      diasEntrega: d,
      abonos: abonosEntrada,
      textoGarantiaModular: textoModular.trim() === '' ? null : textoModular,
      textoGarantiaHerrajes: textoHerrajes.trim() === '' ? null : textoHerrajes,
    })
  }

  function restablecer() {
    setGarantia('')
    setDias('')
    setAbonos([])
    setTextoModular('')
    setTextoHerrajes('')
    void guardar({ garantiaAnios: null, diasEntrega: null, abonos: null, textoGarantiaModular: null, textoGarantiaHerrajes: null })
  }

  return (
    <section className="mt-6 rounded-lg border border-border-subtle bg-bg-raised p-6" aria-labelledby="condiciones-comerciales-titulo">
      <h3 id="condiciones-comerciales-titulo" className="font-semibold text-text-heading">Condiciones comerciales</h3>
      <p className="mt-1 text-sm text-text-muted">
        Lo que se deja vacío hereda del contrato y de los parámetros del negocio. Se congela al publicar una versión.
      </p>

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <InputField
          label="Garantía (años)"
          type="number"
          inputMode="numeric"
          min={1}
          max={10}
          value={garantia}
          placeholder={String(defaults.garantiaAnios ?? garantiaHereda)}
          onChange={(e) => setGarantia(e.target.value)}
        />
        <InputField
          label="Días de entrega"
          type="number"
          inputMode="numeric"
          min={1}
          max={365}
          value={dias}
          placeholder={String(defaults.diasEntrega ?? DEFAULTS_PARAMETROS_CONDICIONES.diasEntrega)}
          onChange={(e) => setDias(e.target.value)}
        />
      </div>

      <div className="mt-5">
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-text-muted">Abonos</p>
          <span className={`font-mono text-xs ${sumaOk ? 'text-text-muted' : 'text-error-text'}`}>
            Suma: {Number.isFinite(sumaAbonos) ? Math.round(sumaAbonos * 100) / 100 : 0}% {abonos.length > 0 && !sumaOk ? '(debe dar 100%)' : ''}
          </span>
        </div>
        {abonos.length === 0 && (
          <p className="mt-2 text-sm text-text-muted">
            Sin abonos propios: se usan los del contrato o los por defecto ({herenciaAbonos.map((a) => `${a.porcentaje}%`).join(' / ')}).
          </p>
        )}
        <div className="mt-2 flex flex-col gap-3">
          {abonos.map((fila, i) => (
            <div key={i} className="grid grid-cols-1 items-end gap-2 sm:grid-cols-[1fr_7rem_auto]">
              <InputField
                label={`Razón ${i + 1}`}
                value={fila.razon}
                maxLength={120}
                onChange={(e) => setAbonos((prev) => prev.map((f, j) => (j === i ? { ...f, razon: e.target.value } : f)))}
              />
              <InputField
                label="%"
                type="number"
                inputMode="decimal"
                min={0}
                max={100}
                step="0.01"
                value={fila.porcentaje}
                onChange={(e) => setAbonos((prev) => prev.map((f, j) => (j === i ? { ...f, porcentaje: e.target.value } : f)))}
              />
              <Button
                variant="ghost"
                size="md"
                aria-label={`Quitar abono ${i + 1}`}
                onClick={() => setAbonos((prev) => prev.filter((_, j) => j !== i))}
              >
                Quitar
              </Button>
            </div>
          ))}
        </div>
        <div className="mt-2 flex flex-wrap gap-2">
          <Button
            variant="secondary"
            size="md"
            onClick={() => setAbonos((prev) => [...prev, { razon: '', porcentaje: '' }])}
            disabled={abonos.length >= 10}
          >
            Agregar abono
          </Button>
          {abonos.length > 0 && (
            <Button variant="ghost" size="md" onClick={() => setAbonos([])}>
              Usar abonos del contrato
            </Button>
          )}
        </div>
      </div>

      <div className="mt-5 grid gap-4">
        <div className="flex flex-col gap-2">
          <label htmlFor="cc-texto-modular" className="text-sm font-medium text-text-muted">Texto de garantía modular</label>
          <textarea
            id="cc-texto-modular"
            className={CLASES_AREA}
            value={textoModular}
            maxLength={1000}
            placeholder={defaults.textoGarantiaModular ?? DEFAULTS_PARAMETROS_CONDICIONES.textoGarantiaModular}
            onChange={(e) => setTextoModular(e.target.value)}
          />
          <p className="text-xs text-text-muted">Use {'{anios}'} para que se escriba la garantía (por ejemplo, &quot;tres años&quot;).</p>
        </div>
        <div className="flex flex-col gap-2">
          <label htmlFor="cc-texto-herrajes" className="text-sm font-medium text-text-muted">Texto de garantía de herrajes</label>
          <textarea
            id="cc-texto-herrajes"
            className={CLASES_AREA}
            value={textoHerrajes}
            maxLength={1000}
            placeholder={defaults.textoGarantiaHerrajes ?? DEFAULTS_PARAMETROS_CONDICIONES.textoGarantiaHerrajes}
            onChange={(e) => setTextoHerrajes(e.target.value)}
          />
        </div>
      </div>

      {mensaje && (
        <p role={mensaje.tipo === 'error' ? 'alert' : 'status'} className={`mt-4 text-sm ${mensaje.tipo === 'error' ? 'text-error-text' : 'text-text-muted'}`}>
          {mensaje.texto}
        </p>
      )}

      <div className="mt-5 flex flex-wrap gap-2">
        <Button variant="primary" size="md" onClick={enviar} disabled={guardando || !sumaOk}>
          {guardando ? 'Guardando…' : 'Guardar condiciones'}
        </Button>
        <Button variant="ghost" size="md" onClick={restablecer} disabled={guardando}>
          Restablecer a valores por defecto
        </Button>
      </div>
    </section>
  )
}
