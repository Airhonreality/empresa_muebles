'use client';

import { useId } from 'react';
import { Button } from '@/components/veta/button';
import { CLASE_CONTROL, OPCIONES, type FormularioConfiguracion } from './configuracion-formulario';
import { agruparHerramientas, alternarHerramienta, type HerramientaHabilitable } from './herramientas';
import { alertaEnUsd, type CampoLimite, erroresLimites } from './configuracion-pasos';

interface Props {
  formulario: FormularioConfiguracion;
  herramientas: HerramientaHabilitable[];
  mostrarErrores: boolean;
  onCambio: (cambios: Partial<FormularioConfiguracion>) => void;
}

const TEXTO_TEMPERATURA: Record<number, string> = {
  0: '0 · la más precisa y repetible',
  0.2: '0.2 · precisa, con algo de flexibilidad',
  0.5: '0.5 · equilibrada',
  0.7: '0.7 · más creativa',
  1: '1 · la más creativa',
};

const pesos = (v: number) => `$ ${v.toLocaleString('es-CO')}`;
const usd = (v: number) => `USD ${v}`;

/** Paso 3. Límites de comportamiento, gasto, movimientos y herramientas. Cada campo dice qué consecuencia tiene. */
export function PasoLimites({ formulario, herramientas, mostrarErrores, onCambio }: Props) {
  const errores = erroresLimites(formulario);
  const alerta = alertaEnUsd(formulario);
  const grupos = agruparHerramientas(herramientas);
  const idGrupoHerramientas = useId();

  const campo = (
    nombre: CampoLimite,
    etiqueta: string,
    ayuda: string,
    texto: (v: number) => string,
  ) => (
    <CampoSelect
      nombre={nombre}
      etiqueta={etiqueta}
      ayuda={ayuda}
      valor={formulario[nombre]}
      opciones={OPCIONES[nombre] as readonly number[]}
      texto={texto}
      error={mostrarErrores ? errores[nombre] : undefined}
      onCambio={(valor) => onCambio({ [nombre]: valor } as Partial<FormularioConfiguracion>)}
    />
  );

  return (
    <div className="flex flex-col gap-8">
      <Seccion titulo="Comportamiento del modelo" descripcion="Cómo responde en cada turno.">
        <div className="grid gap-5 sm:grid-cols-2">
          {campo('temperatura', 'Temperatura', 'Más baja = respuestas más exactas y repetibles. Más alta = más variadas.', (v) => TEXTO_TEMPERATURA[v] ?? String(v))}
          {campo('maxTokensRespuesta', 'Largo máximo de cada respuesta', 'Tokens máximos por respuesta. Respuestas más largas cuestan más.', (v) => `${v.toLocaleString('es-CO')} tokens`)}
          {campo('pasosMaximos', 'Pasos de herramientas por turno', 'Cuántas herramientas puede encadenar el asistente antes de contestar.', (v) => `${v} pasos`)}
        </div>
      </Seccion>

      <Seccion titulo="Gasto" descripcion="Topes diarios en dólares. Al superar el tope por usuario, el asistente deja de llamar al modelo ese día.">
        <div className="grid gap-5 sm:grid-cols-3">
          {campo('topeDiarioUsuarioUsd', 'Tope diario por usuario', 'Lo que una persona puede gastar en un día.', usd)}
          {campo('topeDiarioGlobalUsd', 'Tope diario global', 'Lo que puede gastar todo el equipo en un día. Debe ser igual o mayor al tope por usuario.', usd)}
          {campo('alertaFraccion', 'Aviso al llegar al', 'Porcentaje del tope por usuario en el que se muestra una alerta.', (v) => `${Math.round(v * 100)} %`)}
        </div>
        <p className="rounded-sm bg-bg-paper p-3 text-sm text-text-primary" aria-live="polite">
          {formulario.topeDiarioUsuarioUsd && formulario.alertaFraccion && alerta !== null
            ? `Cada usuario verá un aviso al llegar a ${usd(alerta)} y el asistente se detiene al llegar a ${usd(Number(formulario.topeDiarioUsuarioUsd))} en el día.`
            : 'Elige el tope por usuario y el aviso para ver aquí cuándo se activan.'}
        </p>
      </Seccion>

      <Seccion titulo="Movimientos de caja" descripcion="Montos máximos que el asistente puede registrar. Sin estos topes no registra movimientos ni lotes.">
        <div className="grid gap-5 sm:grid-cols-2">
          {campo('topesMovimientoPesos', 'Tope por movimiento', 'Monto máximo de un solo movimiento.', pesos)}
          {campo('topesLotePesos', 'Tope por lote', 'Monto máximo de un lote. Debe ser igual o mayor al tope por movimiento.', pesos)}
        </div>
      </Seccion>

      <Seccion titulo="Herramientas" descripcion="Qué puede hacer el asistente. Solo aparecen las que tu rol permite.">
        {herramientas.length === 0 && <p className="text-sm text-text-muted">No hay herramientas disponibles para tu rol.</p>}
        {herramientas.length > 0 && (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={() => onCambio({ herramientasHabilitadas: herramientas.map((h) => h.nombre) })}>
              Marcar todas
            </Button>
            <Button variant="outline" size="sm" onClick={() => onCambio({ herramientasHabilitadas: [] })}>
              Desmarcar todas
            </Button>
          </div>
        )}
        <fieldset id={idGrupoHerramientas} className="flex flex-col gap-5">
          <legend className="sr-only">Herramientas habilitadas</legend>
          {grupos.map(([dominio, lista]) => (
            <div key={dominio} className="flex flex-col gap-2">
              <p className="text-sm font-semibold text-text-heading">{dominio}</p>
              {lista.map((h) => {
                const marcada = formulario.herramientasHabilitadas.includes(h.nombre);
                return (
                  <label key={h.nombre} className="flex cursor-pointer items-start gap-3 rounded-sm p-2 hover:bg-bg-paper">
                    <input
                      type="checkbox"
                      checked={marcada}
                      onChange={(e) => onCambio({ herramientasHabilitadas: alternarHerramienta(formulario.herramientasHabilitadas, h.nombre, e.target.checked) })}
                      className="mt-1 h-5 w-5 accent-brand"
                    />
                    <span className="text-sm text-text-primary">
                      {h.descripcion}
                      {h.esEscritura && <span className="text-text-muted"> · pide tu confirmación antes de ejecutarse</span>}
                    </span>
                  </label>
                );
              })}
            </div>
          ))}
        </fieldset>
      </Seccion>
    </div>
  );
}

