'use client';

import { useId, useState } from 'react';
import { Eye, EyeOff, KeyRound } from 'lucide-react';
import { Button } from '@/components/veta/button';
import { InputField } from '@/components/veta/input-field';
import { CLAVE_MIN_CARACTERES, ETIQUETA_MAX_CARACTERES } from '@/lib/asistente/opciones-configuracion';
import type { FormularioConfiguracion } from './configuracion-formulario';
import { CLASE_CONTROL } from './configuracion-formulario';
import { claveLista, ESTADO_CLAVE_TEXTO, tieneClaveUtil, type ClaveUI } from './configuracion-pasos';
import type { ResultadoPrueba } from './useConfiguracionAsistente';

interface Props {
  formulario: FormularioConfiguracion;
  claves: ClaveUI[];
  errores: string[];
  probarClave: (clave: string) => Promise<ResultadoPrueba | { error: string }>;
  agregarClave: (etiqueta: string, clave: string) => Promise<{ ok: true } | { ok: false; error: string }>;
  eliminarClave: (id: string) => Promise<{ ok: true } | { ok: false; error: string }>;
}

const TONO_RESULTADO: Record<ResultadoPrueba['resultado'], string> = {
  valida: 'text-brand',
  invalida: 'text-error-text',
  no_concluyente: 'text-text-muted',
};

