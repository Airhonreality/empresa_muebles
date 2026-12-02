"use client";

import { useState } from "react";
import { Button } from "@/components/veta/button";
import { EntityFields } from "@/components/veta/entity-fields";
import type { Cliente } from "@/lib/data";
import { useActualizarClienteMutation } from "@/lib/data/queries/clientes-compat";
import { usePendingGuard } from "@/lib/hooks/usePendingGuard";
import { useToast } from "@/components/veta/toast-provider";
import { clienteFormFields, datosClienteParaGuardar, valoresClienteDesde } from "@/lib/forms/cliente-form-spec";

export interface EditarClienteModalProps {
  cliente: Cliente;
  onClose: () => void;
  onSaved: () => void;
  actualizarCliente?: (
    id: string,
    partial: Partial<Pick<Cliente, "nombre" | "documento" | "telefono" | "email" | "domicilio">>,
  ) => Promise<Cliente | null>;
}

export function EditarClienteModal({ cliente, onClose, onSaved, actualizarCliente }: EditarClienteModalProps) {
  const actualizarClienteMut = useActualizarClienteMutation();
  const { mostrarError } = useToast();
  const { guard: guardGuardar, isPending: guardando } = usePendingGuard();

  const [form, setForm] = useState(() => valoresClienteDesde(cliente));

  const guardar = async () => {
    const datos = datosClienteParaGuardar(form)
    if (!datos.nombre) return
    const actualizar = actualizarCliente ?? ((id: string, partial: Partial<Pick<Cliente, "nombre" | "documento" | "telefono" | "email" | "domicilio">>) => actualizarClienteMut.mutateAsync({ id, patch: partial }))
    const promesa = actualizar(cliente.id, datos)
    onClose()
    try {
      const actualizado = await promesa
      if (!actualizado) {
        mostrarError("No se pudo actualizar el cliente.")
        return
      }
      onSaved()
    } catch (e) {
      mostrarError(e instanceof Error ? e.message : "No se pudo actualizar el cliente.")
    }
  }

  const set = (campo: keyof typeof form, valor: string) => {
    setForm((prev) => ({ ...prev, [campo]: valor }))
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4" role="dialog" aria-modal="true" aria-labelledby="editar-cliente-title">
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-lg border border-border-subtle bg-bg-paper p-6 shadow-lg">
        <div className="mb-5 flex items-center justify-between">
          <h2 id="editar-cliente-title" className="font-display text-lg font-semibold text-text-heading">
            Editar cliente
          </h2>
          <Button variant="ghost" size="md" onClick={onClose} aria-label="Cerrar">✕</Button>
        </div>

        <EntityFields
          className="space-y-4"
          fields={clienteFormFields}
          values={form}
          onChange={(campo, valor) => set(campo, valor)}
        />

        <div className="mt-6 flex justify-end gap-3">
          <Button variant="ghost" size="md" onClick={onClose} disabled={guardando}>
            Cancelar
          </Button>
          <Button
            variant="primary"
            size="md"
            onClick={() => guardGuardar(guardar)}
            disabled={!form.nombre.trim() || guardando}
            loading={guardando}
          >
            Guardar cambios
          </Button>
        </div>
      </div>
    </div>
  );
}