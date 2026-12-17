'use client';

import { useId, useMemo, useState } from 'react';
import { Button } from '@/components/veta/button';
import { coincide, type FormularioConfiguracion, type ModeloLista, textoPrecio } from './configuracion-formulario';

interface Props {
  formulario: FormularioConfiguracion;
  modelos: ModeloLista[] | null;
  aviso: string | null;
  errores: string[];
  onCambio: (cambios: Partial<FormularioConfiguracion>) => void;
  onReintentar: () => void;
}

type Filtro = 'todos' | 'gratis' | 'pago';
const FILTROS: Array<[Filtro, string]> = [
  ['todos', 'Todos'],
  ['gratis', 'Gratis'],
  ['pago', 'De pago'],
];
const MAXIMO_VISIBLE = 200;

/** Paso 2. Elegir el modelo de una lista real del catálogo. Cada opción muestra precio y contexto antes de elegir. */
export function PasoModelo({ formulario, modelos, aviso, errores, onCambio, onReintentar }: Props) {
  const idBusqueda = useId();
  const idAyudaBusqueda = useId();
  const idGrupo = useId();
  const [busqueda, setBusqueda] = useState('');
  const [filtro, setFiltro] = useState<Filtro>('todos');

  const { visibles, totalFiltrados } = useMemo(() => {
    const lista = modelos ?? [];
    const filtrados = lista.filter((m) => {
      if (filtro === 'gratis' && !m.gratis) return false;
      if (filtro === 'pago' && m.gratis) return false;
      return coincide(m, busqueda) || m.id === formulario.modelo;
    });
    return { visibles: filtrados.slice(0, MAXIMO_VISIBLE), totalFiltrados: filtrados.length };
  }, [modelos, busqueda, filtro, formulario.modelo]);

  const elegido = modelos?.find((m) => m.id === formulario.modelo) ?? null;

  if (modelos === null) {
    return (
      <div role="alert" className="flex flex-col items-start gap-3 rounded-sm border border-border-subtle p-4">
        <p className="text-sm text-text-primary">{aviso ?? 'No se pudo cargar el catálogo de modelos.'}</p>
        <Button variant="outline" size="md" onClick={onReintentar}>Reintentar</Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-2 rounded-sm border border-border-subtle bg-bg-paper p-4" aria-live="polite">
        <span className="text-xs font-semibold uppercase tracking-wide text-text-muted">Modelo elegido</span>
        {elegido ? (
          <>
            <span className="font-display text-lg text-text-heading">{elegido.nombre}</span>
            <span className="font-mono text-xs text-text-muted">{elegido.id}</span>
            <span className="text-sm text-text-primary">
              {textoPrecio(elegido)} · contexto de {elegido.contexto.toLocaleString('es-CO')} tokens
            </span>
          </>
        ) : (
          <span className="text-sm text-text-muted">Aún no eliges un modelo. Elige uno de la lista.</span>
        )}
      </section>

      {aviso && (
        <p role="status" className="text-sm text-text-muted">
          {aviso} La lista puede no estar al día.
        </p>
      )}

      <div className="flex flex-col gap-3">
        <label htmlFor={idBusqueda} className="text-sm font-medium text-text-muted">
          Buscar modelo
        </label>
        <input
          id={idBusqueda}
          type="search"
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
          placeholder="Nombre o identificador, por ejemplo: claude, llama, gemini"
          aria-describedby={idAyudaBusqueda}
          className="min-h-[44px] w-full rounded-sm border border-border-subtle bg-bg-paper px-3 text-base text-text-primary outline-none focus:border-brand focus:shadow-ring-focus"
        />
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filtrar por precio">
          {FILTROS.map(([valor, texto]) => (
            <Button
              key={valor}
              variant={filtro === valor ? 'primary' : 'outline'}
              size="sm"
              aria-pressed={filtro === valor}
              onClick={() => setFiltro(valor)}
            >
              {texto}
            </Button>
          ))}
          <span id={idAyudaBusqueda} className="ml-auto text-sm text-text-muted">
            {modelos === null ? '' : `${totalFiltrados} modelo${totalFiltrados === 1 ? '' : 's'} con herramientas`}
            {totalFiltrados > MAXIMO_VISIBLE ? `. Mostrando los primeros ${MAXIMO_VISIBLE}; busca para acotar.` : ''}
          </span>
        </div>
      </div>

      {totalFiltrados === 0 ? (
        <p className="rounded-sm border border-dashed border-border-subtle p-4 text-sm text-text-muted">
          Ningún modelo coincide con la búsqueda{filtro !== 'todos' ? ' y el filtro' : ''}.
        </p>
      ) : (
        <fieldset id={idGrupo} className="flex max-h-[24rem] flex-col gap-2 overflow-y-auto pr-1">
          <legend className="sr-only">Modelos disponibles</legend>
          {visibles.map((m) => {
            const seleccionado = m.id === formulario.modelo;
            return (
              <label
                key={m.id}
                className={`flex cursor-pointer items-start gap-3 rounded-sm border p-3 transition-colors ${
                  seleccionado ? 'border-brand bg-bg-paper' : 'border-border-subtle hover:border-border-strong'
                }`}
              >
                <input
                  type="radio"
                  name="modelo"
                  value={m.id}
                  checked={seleccionado}
                  onChange={() => onCambio({ modelo: m.id })}
                  className="mt-1 h-4 w-4 accent-brand"
                />
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-text-heading">{m.nombre}</span>
                    {m.gratis && <span className="rounded-sm bg-bg-surface px-2 py-0.5 text-xs text-text-muted">Gratis</span>}
                  </span>
                  <span className="truncate font-mono text-xs text-text-muted">{m.id}</span>
                  <span className="text-sm text-text-primary">
                    {textoPrecio(m)} · {m.contexto.toLocaleString('es-CO')} tokens de contexto
                  </span>
                </span>
              </label>
            );
          })}
        </fieldset>
      )}

      {errores.length > 0 && <p className="text-sm text-text-muted">Para continuar: {errores.join('. ')}.</p>}
    </div>
  );
}
