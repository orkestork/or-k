"use client";

import { deleteClientAction } from "@/lib/work/actions";
import { ConfirmNamedDeletion } from "@/components/work/shared/confirm-named-deletion";

export function DeleteClientButton({ id, name }: { id: string; name: string }) {
  return (
    <ConfirmNamedDeletion
      name={name}
      label="Eliminar cliente"
      fieldLabel="Nombre del cliente"
      detail="Si el cliente tiene registros vinculados, puedes desactivarlo para conservar su historial."
      onDelete={(confirmation) => deleteClientAction(id, confirmation)}
    />
  );
}
