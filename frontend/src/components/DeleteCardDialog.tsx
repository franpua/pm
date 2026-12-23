import { useEffect, useRef } from "react";
import { DeleteIcon } from "@/components/Icons";

type DeleteCardDialogProps = {
  cardTitle: string;
  onConfirm: () => void;
  onClose: () => void;
};

// Sustituye a window.confirm, cuyos botones salen en el idioma del navegador.
export const DeleteCardDialog = ({
  cardTitle,
  onConfirm,
  onClose,
}: DeleteCardDialogProps) => {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    dialogRef.current?.showModal();
  }, []);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="delete-card-title"
      aria-describedby="delete-card-description"
      onClose={onClose}
      className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-2xl bg-white p-6 text-[var(--navy-dark)] shadow-[var(--shadow)] backdrop:bg-[var(--navy-dark)]/40"
    >
      <h2 id="delete-card-title" className="font-display text-lg font-semibold">
        Eliminar tarjeta
      </h2>
      <p
        id="delete-card-description"
        className="mt-2 text-sm leading-6 break-words text-[var(--gray-text)]"
      >
        Se eliminará &quot;{cardTitle}&quot;. Esta acción no se puede deshacer.
      </p>
      <div className="mt-5 flex justify-end gap-2">
        <button
          type="button"
          // close() devuelve el foco al botón que abrió el diálogo.
          onClick={() => dialogRef.current?.close()}
          className="rounded-full border border-[var(--stroke)] px-4 py-2 text-sm font-semibold text-[var(--gray-text)] transition hover:text-[var(--navy-dark)]"
        >
          Cancelar
        </button>
        <button
          type="button"
          onClick={() => {
            onConfirm();
            dialogRef.current?.close();
          }}
          className="flex items-center gap-2 rounded-full bg-red-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-red-800"
        >
          <DeleteIcon />
          Eliminar
        </button>
      </div>
    </dialog>
  );
};
