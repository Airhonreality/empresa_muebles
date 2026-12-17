'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, AlertCircle } from 'lucide-react';
import { Button } from '@/components/veta/button';
import { useConfiguracionAsistente } from './useConfiguracionAsistente';
import {
  erroresLimites,
  erroresModelo,
  erroresProveedor,
  estadoDePaso,
  pasoDeErrorServidor,
  PASOS,
  primerPasoIncompleto,
  type EstadoPaso,
  type Paso,
} from './configuracion-pasos';
import { PasoProveedor } from './PasoProveedor';
import { PasoModelo } from './PasoModelo';
import { PasoLimites } from './PasoLimites';
import { PasoRevision } from './PasoRevision';

interface Props {
  /** Paso con el que se abre. Si no se pasa, va al primero que falte. */
  pasoInicial?: Paso;
  /** Se llama cuando el asistente quedó activo tras guardar (para volver al chat). */
  alActivar?: () => void;
}

/**
 * Asistente de configuración en 4 pasos. Un solo estado para todo (useConfiguracionAsistente).
 * Cada paso valida lo suyo antes de avanzar, y el guardado final vuelve a validar en el servidor.
 * Si el servidor rechaza algo, se lleva al administrador al paso que lo corrige.
 */
export function ConfiguracionGuiada({ pasoInicial, alActivar }: Props) {
  const c = useConfiguracionAsistente(true);
  const [paso, setPaso] = useState<Paso | null>(pasoInicial ?? null);
  const [intentados, setIntentados] = useState<Set<Paso>>(new Set());
  const [errorServidor, setErrorServidor] = useState<string | null>(null);
  const [activado, setActivado] = useState(false);
  const tituloRef = useRef<HTMLHeadingElement>(null);
  const seccionRef = useRef<HTMLElement>(null);
  const montado = useRef(false);
  const [intentoFallido, setIntentoFallido] = useState(0);

  const erroresPorPaso = useMemo<Record<Paso, string[]>>(
    () => ({
      proveedor: erroresProveedor(c.formulario, c.claves),
      modelo: erroresModelo(c.formulario, c.modelos),
      limites: Object.values(erroresLimites(c.formulario)).filter((e): e is string => Boolean(e)),
      revision: [],
    }),
    [c.formulario, c.claves, c.modelos],
  );

  // Al cargar, abrir en el primer paso incompleto (o en el pedido explícitamente).
  useEffect(() => {
    if (!c.cargando && paso === null) setPaso(primerPasoIncompleto(c.formulario, c.claves, c.modelos));
  }, [c.cargando, c.formulario, c.claves, c.modelos, paso]);

  // Mover el foco al título del paso nuevo (no en la primera carga). Así lectores de pantalla anuncian el cambio.
  useEffect(() => {
    if (!montado.current) {
      montado.current = true;
      return;
    }
    tituloRef.current?.focus();
  }, [paso]);

  // Si "Siguiente" falla, el foco va al primer campo con error (o al título si el error es un texto).
  useEffect(() => {
    if (intentoFallido === 0) return;
    const invalido = seccionRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    (invalido ?? tituloRef.current)?.focus();
  }, [intentoFallido]);

  if (c.cargando || paso === null) {
    return <p role="status" className="text-sm text-text-muted">Cargando la configuración…</p>;
  }

  if (c.errorCarga) {
    return (
      <div role="alert" className="flex flex-col items-start gap-3 rounded-sm border border-border-subtle p-4">
        <p className="text-sm text-text-primary">{c.errorCarga}</p>
        <Button variant="outline" size="md" onClick={() => void c.recargar()}>Reintentar</Button>
      </div>
    );
  }

  if (activado) {
    return (
      <section className="flex flex-col items-start gap-4 rounded-sm border border-border-subtle p-6" aria-labelledby="activado-titulo">
        <h3 id="activado-titulo" className="font-display text-xl font-semibold text-text-heading">El asistente está activo</h3>
        <p className="text-sm text-text-primary">Ya puedes conversar con él. Los cambios quedaron guardados.</p>
        <div className="flex flex-wrap gap-3">
          {alActivar && <Button size="md" onClick={alActivar}>Ir al chat</Button>}
          <Button variant="outline" size="md" onClick={() => setActivado(false)}>Seguir editando</Button>
        </div>
      </section>
    );
  }

  const indice = PASOS.findIndex((p) => p.id === paso);
  const actual = PASOS[indice];
  const completos = PASOS.filter((p) => p.id !== 'revision' && erroresPorPaso[p.id].length === 0).length;

  // Cambiar de paso NO borra el error del servidor: se muestra en el paso al que lleva.
  function irA(destino: Paso) {
    setPaso(destino);
  }

  function siguiente() {
    if (paso === null || paso === 'revision') return;
    setIntentados((prev) => new Set(prev).add(paso));
    if (erroresPorPaso[paso].length > 0) {
      setIntentoFallido((n) => n + 1);
      return;
    }
    irA(PASOS[indice + 1].id);
  }

  async function guardar() {
    setIntentados((prev) => new Set(prev).add('revision'));
    setErrorServidor(null);
    const r = await c.guardar();
    if (r.ok) {
      setActivado(true);
      return;
    }
    setErrorServidor(r.error);
    irA(pasoDeErrorServidor(r.error));
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between text-sm text-text-muted">
          <span>Paso {indice + 1} de {PASOS.length}</span>
          <span>{completos} de 3 partes listas</span>
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-bg-surface" aria-hidden="true">
          <div className="h-full bg-brand transition-[width] duration-300" style={{ width: `${(completos / 3) * 100}%` }} />
        </div>
        <ol className="grid gap-2 sm:grid-cols-4" aria-label="Pasos de configuración">
          {PASOS.map((p, i) => {
            const estado = estadoDePaso(erroresPorPaso[p.id], intentados.has(p.id));
            const activo = p.id === paso;
            return (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => irA(p.id)}
                  aria-current={activo ? 'step' : undefined}
                  className={`flex w-full items-center gap-3 rounded-sm border p-3 text-left transition-colors ${
                    activo ? 'border-brand bg-bg-paper' : 'border-border-subtle hover:border-border-strong'
                  }`}
                >
                  <Indicador estado={estado} numero={i + 1} />
                  <span className="flex flex-col">
                    <span className="text-sm font-medium text-text-heading">{p.titulo}</span>
                    <span className="text-xs text-text-muted">{textoEstado(estado)}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>

      {errorServidor && (
        <p role="alert" className="rounded-sm border border-error-stroke px-3 py-2 text-sm text-error-text">
          {errorServidor}
        </p>
      )}

      <section ref={seccionRef} className="flex flex-col gap-6" aria-labelledby="paso-titulo">
        <header className="flex flex-col gap-1">
          <h2
            id="paso-titulo"
            ref={tituloRef}
            tabIndex={-1}
            className="font-display text-2xl font-semibold text-text-heading outline-none focus-visible:shadow-ring-focus"
          >
            {actual.titulo}
          </h2>
          <p className="text-sm text-text-muted">{actual.ayuda}</p>
        </header>

        {paso === 'proveedor' && (
          <PasoProveedor
            formulario={c.formulario}
            claves={c.claves}
            errores={erroresPorPaso.proveedor}
            probarClave={c.probarClave}
            agregarClave={c.agregarClave}
            eliminarClave={c.eliminarClave}
          />
        )}
        {paso === 'modelo' && (
          <PasoModelo
            formulario={c.formulario}
            modelos={c.modelos}
            aviso={c.avisoModelos}
            errores={erroresPorPaso.modelo}
            onCambio={c.cambiar}
            onReintentar={() => void c.recargar()}
          />
        )}
        {paso === 'limites' && (
          <PasoLimites
            formulario={c.formulario}
            herramientas={c.herramientas}
            mostrarErrores={intentados.has('limites')}
            onCambio={c.cambiar}
          />
        )}
        {paso === 'revision' && (
          <PasoRevision
            formulario={c.formulario}
            claves={c.claves}
            modelos={c.modelos}
            herramientas={c.herramientas}
            erroresPorPaso={erroresPorPaso}
            guardando={c.guardando}
            onIr={irA}
            onGuardar={() => void guardar()}
          />
        )}
      </section>

      {paso !== 'revision' && (
        <footer className="flex items-center justify-between gap-3 border-t border-border-subtle pt-4">
          <Button variant="outline" size="md" onClick={() => irA(PASOS[Math.max(0, indice - 1)].id)} disabled={indice === 0}>
            Anterior
          </Button>
          <Button size="md" onClick={siguiente}>
            Siguiente
          </Button>
        </footer>
      )}
      {paso === 'revision' && (
        <footer className="flex items-center justify-start border-t border-border-subtle pt-4">
          <Button variant="outline" size="md" onClick={() => irA('limites')}>
            Anterior
          </Button>
        </footer>
      )}
    </div>
  );
}

function Indicador({ estado, numero }: { estado: EstadoPaso; numero: number }) {
  if (estado === 'completo') {
    return (
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand text-btn-primary-text">
        <Check className="h-4 w-4" aria-hidden="true" />
      </span>
    );
  }
  if (estado === 'con_errores') {
    return (
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-error-stroke text-error-text">
        <AlertCircle className="h-4 w-4" aria-hidden="true" />
      </span>
    );
  }
  return (
    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-border-strong text-sm text-text-muted">
      {numero}
    </span>
  );
}

function textoEstado(estado: EstadoPaso): string {
  if (estado === 'completo') return 'Listo';
  if (estado === 'con_errores') return 'Revisar';
  return 'Pendiente';
}
