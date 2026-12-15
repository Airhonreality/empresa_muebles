"use client";

import { type InputHTMLAttributes, useId, useRef } from "react";
import { useDebouncedInput } from "@/lib/hooks/useDebouncedInput";
import { normalizarNumeroTexto } from "@/lib/utils/numero";
import { useUndoHistorial, detectarAtajoDeshacer } from "@/lib/hooks/useUndoHistorial";

export interface NumberInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "type"> {
  value: string;
  onChange: (value: string) => void;
  label?: string;
  error?: string;
}

/* Primitiva NumberInput (C4). `type="number"` nativo delega el manejo de "," vs "." al
   navegador/SO del usuario -- fuente real de la inconsistencia reportada (2026-09-30: "trolea"
   según el separador, a veces vacía el campo). Se reemplaza por un `text` controlado que
   normaliza con `normalizarNumeroTexto` (agnóstico al separador) al perder foco, igual que
   `MoneyInput` solo reformatea al perder foco -- mientras se escribe se respeta el texto crudo. */
export function NumberInput({
  value,
  onChange,
  label,
  error,
  className = "",
  ...props
}: NumberInputProps) {
  const id = useId();
  // WS-L: el commit (pausa de 500 ms o blur) siempre envía el valor normalizado. Antes se enviaba
  // el texto crudo ("2,5"), que los llamadores leen como 0. Normalizar en el commit, y no solo en
  // el blur, evita que quede crudo en el store mientras se edita.
  const { local, onChangeLocal, onBlurLocal } = useDebouncedInput(value, (v) => onChange(normalizarNumeroTexto(v)));
  // t-177: igual que MoneyInput -- filtrar cada tecla con una regex desincroniza el undo nativo
  // del navegador, así que se reemplaza por un historial manual.
  const historial = useUndoHistorial(local);

  const handleChange: React.ChangeEventHandler<HTMLInputElement> = (e) => {
    const filtrado = e.target.value.replace(/[^\d.,]/g, "");
    historial.registrar(filtrado);
    onChangeLocal(filtrado);
  };

  const handleKeyDown: React.KeyboardEventHandler<HTMLInputElement> = (e) => {
    const atajo = detectarAtajoDeshacer(e);
    if (!atajo) return;
    e.preventDefault();
    const valor = atajo === 'deshacer' ? historial.deshacer() : historial.rehacer();
    if (valor !== null) onChangeLocal(valor);
  };

  const handleBlur = () => {
    onChangeLocal(normalizarNumeroTexto(local));
    onBlurLocal();
  };

  // t-194 / O8: en mouse, el primer mouseup tras enfocar deshace la selección; se bloquea una vez.
  // La intercepción es solo para mouse (pointerType): en touch/pen no se toca nada, porque el
  // preventDefault sobre el toque emulado impedía editar cantidades en móvil. Con toque, el
  // foco deja la selección nativa del SO.
  const tipoPuntero = useRef<string>("");
  const seleccionPendiente = useRef(false);

  const handlePointerDown: React.PointerEventHandler<HTMLInputElement> = (e) => {
    tipoPuntero.current = e.pointerType;
  };

  const handleFocus: React.FocusEventHandler<HTMLInputElement> = (e) => {
    const tipo = tipoPuntero.current;
    tipoPuntero.current = "";
    // Sin puntero previo (teclado/Tab) o con mouse: seleccionar todo. Con touch/pen: no.
    if (tipo !== "" && tipo !== "mouse") return;
    seleccionPendiente.current = tipo === "mouse";
    e.target.select();
  };

  const handlePointerUp: React.PointerEventHandler<HTMLInputElement> = (e) => {
    if (!seleccionPendiente.current) return;
    seleccionPendiente.current = false;
    if (e.pointerType === "mouse") e.preventDefault();
  };

  return (
    <div className={`flex flex-col gap-2 ${className}`}>
      {label && (
        <label htmlFor={id} className="text-sm font-medium text-text-muted">
          {label}
        </label>
      )}
      <input
        id={id}
        type="text"
        inputMode="decimal"
        value={local}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        onBlur={handleBlur}
        onFocus={handleFocus}
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
        className={`w-full min-h-[44px] rounded-sm border bg-bg-paper px-3 font-mono ${error ? "border-error-stroke focus:border-error-stroke" : "border-border-subtle focus:border-brand"} focus:shadow-ring-focus style:font-size:[clamp(14px,4vw,16px)]`}
        aria-label={props["aria-label"] || "Cantidad"}
        {...props}
      />
      {error && (
        <p role="alert" className="text-xs text-error-text">
          {error}
        </p>
      )}
    </div>
  );
}
