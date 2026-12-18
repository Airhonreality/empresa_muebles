'use client'

// Desplegable "Etapa del lead" de la cotización. Solo se monta si el proyecto tiene un lead ligado
// (la página decide). Reglas de negocio en el servidor (`cambiarEtapaLeadAction`): si el lead tiene
// contrato firmado, la etapa queda bloqueada aquí y el servidor también la rechaza.
import type { Lead } from '@/lib/data/contracts'
import { LEAD_ETAPAS, type LeadEtapa } from '@/lib/modules/comercial/leads'
import { useCambiarEtapaLeadMutation } from '@/lib/data/queries/useCotizadorQueries'
import { useToast } from '@/components/veta/toast-provider'

const ETIQUETA_ETAPA_LEAD: Record<LeadEtapa, string> = {
  nuevo_lead: 'Nuevo lead',
  contactado: 'Contactado',
  asesoria_agendada: 'Asesoría agendada',
  cotizado: 'Cotizado',
  contrato_firmado: 'Contrato firmado',
  descartado: 'Descartado',
}

export function SelectorEtapaLead({ proyectoId, lead }: { proyectoId: string; lead: Lead }) {
  const cambiarEtapa = useCambiarEtapaLeadMutation(proyectoId)
  const { mostrarError } = useToast()
  const firmado = lead.etapa === 'contrato_firmado'
  const etapaActual = lead.etapa as LeadEtapa

  return (
    <div className="flex items-center gap-1.5">
      <label htmlFor="selector-etapa-lead" className="text-xs text-text-muted">
        Etapa del lead
      </label>
      <select
        id="selector-etapa-lead"
        value={etapaActual}
        disabled={firmado || cambiarEtapa.isPending}
        title={firmado ? 'Contrato firmado: etapa bloqueada' : 'Cambiar etapa del lead'}
        onChange={(e) => {
          cambiarEtapa.mutate(
            { leadId: lead.id, etapa: e.target.value },
            {
              onError: (err) =>
                mostrarError(err instanceof Error ? err.message : 'No se pudo cambiar la etapa del lead.'),
            },
          )
        }}
        className="rounded-sm border border-border-subtle bg-bg-paper px-2 py-1 text-xs font-medium text-text-heading focus:border-brand focus:outline-none disabled:cursor-not-allowed disabled:opacity-70"
      >
        {LEAD_ETAPAS.map((etapa) => (
          <option key={etapa} value={etapa}>
            {ETIQUETA_ETAPA_LEAD[etapa]}
          </option>
        ))}
      </select>
      {firmado && <span className="text-xs text-text-muted">Contrato firmado: etapa bloqueada</span>}
    </div>
  )
}