/** Paso 1. Proveedor, claves guardadas y alta de una clave nueva. Una clave solo se guarda si se probó antes. */
export function PasoProveedor({ formulario, claves, errores, probarClave, agregarClave, eliminarClave }: Props) {
  const idProveedor = useId();
  const idAyudaProveedor = useId();
  const idClave = useId();
  const idAyudaClave = useId();

  const [etiqueta, setEtiqueta] = useState('');
  const [clave, setClave] = useState('');
  const [mostrarClave, setMostrarClave] = useState(false);
  const [probando, setProbando] = useState(false);
  const [resultadoPrueba, setResultadoPrueba] = useState<ResultadoPrueba | null>(null);
  // Guarda el texto exacto que la prueba aprobó. Si el texto cambia, la prueba deja de valer.
  const [pruebaValidaPara, setPruebaValidaPara] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [errorAlta, setErrorAlta] = useState<string | null>(null);
  const [avisoAlta, setAvisoAlta] = useState<string | null>(null);
  const [confirmarId, setConfirmarId] = useState<string | null>(null);
  const [errorEliminar, setErrorEliminar] = useState<string | null>(null);

  const claveTexto = clave.trim();
  const claveCorta = claveTexto.length > 0 && claveTexto.length < CLAVE_MIN_CARACTERES;
  const puedeProbar = claveTexto.length >= CLAVE_MIN_CARACTERES && !probando;
  const puedeGuardar = claveLista(clave, pruebaValidaPara) && !guardando;
  const hayUtil = tieneClaveUtil(claves, formulario.proveedor);

  function alCambiarClave(valor: string) {
    setClave(valor);
    setResultadoPrueba(null);
    setPruebaValidaPara(null);
    setErrorAlta(null);
    setAvisoAlta(null);
  }

  async function probar() {
    setProbando(true);
    setErrorAlta(null);
    const texto = claveTexto;
    const r = await probarClave(texto);
    setProbando(false);
    if ('error' in r) {
      setErrorAlta(r.error);
      return;
    }
    setResultadoPrueba(r);
    setPruebaValidaPara(r.resultado === 'valida' ? texto : null);
  }

  async function guardarClave() {
    setGuardando(true);
    setErrorAlta(null);
    const r = await agregarClave(etiqueta.trim(), claveTexto);
    setGuardando(false);
    if (!r.ok) {
      setErrorAlta(r.error);
      return;
    }
    setEtiqueta('');
    setClave('');
    setResultadoPrueba(null);
    setPruebaValidaPara(null);
    setAvisoAlta('Clave guardada. Solo se muestran sus últimos 4 caracteres.');
  }

  async function eliminar(id: string) {
    setErrorEliminar(null);
    const r = await eliminarClave(id);
    setConfirmarId(null);
    if (!r.ok) setErrorEliminar(r.error);
  }

  return (
    <div className="flex flex-col gap-8">
      <section className="flex flex-col gap-3" aria-labelledby={`${idProveedor}-titulo`}>
        <h3 id={`${idProveedor}-titulo`} className="font-display text-lg font-semibold text-text-heading">
          ¿Qué proveedor paga las respuestas?
        </h3>
        <label htmlFor={idProveedor} className="text-sm font-medium text-text-muted">
          Proveedor
        </label>
        <select
          id={idProveedor}
          value={formulario.proveedor}
          disabled
          aria-describedby={idAyudaProveedor}
          className={CLASE_CONTROL}
        >
          <option value="openrouter">OpenRouter</option>
          <option value="anthropic" disabled>Anthropic (próximamente)</option>
          <option value="google" disabled>Google (próximamente)</option>
        </select>
        <p id={idAyudaProveedor} className="text-sm text-text-muted">
          Hoy solo OpenRouter tiene catálogo de modelos verificado. Anthropic y Google se habilitarán cuando su catálogo esté probado.
        </p>
      </section>

      <section className="flex flex-col gap-3" aria-labelledby="claves-guardadas">
        <div className="flex items-baseline justify-between gap-3">
          <h4 id="claves-guardadas" className="font-semibold text-text-heading">Claves guardadas</h4>
          <span className={`text-sm ${hayUtil ? 'text-brand' : 'text-error-text'}`}>
            {hayUtil ? 'Hay una clave utilizable' : 'Falta una clave utilizable'}
          </span>
        </div>
        {claves.length === 0 && (
          <p className="rounded-sm border border-dashed border-border-subtle p-4 text-sm text-text-muted">
            Aún no hay claves. Agrega una abajo: el asistente no puede responder sin ella.
          </p>
        )}
        <ul className="flex flex-col gap-2">
          {claves.map((c) => {
            const invalida = c.estado === 'invalida';
            return (
              <li
                key={c.id}
                className={`flex flex-wrap items-center gap-3 rounded-sm border p-3 text-sm ${invalida ? 'border-error-stroke' : 'border-border-subtle'}`}
              >
                <KeyRound className="h-4 w-4 text-text-muted" aria-hidden="true" />
                <span className="font-medium text-text-heading">{c.etiqueta || 'Sin etiqueta'}</span>
                <span className="text-text-muted">{c.proveedor} · ••••{c.ultimos4}</span>
                <span className={invalida ? 'text-error-text' : 'text-text-muted'}>
                  {ESTADO_CLAVE_TEXTO[c.estado] ?? c.estado}
                </span>
                {confirmarId === c.id ? (
                  <span className="ml-auto flex items-center gap-2">
                    <span className="text-text-primary">¿Eliminar esta clave?</span>
                    <Button variant="destructive" size="md" onClick={() => void eliminar(c.id)}>
                      Sí, eliminar
                    </Button>
                    <Button variant="outline" size="md" onClick={() => setConfirmarId(null)}>
                      Cancelar
                    </Button>
                  </span>
                ) : (
                  <Button variant="ghost" size="md" className="ml-auto" onClick={() => setConfirmarId(c.id)}>
                    Eliminar {c.etiqueta || 'clave'}
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
        {errorEliminar && <p role="alert" className="text-sm text-error-text">{errorEliminar}</p>}
      </section>

      <section className="flex flex-col gap-4 rounded-sm border border-border-subtle p-4" aria-labelledby="nueva-clave">
        <h4 id="nueva-clave" className="font-semibold text-text-heading">Agregar una clave</h4>
        <div className="grid gap-4 sm:grid-cols-2">
          <InputField
            label="Etiqueta (opcional)"
            maxLength={ETIQUETA_MAX_CARACTERES}
            autoComplete="off"
            value={etiqueta}
            placeholder="Ej.: Cuenta principal"
            onChange={(e) => setEtiqueta(e.target.value)}
          />
          <div className="flex flex-col gap-2">
            <label htmlFor={idClave} className="text-sm font-medium text-text-muted">
              Clave de OpenRouter
            </label>
            <div className="flex gap-2">
              <input
                id={idClave}
                type={mostrarClave ? 'text' : 'password'}
                autoComplete="off"
                spellCheck={false}
                value={clave}
                onChange={(e) => alCambiarClave(e.target.value)}
                aria-describedby={idAyudaClave}
                aria-invalid={claveCorta || undefined}
                className={`${CLASE_CONTROL} font-mono`}
              />
              <Button
                variant="outline"
                size="md"
                onClick={() => setMostrarClave((v) => !v)}
                aria-label={mostrarClave ? 'Ocultar clave' : 'Mostrar clave'}
                aria-pressed={mostrarClave}
              >
                {mostrarClave ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
              </Button>
            </div>
            <p id={idAyudaClave} className={`text-xs ${claveCorta ? 'text-error-text' : 'text-text-muted'}`}>
              {claveCorta
                ? `Mínimo ${CLAVE_MIN_CARACTERES} caracteres (llevas ${claveTexto.length}).`
                : 'Se cifra al guardar. Nunca se vuelve a mostrar completa.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button variant="outline" size="md" onClick={() => void probar()} disabled={!puedeProbar} loading={probando}>
            Probar clave
          </Button>
          <Button size="md" onClick={() => void guardarClave()} disabled={!puedeGuardar} loading={guardando}>
            Guardar clave
          </Button>
          {!puedeGuardar && clave.length > 0 && (
            <span className="text-sm text-text-muted">Prueba la clave antes de guardarla.</span>
          )}
        </div>

        {resultadoPrueba && (
          <p role="status" className={`text-sm font-medium ${TONO_RESULTADO[resultadoPrueba.resultado]}`}>
            {resultadoPrueba.mensaje}
          </p>
        )}
        {errorAlta && <p role="alert" className="text-sm text-error-text">{errorAlta}</p>}
        {avisoAlta && <p role="status" className="text-sm text-text-primary">{avisoAlta}</p>}
      </section>

      {errores.length > 0 && (
        <p className="text-sm text-text-muted">Para continuar: {errores.join('. ')}.</p>
      )}
    </div>
  );
}
