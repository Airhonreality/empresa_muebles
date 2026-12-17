'use client';

import { useCallback, useEffect, useState } from 'react';
import { History, MessageSquare, Plug, Settings } from 'lucide-react';
import { Modal } from '@/components/veta/modal';
import { Button } from '@/components/veta/button';
import { llamarAsistente } from './api';
import { AccesoMcp } from './AccesoMcp';
import { ConfiguracionGuiada } from './ConfiguracionGuiada';
import { VistaChat, type MensajeChat, type PreparacionChat, type PropuestaChat } from './VistaChat';
import type { Paso } from './configuracion-pasos';

type Vista = 'chat' | 'conversaciones' | 'mcp' | 'configuracion';
interface Resumen { id: string; titulo: string; actualizadaEn: string }

const NAVEGACION: Array<{ id: Vista; texto: string; icono: typeof MessageSquare; soloAdmin?: boolean }> = [
  { id: 'chat', texto: 'Chat', icono: MessageSquare },
  { id: 'conversaciones', texto: 'Conversaciones', icono: History },
  { id: 'mcp', texto: 'Conectar Claude', icono: Plug },
  { id: 'configuracion', texto: 'Configuración', icono: Settings, soloAdmin: true },
];

/**
 * Asistente del ERP. Chat como vista principal; conversaciones, conexión MCP y configuración
 * son secciones secundarias. La preparación se revisa al abrir y al volver al chat, así el
 * estado siempre coincide con la configuración guardada.
 */
