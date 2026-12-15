"use client";

import { useState } from "react";
import { Button } from "@/components/veta/button";
import { InputField } from "@/components/veta/input-field";
import { formatRelativeDate } from "@/lib/utils/format";
import type { PropuestaVersion } from "@/lib/data/contracts";
import { VisorVersionPropuesta } from "@/components/negocio/visor-version-propuesta";
import {
  useVersionesPropuesta,
  usePublicarPropuestaMutation,
  useEliminarVersionPropuestaMutation,
} from "@/lib/data/queries/useCotizadorQueries";

export interface VersionesPropuestaModalProps {
  proyectoId: string;
  onClose: () => void;
}

/**
 * Control de versiones de la propuesta pública (2026-09-11, pedido de Javier tras el
 * lanzamiento del versionado insert-only: "necesitamos preview y control de versiones más
 * amigable con el empleado"). Consolida en un solo lugar lo que antes era un único botón
 * "Publicar/Crear nueva versión" sin contexto:
 * - Preview sin guardar (previsualizarPropuestaPublicaAction, vía ?preview=1) — ver cómo
 *   quedaría antes de decidir si vale la pena congelar una versión nueva.
 * - Histórico con nombre libre por versión (evita depender solo de "v3", "v7"...).
 * - Eliminar una versión puntual — limpia versiones de prueba que podrían contaminar el
 *   histórico que ve el cliente final (insert-only sigue intacto para las que quedan).
 */
export function VersionesPropuestaModal({ proyectoId, onClose }: VersionesPropuestaModalProps) {
  const { data: versiones, isLoading } = useVersionesPropuesta(proyectoId);
  const publicar = usePublicarPropuestaMutation(proyectoId);
  const eliminar = useEliminarVersionPropuestaMutation(proyectoId);
  const [nombreNueva, setNombreNueva] = useState("");
  const [error, setError] = useState<string | null>(null);
  // F5 (O2): versión anterior abierta en el visor de solo lectura del cotizador (no es la vigente).
  const [visor, setVisor] = useState<PropuestaVersion | null>(null);

  const versionesDesc = [...(versiones ?? [])].sort((a, b) => b.version - a.version);
  const hayVersiones = versionesDesc.length > 0;
  const vigente = versionesDesc[0] ?? null;

  // "Ver": la vigente sigue abriendo la vista pública; una versión anterior se muestra aquí, en solo lectura.
  const verVersion = (v: PropuestaVersion) => {
    if (vigente && v.version === vigente.version) {
      window.open(`/propuesta/${proyectoId}?version=${v.version}`, '_blank');
      return;
    }
    setVisor(v);
  };

  // t-177: ambas mutaciones ya son optimistas (la versión nueva aparece / la eliminada
  // desaparece de la lista al instante) — ya no hace falta esperar el roundtrip del servidor
  // para limpiar el input o soltar el botón. El banner inline sigue siendo el lugar correcto
  // para el error porque, a diferencia de los otros modales, este NO se cierra solo.
  const crearVersion = () => {
    setError(null);
    const nombre = nombreNueva.trim() || undefined;
    publicar.mutateAsync(nombre).catch((err) => {
      setError(err instanceof Error ? err.message : 'No se pudo publicar la versión. Revisa tu conexión e intenta de nuevo.');
    });
    setNombreNueva("");
  };

  const eliminarVersion = (id: string, version: number) => {
    if (!window.confirm(`¿Eliminar la versión ${version}? El cliente ya no podrá verla en su histórico. Esta acción no se puede deshacer.`)) return;
    setError(null);
    eliminar.mutateAsync(id).catch((err) => {
      setError(err instanceof Error ? err.message : 'No se pudo eliminar la versión. Revisa tu conexión e intenta de nuevo.');
    });
  };

  if (visor && vigente) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4" role="dialog" aria-modal="true" aria-labelledby="visor-version-title">
        <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto overflow-x-hidden rounded-lg border border-border-subtle bg-bg-paper p-4 shadow-lg sm:p-6">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 id="visor-version-title" className="font-display text-lg font-semibold text-text-heading">
              Versión de la propuesta
            </h2>
            <Button variant="ghost" size="md" onClick={onClose} aria-label="Cerrar">✕</Button>
          </div>
          <VisorVersionPropuesta
            version={visor}
            versionVigente={vigente.version}
            onVolverVigente={() => setVisor(vigente)}
            onVolverHistorico={() => setVisor(null)}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4" role="dialog" aria-modal="true" aria-labelledby="versiones-propuesta-title">
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-lg border border-border-subtle bg-bg-paper p-6 shadow-lg">
        <div className="mb-1 flex items-center justify-between">
          <h2 id="versiones-propuesta-title" className="font-display text-lg font-semibold text-text-heading">
            Versiones de la propuesta pública
          </h2>
          <Button variant="ghost" size="md" onClick={onClose} aria-label="Cerrar">✕</Button>
        </div>
        <p className="mb-4 text-xs text-text-muted">
          El cliente siempre ve la última versión publicada — editar la cotización no cambia lo que ya vio hasta que se cree una versión nueva.
        </p>

        <Button
          variant="secondary"
          size="md"
          className="mb-4 w-full justify-center"
          onClick={() => window.open(`/erp/vista-previa-propuesta/${proyectoId}`, '_blank')}
        >
          👁 Preview sin guardar
        </Button>

        <div className="rounded-md border border-border-subtle">
          <p className="border-b border-border-subtle bg-bg-alt/50 px-3 py-1.5 text-xs font-semibold uppercase tracking-wide text-text-muted">
            Histórico ({versionesDesc.length})
          </p>
          {isLoading ? (
            <p className="px-3 py-3 text-sm text-text-muted">Cargando…</p>
          ) : !hayVersiones ? (
            <p className="px-3 py-3 text-sm text-text-muted italic">Todavía no se ha publicado ninguna versión.</p>
          ) : (
            <ul className="divide-y divide-border-subtle">
              {versionesDesc.map((v) => (
                <li key={v.id} className="flex items-center justify-between gap-2 px-3 py-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-text-heading">
                      v{v.version}{v.nombre ? ` · ${v.nombre}` : ''}
                    </p>
                    <p className="text-xs text-text-muted">publicada {formatRelativeDate(v.publicadaEn)}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <Button
                      variant="ghost"
                      size="md"
                      className="h-7 px-2 text-xs"
                      onClick={() => verVersion(v)}
                    >
                      Ver
                    </Button>
                    <Button
                      variant="ghost"
                      size="md"
                      className="h-7 px-2 text-xs text-red-500 hover:text-red-600"
                      onClick={() => eliminarVersion(v.id, v.version)}
                      aria-label={`Eliminar versión ${v.version}`}
                    >
                      🗑
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        {error && (
          <p className="mt-4 text-xs text-red-600 bg-red-50 border border-red-200 rounded p-1.5" role="alert">
            {error}
          </p>
        )}

        <div className="mt-4 space-y-2">
          <InputField
            label="Nombre de la nueva versión (opcional)"
            value={nombreNueva}
            onChange={(e) => setNombreNueva(e.target.value)}
            placeholder="Ej: Ajuste post-reunión con cliente"
          />
          <Button
            variant="primary"
            size="md"
            className="w-full justify-center"
            onClick={crearVersion}
          >
            {hayVersiones ? 'Crear nueva versión' : 'Publicar'}
          </Button>
        </div>
      </div>
    </div>
  );
}
