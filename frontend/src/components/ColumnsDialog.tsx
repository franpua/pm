import { useState } from "react";
import { DeleteIcon, DownIcon, UpIcon } from "@/components/Icons";
import { Modal } from "@/components/Modal";
import { MAX_COLUMN_TITLE_LENGTH, type Column } from "@/lib/kanban";
import { requiredField } from "@/lib/requiredField";

type ColumnsDialogProps = {
  columns: Column[];
  isPending: boolean;
  // El aviso general queda detrás del diálogo.
  errorMessage: string;
  onAdd: (title: string) => Promise<boolean>;
  onMove: (columnId: string, position: number) => void;
  onDelete: (columnId: string) => void;
  onClose: () => void;
};

export const ColumnsDialog = ({
  columns,
  isPending,
  errorMessage,
  onAdd,
  onMove,
  onDelete,
  onClose,
}: ColumnsDialogProps) => {
  const [title, setTitle] = useState("");

  return (
    <Modal
      title="Editar columnas"
      description="La última columna representa el trabajo terminado. Solo se pueden eliminar columnas sin tarjetas."
      onClose={onClose}
    >
      {(close) => (
        <>
          <ol className="mt-4 divide-y divide-[var(--stroke)]">
            {columns.map((column, index) => (
              <li key={column.id} className="flex items-center gap-1 py-2">
                <span className="min-w-0 flex-1 text-sm font-semibold break-words">
                  {column.title}
                </span>
                <button
                  type="button"
                  disabled={isPending || index === 0}
                  onClick={() => onMove(column.id, index - 1)}
                  aria-label={`Adelantar ${column.title}`}
                  title="Adelantar"
                  className="button-icon"
                >
                  <UpIcon />
                </button>
                <button
                  type="button"
                  disabled={isPending || index === columns.length - 1}
                  onClick={() => onMove(column.id, index + 1)}
                  aria-label={`Retrasar ${column.title}`}
                  title="Retrasar"
                  className="button-icon"
                >
                  <DownIcon />
                </button>
                <button
                  type="button"
                  disabled={
                    isPending || columns.length === 1 || column.cardIds.length > 0
                  }
                  onClick={() => onDelete(column.id)}
                  aria-label={`Eliminar columna ${column.title}`}
                  title="Eliminar"
                  className="button-icon"
                >
                  <DeleteIcon />
                </button>
              </li>
            ))}
          </ol>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (title.trim()) {
                void onAdd(title.trim()).then((added) => {
                  if (added) {
                    setTitle("");
                  }
                });
              }
            }}
            className="mt-3 flex gap-2"
          >
            <input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              aria-label="Nombre de la nueva columna"
              placeholder="Nueva columna"
              maxLength={MAX_COLUMN_TITLE_LENGTH}
              className="field min-w-0 flex-1"
              {...requiredField}
            />
            <button type="submit" disabled={isPending} className="button-primary">
              Añadir
            </button>
          </form>
          {errorMessage && (
            <p role="alert" className="mt-3 text-sm text-red-700">
              {errorMessage}
            </p>
          )}
          <div className="mt-5 flex justify-end">
            <button type="button" onClick={close} className="button-secondary">
              Cerrar
            </button>
          </div>
        </>
      )}
    </Modal>
  );
};
