'use client';

import { useEffect, useRef } from 'react';
import { Bot, Send } from 'lucide-react';
import { Button } from '@/components/veta/button';
import { MarkdownContent } from '@/components/veta/markdown-content';
import type { Paso } from './configuracion-pasos';

export interface MensajeChat { rol: 'usuario' | 'asistente' | 'herramienta'; contenido: string }
export interface PropuestaChat { id: string; herramienta: string; resumen: string; venceEn: string }
export interface PreparacionChat {
  listo: boolean;
  bloqueos: Array<{ codigo: string; paso: Paso; texto: string }>;
  avisos: Array<{ codigo: string; paso: Paso; texto: string }>;
  puedeConfigurar: boolean;
}

export const LARGO_MAXIMO = 4000;
const SUGERENCIAS = ['¿Qué cotizaciones tengo pendientes?', 'Resumen de los proyectos en curso', '¿Cuál es el saldo de caja?'];

interface Props {
  preparacion: PreparacionChat | null;
  mensajes: MensajeChat[];
  propuestas: PropuestaChat[];
  borrador: string;
  enviando: boolean;
  onBorrador: (texto: string) => void;
  onEnviar: () => void;
  onResolver: (id: string, accion: 'confirmar' | 'cancelar') => void;
  onIrAConfiguracion: (paso: Paso) => void;
}

/** Vista de conversación. Si el asistente no puede responder, no deja escribir: muestra qué falta y dónde se arregla. */
export function VistaChat({
  preparacion,
  mensajes,
  propuestas,
  borrador,
  enviando,
  onBorrador,
  onEnviar,
  onResolver,
  onIrAConfiguracion,
}: Props) {
  const finalRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    finalRef.current?.scrollIntoView({ block: 'end' });
  }, [mensajes, enviando, propuestas]);

  if (preparacion === null) {
    return <p role="status" className="text-sm text-text-muted">Revisando el asistente…</p>;
  }

  if (!preparacion.listo) {
    return (
      <section className="flex flex-col gap-4 rounded-sm border border-border-subtle p-5" aria-labelledby="pendiente-titulo">
        <h3 id="pendiente-titulo" className="font-display text-lg font-semibold text-text-heading">
          El asistente todavía no puede responder
        </h3>
        <ul className="flex flex-col gap-3">
          {preparacion.bloqueos.map((b) => (
            <li key={b.codigo} className="flex flex-wrap items-center gap-3 text-sm text-text-primary">
              <span className="flex-1">{b.texto}</span>
              {preparacion.puedeConfigurar ? (
                <Button variant="outline" size="sm" onClick={() => onIrAConfiguracion(b.paso)}>
                  Resolver en el paso {PASO_NUMERO[b.paso]}
                </Button>
              ) : (
                <span className="text-text-muted">Pídeselo a un administrador.</span>
              )}
            </li>
          ))}
        </ul>
      </section>
    );
  }

  const vacio = mensajes.length === 0 && propuestas.length === 0 && !enviando;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      <div className="flex min-h-[16rem] flex-1 flex-col gap-3 overflow-y-auto pr-1" aria-live="polite" aria-relevant="additions">
        {vacio && (
          <div className="flex flex-col items-start gap-3 py-6">
            <p className="text-sm text-text-muted">Pregunta por una cotización, un proyecto o el saldo de caja.</p>
            <div className="flex flex-wrap gap-2">
              {SUGERENCIAS.map((s) => (
                <Button key={s} variant="outline" size="sm" onClick={() => onBorrador(s)}>
                  {s}
                </Button>
              ))}
            </div>
          </div>
        )}
        {mensajes.map((m, i) =>
          m.rol === 'usuario' ? (
            <div key={i} className="ml-auto max-w-[80%] whitespace-pre-wrap rounded-md bg-bg-surface px-4 py-2 text-text-primary">
              {m.contenido}
            </div>
          ) : m.rol === 'herramienta' ? (
            <p key={i} className="text-xs text-text-muted">{m.contenido}</p>
          ) : (
            <div key={i} className="flex max-w-[85%] gap-3">
              <span className="mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-bg-surface text-text-muted" aria-hidden="true">
                <Bot className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <MarkdownContent value={m.contenido} variant="compacto" />
              </div>
            </div>
          ),
        )}
        {enviando && <p className="text-sm text-text-muted">El asistente está respondiendo…</p>}
        {propuestas.map((p) => (
          <section key={p.id} className="flex flex-col gap-2 rounded-sm border border-brand p-4" aria-label="Acción pendiente de tu confirmación">
            <p className="text-xs font-semibold uppercase tracking-wide text-text-muted">Acción pendiente de tu confirmación</p>
            <p className="text-sm text-text-primary">{p.resumen}</p>
            <p className="text-xs text-text-muted">Vence: {new Date(p.venceEn).toLocaleString('es-CO')}</p>
            <div className="flex gap-2">
              <Button size="md" onClick={() => onResolver(p.id, 'confirmar')}>Confirmar</Button>
              <Button variant="outline" size="md" onClick={() => onResolver(p.id, 'cancelar')}>Cancelar</Button>
            </div>
          </section>
        ))}
        <div ref={finalRef} />
      </div>

      <form
        className="flex flex-col gap-2 border-t border-border-subtle pt-4"
        onSubmit={(e) => {
          e.preventDefault();
          onEnviar();
        }}
      >
        <label htmlFor="mensaje-asistente" className="sr-only">Mensaje para el asistente</label>
        <textarea
          id="mensaje-asistente"
          value={borrador}
          onChange={(e) => onBorrador(e.target.value.slice(0, LARGO_MAXIMO))}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              onEnviar();
            }
          }}
          rows={2}
          placeholder="Escribe tu mensaje. Enter envía; Shift+Enter, salto de línea."
          className="w-full resize-none rounded-sm border border-border-subtle bg-bg-paper p-3 text-base text-text-primary outline-none focus:border-brand focus:shadow-ring-focus"
        />
        <div className="flex items-center justify-between gap-3">
          <span className={`text-xs ${borrador.length >= LARGO_MAXIMO ? 'text-error-text' : 'text-text-muted'}`}>
            {borrador.length} / {LARGO_MAXIMO}
          </span>
          <Button type="submit" size="md" disabled={enviando || borrador.trim() === ''} loading={enviando}>
            <Send className="h-4 w-4" aria-hidden="true" /> Enviar
          </Button>
        </div>
      </form>
    </div>
  );
}

const PASO_NUMERO: Record<Paso, number> = { proveedor: 1, modelo: 2, limites: 3, revision: 4 };
