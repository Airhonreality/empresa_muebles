"use client";

// Visor de solo lectura de una versión publicada dentro del cotizador (F5, O2 parcial).
// No tiene ninguna acción de escritura: solo muestra el snapshot con el total calculado por
// calcularResumenCostos. Si la versión antigua no trae algún dato que el visor necesita, muestra
// "No disponible en esta versión" en vez de romper.

import { Button } from "@/components/veta/button";
import { formatCurrency, formatRelativeDate } from "@/lib/utils/format";
import type { PropuestaVersion } from "@/lib/data/contracts";
import { calcularManoObraPropuesta, type EspacioParaManoObra, type MontosManoObra, type TarifasManoObra } from "@/lib/propuesta/mano-obra";
import {
  calcularResumenCostos,
  seleccionarContractuales,
  type EspacioResumen,
  type ItemResumen,
  type ProyectoResumen,
} from "@/lib/propuesta/resumen-costos";

export interface VisorVersionPropuestaProps {
  version: PropuestaVersion;
  /** Número de la versión vigente (la última publicada). */
  versionVigente: number;
  onVolverVigente: () => void;
  onVolverHistorico: () => void;
}

interface SnapshotLegible {
  proyecto?: ProyectoResumen & Record<string, unknown>;
  espacios?: Array<EspacioParaManoObra & { nombreVariante?: string }>;
  items?: Array<ItemResumen & { id?: string; varianteId: string; catalogoId: string | null; nombrePersonalizado: string | null; cantidad: string; precioUnitario: string }>;
  catalogoPorId?: Record<string, { descripcion: string }>;
  manoObraPorVariante?: Record<string, MontosManoObra>;
  tarifas?: TarifasManoObra;
}

/** Monto de mano de obra por variante: lo guarda el snapshot, o se recalcula si es una versión legacy con tarifas. */
function manoObraDe(snap: SnapshotLegible): Record<string, MontosManoObra> | null {
  if (snap.manoObraPorVariante) return snap.manoObraPorVariante;
  if (snap.tarifas && snap.espacios) {
    return calcularManoObraPropuesta(snap.espacios, snap.tarifas).manoObraPorVariante;
  }
  return null;
}

function descripcionItem(snap: SnapshotLegible, it: { nombrePersonalizado: string | null; catalogoId: string | null }): string {
  const personalizado = it.nombrePersonalizado?.trim();
  if (personalizado) return personalizado;
  const delCatalogo = it.catalogoId ? snap.catalogoPorId?.[it.catalogoId]?.descripcion?.trim() : undefined;
  return delCatalogo || it.catalogoId || "Ítem sin nombre";
}

type Calculo =
  | { ok: true; espacios: Array<{ id: string; nombre: string; variante: string; items: Array<{ key: string; descripcion: string; cantidad: string; precio: string; total: string; referencial: boolean }>; totalEspacio: number | null }>; costos: ReturnType<typeof calcularResumenCostos>["costos"] }
  | { ok: false };

function calcularVisor(snapshot: unknown): Calculo {
  const snap = (snapshot ?? {}) as SnapshotLegible;
  if (!snap.proyecto || !Array.isArray(snap.espacios) || !Array.isArray(snap.items)) return { ok: false };
  const mo = manoObraDe(snap);
  const contractuales = seleccionarContractuales(snap.espacios.map((e) => ({ ...e, visibleEnPropuestaPublica: e.visibleEnPropuestaPublica ?? true })));
  const espaciosResumen: EspacioResumen[] = contractuales.map((e) => ({
    id: e.id,
    items: snap.items!.filter((it) => it.varianteId === e.id),
    manoObra: mo?.[e.id],
  }));
  const resumen = calcularResumenCostos(espaciosResumen, snap.proyecto);
  const espacios = contractuales.map((e) => ({
    id: e.id,
    nombre: e.nombreEspacio,
    variante: e.nombreVariante ?? "",
    items: snap.items!
      .filter((it) => it.varianteId === e.id)
      .map((it, idx) => ({
        key: `${e.id}-${idx}`,
        descripcion: descripcionItem(snap, it),
        cantidad: it.cantidad,
        precio: it.precioUnitario,
        total: String(it.totalLinea ?? ""),
        referencial: it.esReferencial,
      })),
    totalEspacio: mo?.[e.id] ? resumen.porEspacio[e.id]?.total ?? null : null,
  }));
  return { ok: true, espacios, costos: resumen.costos };
}

function Fila({ etiqueta, valor }: { etiqueta: string; valor: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 text-sm">
      <dt className="min-w-0 break-words text-text-muted">{etiqueta}</dt>
      <dd className="shrink-0 tabular-nums text-text-heading">{valor}</dd>
    </div>
  );
}

