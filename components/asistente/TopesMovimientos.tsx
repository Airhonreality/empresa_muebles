'use client';

import { useId } from 'react';
import { CLASE_CONTROL, OPCIONES, type FormularioConfiguracion } from './configuracion-formulario';

interface Props {
  formulario: FormularioConfiguracion;
  onCambio: (cambios: Partial<FormularioConfiguracion>) => void;
}

const pesos = (v: number) => `$ ${v.toLocaleString('es-CO')}`;

/** Bloque "Topes de movimientos": dos selectores de valores predefinidos (pesos). Sin texto libre. */
export function TopesMovimientos({ formulario, onCambio }: Props) {
  return (
    <div className="flex flex-col gap-4">
      <h4 className="font-semibold text-text-heading">Topes de movimientos</h4>
      <p className="text-sm text-text-muted">
        Monto máximo que el asistente puede registrar en un movimiento y en un lote. Sin estos topes, el asistente no registra movimientos ni lotes.
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        <Selector
          label="Tope por movimiento (pesos)"
          campo="topesMovimientoPesos"
          valor={formulario.topesMovimientoPesos}
          onCambio={(valor) => onCambio({ topesMovimientoPesos: valor })}
        />
        <Selector
          label="Tope por lote (pesos)"
          campo="topesLotePesos"
          valor={formulario.topesLotePesos}
          onCambio={(valor) => onCambio({ topesLotePesos: valor })}
        />
      </div>
    </div>
  );
}

function Selector({
  label,
  campo,
  valor,
  onCambio,
}: {
  label: string;
  campo: 'topesMovimientoPesos' | 'topesLotePesos';
  valor: string;
  onCambio: (valor: string) => void;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-sm font-medium text-text-muted">
        {label}
      </label>
      <select id={id} name={campo} value={valor} onChange={(e) => onCambio(e.target.value)} className={CLASE_CONTROL}>
        <option value="">Elige una opción</option>
        {OPCIONES[campo].map((v) => (
          <option key={v} value={String(v)}>
            {pesos(v)}
          </option>
        ))}
      </select>
    </div>
  );
}
