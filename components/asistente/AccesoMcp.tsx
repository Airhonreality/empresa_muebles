'use client';

import { useEffect, useId, useState } from 'react';
import { Button } from '@/components/veta/button';
import { InputField } from '@/components/veta/input-field';
import { ETIQUETA_TOKEN_MAX } from '@/lib/mcp/opciones';
import { llamarAsistente } from './api';

/** Vista de un token: nunca incluye el token en claro ni el hash. */
interface TokenVista {
  id: string;
  etiqueta: string;
  creadoEn: string;
  ultimoUsoEn: string | null;
  estado: 'activo' | 'revocado';
}

function fecha(iso: string | null): string {
  return iso ? new Date(iso).toLocaleString('es-CO') : 'Nunca';
}

/**
 * Conexión de un cliente MCP (por ejemplo, Claude) a la cuenta del propio usuario.
 * Pasos: crear un token, copiar la URL del servidor y pegarlos en el cliente.
 * El token en claro se muestra una sola vez.
 */
export function AccesoMcp() {
  const idEtiqueta = useId();
  const [tokens, setTokens] = useState<TokenVista[] | null>(null);
  const [etiqueta, setEtiqueta] = useState('');
  const [nuevo, setNuevo] = useState<string | null>(null);
  const [copiado, setCopiado] = useState<'token' | 'url' | null>(null);
  const [creando, setCreando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmarId, setConfirmarId] = useState<string | null>(null);
  const [url, setUrl] = useState<string>('');

  useEffect(() => {
    setUrl(`${window.location.origin}/api/mcp`);
  }, []);

  async function cargar() {
    const r = await llamarAsistente<{ tokens: TokenVista[] }>('/api/asistente/tokens-mcp');
    if (!r.ok) {
      setError(r.data.error ?? 'No se pudieron cargar tus accesos.');
      return;
    }
    setTokens(r.data.tokens);
  }

  useEffect(() => {
    void cargar();
  }, []);

  async function crear() {
    setError(null);
    setAviso(null);
    setCopiado(null);
    setCreando(true);
    const r = await llamarAsistente<{ token: string }>('/api/asistente/tokens-mcp', {
      method: 'POST',
      body: JSON.stringify({ etiqueta: etiqueta.trim() }),
    });
    setCreando(false);
    if (!r.ok) {
      setError(r.data.error ?? 'No se pudo crear el acceso.');
      return;
    }
    setNuevo(r.data.token);
    setEtiqueta('');
    await cargar();
  }

  async function revocar(id: string) {
    setError(null);
    setAviso(null);
    setConfirmarId(null);
    const r = await llamarAsistente<{ ok: boolean }>(`/api/asistente/tokens-mcp?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (!r.ok) {
      setError(r.data.error ?? 'No se pudo revocar el acceso.');
      return;
    }
    setAviso('Acceso revocado. Deja de funcionar en la siguiente llamada.');
    await cargar();
  }

  async function copiar(valor: string, cual: 'token' | 'url') {
    try {
      await navigator.clipboard.writeText(valor);
      setCopiado(cual);
    } catch {
      setError('No se pudo copiar. Selecciona el texto y cópialo a mano.');
    }
  }

  return (
    <section className="flex flex-col gap-6" aria-labelledby="mcp-titulo">
      <div className="flex flex-col gap-2">
        <h3 id="mcp-titulo" className="font-display text-xl font-semibold text-text-heading">Conectar Claude</h3>
        <p className="text-sm text-text-muted">
          Usa Claude para trabajar con tu cuenta del ERP. Tendrá tus mismos permisos y solo podrá hacer lo que tu rol permite.
        </p>
        <ol className="list-decimal pl-5 text-sm text-text-primary">
          <li>Crea un acceso con una etiqueta que te sirva para reconocerlo.</li>
          <li>Copia el token (solo se muestra una vez) y la dirección del servidor.</li>
          <li>Pégalos en la configuración de conectores MCP de tu cliente.</li>
        </ol>
      </div>

      {aviso && <p role="status" className="text-sm text-text-primary">{aviso}</p>}
      {error && <p role="alert" className="text-sm text-error-text">{error}</p>}

      <div className="flex flex-col gap-2 rounded-sm border border-border-subtle bg-bg-paper p-4">
        <span className="text-sm font-medium text-text-muted">Dirección del servidor</span>
        <div className="flex flex-wrap items-center gap-3">
          <code className="min-w-0 flex-1 break-all rounded-sm bg-bg-surface px-2 py-1 text-sm">{url || '…'}</code>
          <Button variant="outline" size="sm" onClick={() => void copiar(url, 'url')} disabled={!url}>
            {copiado === 'url' ? 'Copiada' : 'Copiar dirección'}
          </Button>
        </div>
      </div>

      {nuevo && (
        <div role="status" className="flex flex-col gap-3 rounded-sm border border-brand p-4">
          <p className="text-sm font-semibold text-text-heading">Copia tu token ahora. No se volverá a mostrar.</p>
          <code className="break-all rounded-sm bg-bg-surface px-2 py-1 font-mono text-sm">{nuevo}</code>
          <div className="flex flex-wrap items-center gap-3">
            <Button size="md" onClick={() => void copiar(nuevo, 'token')}>
              {copiado === 'token' ? 'Token copiado' : 'Copiar token'}
            </Button>
            <Button variant="outline" size="md" onClick={() => { setNuevo(null); setCopiado(null); }}>
              Ya lo guardé
            </Button>
          </div>
        </div>
      )}

      <form
        className="flex flex-col gap-3 sm:flex-row sm:items-end"
        onSubmit={(e) => {
          e.preventDefault();
          if (etiqueta.trim() && !creando) void crear();
        }}
      >
        <div className="flex-1">
          <InputField
            label="Nombre del acceso"
            maxLength={ETIQUETA_TOKEN_MAX}
            autoComplete="off"
            value={etiqueta}
            placeholder="Ej.: Claude en mi laptop"
            onChange={(e) => setEtiqueta(e.target.value)}
          />
        </div>
        <Button type="submit" size="md" disabled={etiqueta.trim().length === 0 || creando} loading={creando}>
          Crear token
        </Button>
      </form>

      <div className="flex flex-col gap-2">
        <h4 className="text-sm font-semibold text-text-heading">Tus accesos</h4>
        {tokens === null && <p className="text-sm text-text-muted">Cargando…</p>}
        {tokens?.length === 0 && <p className="text-sm text-text-muted">Todavía no tienes accesos. Crea uno arriba para conectar Claude.</p>}
        <ul className="flex flex-col gap-2">
          {tokens?.map((t) => (
            <li key={t.id} id={`${idEtiqueta}-${t.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-sm border border-border-subtle p-3 text-sm">
              <span className="font-medium text-text-heading">{t.etiqueta}</span>
              <span className={t.estado === 'activo' ? 'text-text-primary' : 'text-text-muted'}>
                {t.estado === 'activo' ? 'Activo' : 'Revocado'}
              </span>
              <span className="text-text-muted">Creado {fecha(t.creadoEn)}</span>
              <span className="text-text-muted">Último uso: {fecha(t.ultimoUsoEn)}</span>
              {t.estado === 'activo' && (
                <span className="ml-auto">
                  {confirmarId === t.id ? (
                    <span className="flex items-center gap-2">
                      <span className="text-text-primary">¿Revocar “{t.etiqueta}”?</span>
                      <Button variant="destructive" size="sm" onClick={() => void revocar(t.id)}>Sí, revocar</Button>
                      <Button variant="outline" size="sm" onClick={() => setConfirmarId(null)}>Cancelar</Button>
                    </span>
                  ) : (
                    <Button variant="ghost" size="sm" onClick={() => setConfirmarId(t.id)}>Revocar {t.etiqueta}</Button>
                  )}
                </span>
              )}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