export function ModalAsistente({ open, onClose, puedeConfigurar }: { open: boolean; onClose: () => void; puedeConfigurar: boolean }) {
  const [vista, setVista] = useState<Vista>('chat');
  const [pasoConfig, setPasoConfig] = useState<Paso | undefined>(undefined);
  const [conversacionId, setConversacionId] = useState<string | null>(null);
  const [mensajes, setMensajes] = useState<MensajeChat[]>([]);
  const [propuestas, setPropuestas] = useState<PropuestaChat[]>([]);
  const [borrador, setBorrador] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [historial, setHistorial] = useState<Resumen[] | null>(null);
  const [preparacion, setPreparacion] = useState<PreparacionChat | null>(null);

  const revisarPreparacion = useCallback(async () => {
    const r = await llamarAsistente<PreparacionChat>('/api/asistente/preparacion');
    if (r.ok) setPreparacion(r.data);
    else setError(r.data.error ?? 'No se pudo revisar la configuración del asistente.');
  }, []);

  useEffect(() => {
    if (open && vista === 'chat') void revisarPreparacion();
  }, [open, vista, revisarPreparacion]);

  const cargarHistorial = useCallback(async () => {
    const r = await llamarAsistente<{ conversaciones: Resumen[] }>('/api/asistente/conversaciones');
    if (r.ok) setHistorial(r.data.conversaciones);
    else setError(r.data.error ?? 'No se pudo cargar el historial.');
  }, []);

  useEffect(() => {
    if (open && vista === 'conversaciones') void cargarHistorial();
  }, [open, vista, cargarHistorial]);

  async function abrirConversacion(id: string) {
    setError(null);
    const r = await llamarAsistente<{ mensajes: MensajeChat[]; propuestas: PropuestaChat[] }>(`/api/asistente/conversaciones/${id}`);
    if (!r.ok) {
      setError(r.data.error ?? 'No se pudo abrir la conversación.');
      return;
    }
    setConversacionId(id);
    setMensajes(r.data.mensajes);
    setPropuestas(r.data.propuestas);
    setVista('chat');
  }

  function nuevaConversacion() {
    setConversacionId(null);
    setMensajes([]);
    setPropuestas([]);
    setError(null);
    setBorrador('');
    setVista('chat');
  }

  async function enviar() {
    const texto = borrador.trim();
    if (!texto || enviando || preparacion?.listo !== true) return;
    setError(null);
    setEnviando(true);
    setMensajes((m) => [...m, { rol: 'usuario', contenido: texto }]);
    setBorrador('');
    const r = await llamarAsistente<{ respuesta: string; conversacionId: string; alerta?: string }>('/api/asistente', {
      method: 'POST',
      body: JSON.stringify({ mensaje: texto, ...(conversacionId ? { conversacionId } : {}) }),
    });
    setEnviando(false);
    if (!r.ok) {
      setError(r.data.error ?? 'No se pudo responder. Intenta de nuevo.');
      // El servidor puede rechazar aunque la preparación diga "listo" (un tope se agotó, la clave cayó): se revisa de nuevo.
      void revisarPreparacion();
      return;
    }
    setConversacionId(r.data.conversacionId);
    setMensajes((m) => [...m, { rol: 'asistente', contenido: r.data.respuesta }]);
    if (r.data.alerta) setError(r.data.alerta);
    const detalle = await llamarAsistente<{ propuestas: PropuestaChat[] }>(`/api/asistente/conversaciones/${r.data.conversacionId}`);
    if (detalle.ok) setPropuestas(detalle.data.propuestas);
  }

  async function resolver(id: string, accion: 'confirmar' | 'cancelar') {
    setError(null);
    const r = await llamarAsistente<{ estado: string }>(`/api/asistente/propuestas/${id}`, {
      method: 'POST',
      body: JSON.stringify({ accion }),
    });
    if (!r.ok) {
      setError(r.data.error ?? 'No se pudo resolver la acción.');
      return;
    }
    setPropuestas((p) => p.filter((x) => x.id !== id));
  }

  const pendientes = preparacion && !preparacion.listo ? preparacion.bloqueos.length : 0;
  const navegacion = NAVEGACION.filter((n) => !n.soloAdmin || puedeConfigurar);

  return (
    <Modal open={open} onClose={onClose} title="Asistente" maxWidthClassName="max-w-5xl">
      <div className="flex min-h-[32rem] flex-col gap-4 md:flex-row md:gap-6">
        <nav aria-label="Secciones del asistente" className="flex flex-row gap-1 overflow-x-auto md:sticky md:top-0 md:w-52 md:shrink-0 md:flex-col md:self-start">
          {navegacion.map((n) => {
            const Icono = n.icono;
            const activo = vista === n.id;
            return (
              <button
                key={n.id}
                type="button"
                onClick={() => {
                  setError(null);
                  setPasoConfig(undefined);
                  setVista(n.id);
                }}
                aria-current={activo ? 'page' : undefined}
                className={`flex min-h-[44px] items-center gap-3 whitespace-nowrap rounded-sm px-3 text-left text-sm transition-colors ${
                  activo ? 'bg-bg-surface font-semibold text-text-heading' : 'text-text-muted hover:bg-bg-paper hover:text-text-heading'
                }`}
              >
                <Icono className="h-4 w-4 shrink-0" aria-hidden="true" />
                {n.texto}
                {n.id === 'chat' && pendientes > 0 && (
                  <span className="ml-auto rounded-full bg-bg-paper px-2 text-xs text-text-muted" aria-label={`${pendientes} pendientes`}>
                    {pendientes}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="flex min-w-0 flex-1 flex-col gap-4">
          {error && (
            <p role="alert" className="rounded-sm border border-error-stroke px-3 py-2 text-sm text-error-text">
              {error}
            </p>
          )}

          {vista === 'chat' && (
            <>
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm text-text-muted">
                  {preparacion?.listo ? 'Listo para responder' : preparacion ? 'Configuración pendiente' : ''}
                </span>
                <Button variant="ghost" size="sm" onClick={nuevaConversacion}>Nueva conversación</Button>
              </div>
              <VistaChat
                preparacion={preparacion}
                mensajes={mensajes}
                propuestas={propuestas}
                borrador={borrador}
                enviando={enviando}
                onBorrador={setBorrador}
                onEnviar={() => void enviar()}
                onResolver={(id, accion) => void resolver(id, accion)}
                onIrAConfiguracion={(paso) => {
                  setPasoConfig(paso);
                  setVista('configuracion');
                }}
              />
            </>
          )}

          {vista === 'conversaciones' && (
            <div className="flex flex-col gap-2">
              {historial === null && <p className="text-sm text-text-muted">Cargando…</p>}
              {historial?.length === 0 && <p className="text-sm text-text-muted">Aún no tienes conversaciones.</p>}
              {historial?.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => void abrirConversacion(c.id)}
                  className="flex min-h-[44px] items-center gap-3 rounded-sm border border-border-subtle p-3 text-left hover:border-border-strong"
                >
                  <span className="min-w-0 flex-1 truncate text-text-heading">{c.titulo}</span>
                  <span className="shrink-0 text-xs text-text-muted">{new Date(c.actualizadaEn).toLocaleDateString('es-CO')}</span>
                </button>
              ))}
            </div>
          )}

          {vista === 'mcp' && <AccesoMcp />}

          {vista === 'configuracion' && puedeConfigurar && (
            <ConfiguracionGuiada
              key={pasoConfig ?? 'inicio'}
              pasoInicial={pasoConfig}
              alActivar={() => {
                setVista('chat');
                void revisarPreparacion();
              }}
            />
          )}
        </div>
      </div>
    </Modal>
  );
}