function Seccion({ titulo, descripcion, children }: { titulo: string; descripcion: string; children: React.ReactNode }) {
  const id = useId();
  return (
    <section className="flex flex-col gap-4" aria-labelledby={id}>
      <div className="flex flex-col gap-1">
        <h3 id={id} className="font-display text-lg font-semibold text-text-heading">{titulo}</h3>
        <p className="text-sm text-text-muted">{descripcion}</p>
      </div>
      {children}
    </section>
  );
}

function CampoSelect({
  nombre,
  etiqueta,
  ayuda,
  valor,
  opciones,
  texto,
  error,
  onCambio,
}: {
  nombre: string;
  etiqueta: string;
  ayuda: string;
  valor: string;
  opciones: readonly number[];
  texto: (v: number) => string;
  error?: string;
  onCambio: (valor: string) => void;
}) {
  const id = useId();
  const idAyuda = useId();
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-sm font-medium text-text-muted">
        {etiqueta}
      </label>
      <select
        id={id}
        name={nombre}
        value={valor}
        onChange={(e) => onCambio(e.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={`${idAyuda}${error ? ' ' + id + '-error' : ''}`}
        className={CLASE_CONTROL}
      >
        <option value="">Elige una opción</option>
        {opciones.map((o) => (
          <option key={o} value={String(o)}>
            {texto(o)}
          </option>
        ))}
      </select>
      <p id={idAyuda} className="text-xs text-text-muted">{ayuda}</p>
      {error && (
        <p id={`${id}-error`} role="alert" className="text-xs text-error-text">
          {error}
        </p>
      )}
    </div>
  );
}
