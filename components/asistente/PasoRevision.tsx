'use client';

import { Button } from '@/components/veta/button';
import { textoPrecio, type FormularioConfiguracion, type ModeloLista } from './configuracion-formulario';
import { alertaEnUsd, PASOS, type ClaveUI, type Paso } from './configuracion-pasos';
import type { HerramientaHabilitable } from './herramientas';

interface Props {
  formulario: FormularioConfiguracion;
  claves: ClaveUI[];
  modelos: ModeloLista[] | null;
  herramientas: HerramientaHabilitable[];
  erroresPorPaso: Record<Paso, string[]>;
  guardando: boolean;
  onIr: (paso: Paso) => void;
  onGuardar: () => void;
}

const TEXTO_TEMPERATURA: Record<string, string> = { '0': 'Precisa y repetible', '0.2': 'Precisa', '0.5': 'Equilibrada', '0.7': 'Creativa', '1': 'Muy creativa' };

/** Paso 4. Resumen de todo lo que se va a guardar. Solo se activa si los tres pasos anteriores están completos. */
export function PasoRevision({ formulario, claves, modelos, herramientas, erroresPorPaso, guardando, onIr, onGuardar }: Props) {
  const elegido = modelos?.find((m) => m.id === formulario.modelo) ?? null;
  const claveUtiles = claves.filter((c) => c.proveedor === formulario.proveedor && (c.estado === 'activa' || c.estado === 'enfriada'));
  const nombresHerramientas = herramientas.filter((h) => formulario.herramientasHabilitadas.includes(h.nombre));
  const alerta = alertaEnUsd(formulario);
  const pendientes = PASOS.filter((p) => p.id !== 'revision' && erroresPorPaso[p.id].length > 0);
  const puedeGuardar = pendientes.length === 0 && !guardando;

  return (
    <div className="flex flex-col gap-6">
      <Resumen titulo="Proveedor y clave" paso="proveedor" onIr={onIr} errores={erroresPorPaso.proveedor}>
        <Fila etiqueta="Proveedor" valor="OpenRouter" />
        <Fila etiqueta="Claves utilizables" valor={claveUtiles.length > 0 ? `${claveUtiles.length} · ${claveUtiles.map((c) => c.etiqueta || 'sin etiqueta').join(', ')}` : 'Ninguna'} />
      </Resumen>

      <Resumen titulo="Modelo" paso="modelo" onIr={onIr} errores={erroresPorPaso.modelo}>
        <Fila etiqueta="Modelo" valor={elegido ? `${elegido.nombre} (${elegido.id})` : 'Sin elegir'} />
        {elegido && <Fila etiqueta="Precio" valor={textoPrecio(elegido)} />}
      </Resumen>

      <Resumen titulo="Límites y herramientas" paso="limites" onIr={onIr} errores={erroresPorPaso.limites}>
        <Fila etiqueta="Temperatura" valor={`${formulario.temperatura} · ${TEXTO_TEMPERATURA[formulario.temperatura] ?? ''}`} />
        <Fila etiqueta="Largo máximo de respuesta" valor={formulario.maxTokensRespuesta ? `${Number(formulario.maxTokensRespuesta).toLocaleString('es-CO')} tokens` : 'Sin elegir'} />
        <Fila etiqueta="Pasos por turno" valor={formulario.pasosMaximos || 'Sin elegir'} />
        <Fila
          etiqueta="Gasto diario"
          valor={`USD ${formulario.topeDiarioUsuarioUsd || '—'} por usuario · USD ${formulario.topeDiarioGlobalUsd || '—'} global${alerta !== null ? ` · aviso en USD ${alerta}` : ''}`}
        />
        <Fila
          etiqueta="Movimientos"
          valor={`$ ${Number(formulario.topesMovimientoPesos || 0).toLocaleString('es-CO')} por movimiento · $ ${Number(formulario.topesLotePesos || 0).toLocaleString('es-CO')} por lote`}
        />
        <Fila
          etiqueta="Herramientas"
          valor={nombresHerramientas.length > 0 ? `${nombresHerramientas.length} habilitadas` : 'Ninguna: el asistente solo conversa'}
        />
      </Resumen>

      <section className="flex flex-col gap-3 rounded-sm border border-border-subtle p-4" aria-live="polite">
        {pendientes.length > 0 ? (
          <>
            <p className="font-medium text-text-heading">Falta completar antes de activar:</p>
            <ul className="list-disc pl-5 text-sm text-text-primary">
              {pendientes.map((p) => (
                <li key={p.id}>
                  <button type="button" className="underline decoration-brand underline-offset-4" onClick={() => onIr(p.id)}>
                    {p.titulo}
                  </button>
                  : {erroresPorPaso[p.id].join('. ')}.
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className="text-sm text-text-primary">Todo listo. Al guardar, el asistente queda activo para tu equipo.</p>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <Button size="lg" onClick={onGuardar} disabled={!puedeGuardar} loading={guardando}>
            Guardar y activar asistente
          </Button>
        </div>
      </section>
    </div>
  );
}

function Resumen({
  titulo,
  paso,
  onIr,
  errores,
  children,
}: {
  titulo: string;
  paso: Paso;
  onIr: (paso: Paso) => void;
  errores: string[];
  children: React.ReactNode;
}) {
  const ok = errores.length === 0;
  return (
    <section className="flex flex-col gap-3 rounded-sm border border-border-subtle p-4">
      <div className="flex items-center justify-between gap-3">
        <h3 className="font-semibold text-text-heading">
          {titulo}{' '}
          <span className={`ml-2 text-xs font-normal ${ok ? 'text-text-muted' : 'text-error-text'}`}>{ok ? '' : 'Incompleto'}</span>
        </h3>
        <Button variant="ghost" size="sm" onClick={() => onIr(paso)}>
          Cambiar {titulo.toLowerCase()}
        </Button>
      </div>
      <dl className="flex flex-col gap-2">{children}</dl>
    </section>
  );
}

function Fila({ etiqueta, valor }: { etiqueta: string; valor: string }) {
  return (
    <div className="grid gap-1 text-sm sm:grid-cols-[12rem_1fr]">
      <dt className="text-text-muted">{etiqueta}</dt>
      <dd className="break-words text-text-primary">{valor}</dd>
    </div>
  );
}