const money = (n: number) => formatCurrency(n, 0);

export function VisorVersionPropuesta({ version, versionVigente, onVolverVigente, onVolverHistorico }: VisorVersionPropuestaProps) {
  const esVigente = version.version === versionVigente;
  const calculo = calcularVisor(version.snapshotJson);
  const etiquetaVersion = `v${version.version}${version.nombre ? ` · ${version.nombre}` : ""}`;

  return (
    <div className="space-y-4 min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button variant="ghost" size="md" className="h-7 px-2 text-xs" onClick={onVolverHistorico}>
          ← Volver al histórico
        </Button>
        <span className="text-xs text-text-muted">Solo lectura</span>
      </div>

      {!esVigente && (
        <div role="status" className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <p className="font-medium">Estás viendo la versión {version.version}. No es la vigente (v{versionVigente}).</p>
          <Button variant="secondary" size="md" className="mt-2 w-full justify-center" onClick={onVolverVigente}>
            Ir a la versión vigente (v{versionVigente})
          </Button>
        </div>
      )}

      <div className="min-w-0">
        <h3 className="break-words font-display text-base font-semibold text-text-heading">{etiquetaVersion}</h3>
        <p className="text-xs text-text-muted">publicada {formatRelativeDate(version.publicadaEn)}</p>
      </div>

      {!calculo.ok ? (
        <p className="rounded-md border border-border-subtle p-3 text-sm italic text-text-muted">
          No disponible en esta versión: el snapshot no trae los datos necesarios para mostrarla.
        </p>
      ) : (
        <>
          <section aria-label="Espacios" className="space-y-3">
            {calculo.espacios.length === 0 && (
              <p className="text-sm italic text-text-muted">No hay espacios en esta versión.</p>
            )}
            {calculo.espacios.map((e) => (
              <article key={e.id} className="min-w-0 rounded-md border border-border-subtle p-3">
                <div className="flex items-start justify-between gap-2">
                  <h4 className="min-w-0 break-words text-sm font-semibold text-text-heading">
                    {e.nombre}
                    {e.variante ? <span className="font-normal text-text-muted"> · {e.variante}</span> : null}
                  </h4>
                  <span className="shrink-0 text-sm tabular-nums text-text-heading">
                    {e.totalEspacio === null ? "No disponible" : money(e.totalEspacio)}
                  </span>
                </div>
                {e.items.length === 0 ? (
                  <p className="mt-2 text-xs italic text-text-muted">Sin ítems.</p>
                ) : (
                  <ul className="mt-2 divide-y divide-border-subtle">
                    {e.items.map((it) => (
                      <li key={it.key} className="min-w-0 py-1.5 text-xs">
                        <p className="break-words text-text-heading">
                          {it.descripcion}
                          {it.referencial ? <span className="ml-1 text-text-muted">(referencial, no suma)</span> : null}
                        </p>
                        <p className="tabular-nums text-text-muted">
                          {it.cantidad} × {formatCurrency(it.precio, 0)}
                          {it.total ? ` = ${formatCurrency(it.total, 0)}` : ""}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </article>
            ))}
          </section>

          <section aria-label="Resumen de costos" className="rounded-md border border-border-subtle p-3">
            <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-text-muted">Resumen de costos</h4>
            <dl className="space-y-1">
              <Fila etiqueta="Materiales" valor={money(calculo.costos.materialesTotal)} />
              <Fila etiqueta="Mano de obra" valor={money(calculo.costos.moTotal)} />
              <Fila etiqueta="Costos operativos" valor={money(calculo.costos.costosOperativos)} />
              <Fila etiqueta="Imprevistos" valor={money(calculo.costos.imprevistos)} />
              <Fila etiqueta="Descuento" valor={`− ${money(calculo.costos.descuento)}`} />
              <Fila etiqueta="Ajuste" valor={money(calculo.costos.ajuste)} />
              <Fila etiqueta="Subtotal" valor={money(calculo.costos.subtotal)} />
              {calculo.costos.iva > 0 && <Fila etiqueta={`IVA (${calculo.costos.porcentajeIva}%)`} valor={money(calculo.costos.iva)} />}
            </dl>
            <div className="mt-2 flex items-baseline justify-between gap-3 border-t border-border-subtle pt-2">
              <span className="text-sm font-semibold text-text-heading">Total</span>
              <span className="text-base font-semibold tabular-nums text-text-heading">{money(calculo.costos.total)}</span>
            </div>
          </section>
        </>
      )}
    </div>
  );
}

