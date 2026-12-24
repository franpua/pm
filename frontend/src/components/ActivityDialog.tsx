import { useCallback } from "react";
import { Modal } from "@/components/Modal";
import { api } from "@/lib/api";
import {
  DELETED_ACCOUNT,
  formatDateTime,
  type BoardData,
} from "@/lib/kanban";
import { useBoardQuery } from "@/lib/useBoardQuery";

type ActivityDialogProps = {
  board: BoardData;
  read: <T>(operation: () => Promise<T>) => Promise<T>;
  onClose: () => void;
};

export const ActivityDialog = ({ board, read, onClose }: ActivityDialogProps) => {
  const load = useCallback(
    () => read(() => api.listActivity(board.id)),
    [read, board.id]
  );
  const { data: activity, error } = useBoardQuery(load, board);

  return (
    <Modal
      title="Actividad"
      description="Últimos 100 cambios del tablero, los más recientes primero."
      onClose={onClose}
    >
      {(close) => (
        <>
          {error ? (
            <p role="alert" className="mt-4 text-sm text-red-700">
              {error}
            </p>
          ) : activity === null ? (
            <p role="status" className="mt-4 text-sm text-[var(--gray-text)]">
              Cargando la actividad...
            </p>
          ) : activity.length === 0 ? (
            <p className="mt-4 text-sm text-[var(--gray-text)]">
              Todavía no hay cambios.
            </p>
          ) : (
            <ol
              // Con foco para poder desplazar la lista con el teclado.
              tabIndex={0}
              aria-label="Cambios"
              className="mt-4 max-h-[50dvh] divide-y divide-[var(--stroke)] overflow-y-auto"
            >
              {activity.map((entry) => (
                <li key={entry.id} className="py-2 text-sm break-words">
                  <span className="font-semibold">
                    {entry.author ?? DELETED_ACCOUNT}
                  </span>{" "}
                  {entry.description}
                  <time
                    dateTime={entry.created_at}
                    className="block text-xs text-[var(--gray-text)]"
                  >
                    {formatDateTime(entry.created_at)}
                  </time>
                </li>
              ))}
            </ol>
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
