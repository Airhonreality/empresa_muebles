"use client";

import { useState, useId, useRef, useEffect, type InputHTMLAttributes } from "react";
import { useUndoHistorial, detectarAtajoDeshacer } from "@/lib/hooks/useUndoHistorial";
import {
  parsearMontoEntrada,
  canonicoDesdeDb,
  textoEdicionDesdeCanonico,
  formatoCOPDesdeCanonico,
} from "@/lib/utils/monto-entrada";

export interface MoneyInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange"> {
  value: string;
  onChange: (value: string) => void;
  label?: string;
  error?: string;
}

/* Primitiva MoneyInput (C4). Formato colombiano: punto o espacio = miles, coma = decimal.
   Mientras se edita, `texto` (crudo) es la fuente de verdad; al perder foco o con Enter se parsea
   con `parsearMontoEntrada` y se emite el valor CANÓNICO ("1250000" o "1250000.50": punto decimal,
   sin separadores). Un texto inválido (negativo, letras, 3 decimales...) no se emite: el campo
   vuelve al último valor confirmado y muestra el motivo.
   t-194: el valor entrante puede venir como numeric de Postgres ("250000.00"); se normaliza con
   `canonicoDesdeDb` (no se multiplica por 100 al filtrar dígitos). */
export function MoneyInput({ value, onChange, label, error, className = "", ...props }: MoneyInputProps) {
  const id = useId();
  const canonico = canonicoDesdeDb(value);
  const [focused, setFocused] = useState(false);
  const [texto, setTexto] = useState(textoEdicionDesdeCanonico(canonico));
  const [errorLocal, setErrorLocal] = useState<string | null>(null);
  const cancelarRef = useRef(false);
  // t-194: el primer clic tras enfocar coloca el cursor y deshace la selección; se bloquea una vez.
  const seleccionPendiente = useRef(false);
  // t-177: el historial propio reemplaza el undo nativo, que se desincroniza al filtrar teclas.
  const historial = useUndoHistorial(texto);

  // Sincroniza desde el padre mientras no se edita (nunca pisa lo que el usuario tipea).
  useEffect(() => {
    if (!focused) {
      setTexto(textoEdicionDesdeCanonico(canonico));
      setErrorLocal(null);
    }
  }, [canonico, focused]);

  const confirmar = (crudo: string) => {
    const r = parsearMontoEntrada(crudo);
    if (!r.ok) {
      // Inválido: no se emite nada; vuelve al último valor confirmado con el motivo visible.
      setErrorLocal(r.error);
      setTexto(textoEdicionDesdeCanonico(canonico));
      return;
    }
    setErrorLocal(null);
    if (r.valor !== canonico) onChange(r.valor);
    setTexto(textoEdicionDesdeCanonico(r.valor));
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    // Solo dígitos, espacio (miles), punto (miles) y coma (decimal). Lo demás no se teclea.
    const raw = e.target.value.replace(/[^\d.,\s]/g, "");
    historial.registrar(raw);
    setTexto(raw);
    setErrorLocal(null);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      e.currentTarget.blur(); // el blur confirma el valor
      return;
    }
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      cancelarRef.current = true; // el blur que sigue no debe confirmar el borrador
      setTexto(textoEdicionDesdeCanonico(canonico));
      setErrorLocal(null);
      e.currentTarget.blur();
      return;
    }
    const atajo = detectarAtajoDeshacer(e);
    if (!atajo) return;
    e.preventDefault();
    const valor = atajo === "deshacer" ? historial.deshacer() : historial.rehacer();
    if (valor !== null) setTexto(valor);
  };

  const handleFocus = (e: React.FocusEvent<HTMLInputElement>) => {
    setFocused(true);
    seleccionPendiente.current = true;
    e.target.select();
  };

  // Igual que NumberInput: solo con mouse se bloquea el mouseup (la selección tras enfocar). En touch
  // el mouseup es emulado y el preventDefault interfiere con la edición en móvil; no se toca.
  const tipoPuntero = useRef<string>("");
  const handlePointerDown = (e: React.PointerEvent<HTMLInputElement>) => {
    tipoPuntero.current = e.pointerType;
  };

  const handleMouseUp = (e: React.MouseEvent<HTMLInputElement>) => {
    if (!seleccionPendiente.current) return;
    seleccionPendiente.current = false;
    if (tipoPuntero.current === "mouse") e.preventDefault();
  };

  const handleBlur = () => {
    setFocused(false);
    if (cancelarRef.current) {
      cancelarRef.current = false;
      return;
    }
    confirmar(texto);
  };

  const displayValue = focused ? texto : formatoCOPDesdeCanonico(canonico);
  const mensajeError = error || errorLocal;

  return (
    <div className={`flex flex-col gap-2 ${className}`}>
      {label && (
        <label htmlFor={id} className="text-sm font-medium text-text-muted">
          {label}
        </label>
      )}
      <div className="relative">
        <input
          id={id}
          type="text"
          inputMode="decimal"
          value={displayValue}
          onChange={handleChange}
          onKeyDown={handleKeyDown}
          onFocus={handleFocus}
          onPointerDown={handlePointerDown}
          onMouseUp={handleMouseUp}
          onBlur={handleBlur}
          className="w-full min-h-[44px] rounded-sm border bg-bg-paper px-3 font-mono text-base sm:text-sm text-text-primary outline-none border-border-subtle focus:border-brand focus:shadow-ring-focus"
          aria-label={props["aria-label"] || (label ? undefined : "Monto en COP")}
          {...props}
        />
      </div>
      {mensajeError && (
        <p role="alert" className="text-xs text-error-text">
          {mensajeError}
        </p>
      )}
    </div>
  );
}

/** Convierte el texto de un monto a número (para validar > 0 y mostrar). Texto inválido => 0. */
export function parseMoney(value: string): number {
  const r = parsearMontoEntrada(value ?? "");
  if (!r.ok || r.valor === "") return 0;
  return Number(r.valor);
}
