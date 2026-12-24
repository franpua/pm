import { useEffect, useState, type FormEvent } from "react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { DeleteIcon, EditIcon } from "@/components/Icons";
import { api } from "@/lib/api";
import { MAX_BOARD_NAME_LENGTH, type BoardSummary } from "@/lib/kanban";
import { requiredField } from "@/lib/requiredField";
import type { Save } from "@/lib/useMutations";

type BoardsViewProps = {
  boards: BoardSummary[];
  currentUserId: string;
  save: Save;
  onOpen: (boardId: string) => void;
  onChange: (boards: BoardSummary[]) => void;
};

const progressText = ({ card_count, done_count }: BoardSummary) =>
  card_count === 0
    ? "Sin tarjetas"
    : `${done_count} de ${card_count} ${card_count === 1 ? "tarjeta completada" : "tarjetas completadas"}`;

export const BoardsView = ({
  boards,
  currentUserId,
  save,
  onOpen,
  onChange,
}: BoardsViewProps) => {
  const [newName, setNewName] = useState("");
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(
    null
  );
  const [boardToLeave, setBoardToLeave] = useState<BoardSummary | null>(null);
  const [boardToDelete, setBoardToDelete] = useState<BoardSummary | null>(null);

  // Los recuentos cambian al trabajar en un tablero: se piden al entrar, tras
  // guardar lo pendiente.
  useEffect(() => {
    void save(api.listBoards, onChange);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleCreate = async (event: FormEvent) => {
    event.preventDefault();
    const name = newName.trim();
    if (!name) {
      return;
    }
    await save(
      async () => {
        const board = await api.createBoard(name);
        return { id: board.id, boards: await api.listBoards() };
      },
      (created) => {
        onChange(created.boards);
        onOpen(created.id);
      }
    );
  };

  const handleRename = async (event: FormEvent) => {
    event.preventDefault();
    const name = renaming?.name.trim();
    if (!renaming || !name) {
      return;
    }
    await save(
      async () => {
        await api.renameBoard(renaming.id, name);
        return api.listBoards();
      },
      (updated) => {
        onChange(updated);
        setRenaming(null);
      }
    );
  };

  return (
    <div className="mx-auto w-full max-w-5xl space-y-4">
      <form
        onSubmit={(event) => void handleCreate(event)}
        className="panel flex flex-wrap items-end gap-3"
      >
        <label className="min-w-52 flex-1 text-sm font-semibold">
          Nombre del nuevo tablero
          <input
            value={newName}
            onChange={(event) => setNewName(event.target.value)}
            maxLength={MAX_BOARD_NAME_LENGTH}
            placeholder="Por ejemplo, Lanzamiento de la web"
            className="field mt-2 w-full font-normal"
            {...requiredField}
          />
        </label>
        <button type="submit" className="button-primary">
          Crear tablero
        </button>
      </form>

      {boards.length === 0 && (
        <p className="panel text-sm text-[var(--gray-text)]">
          Todavía no tienes tableros. Crea el primero para empezar.
        </p>
      )}

      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {boards.map((board) => (
          <li
            key={board.id}
            className="panel flex min-w-0 flex-col gap-3 border-t-4 border-t-[var(--accent-yellow)]"
          >
            {renaming?.id === board.id ? (
              <form
                onSubmit={(event) => void handleRename(event)}
                className="space-y-2"
              >
                <input
                  autoFocus
                  value={renaming.name}
                  onChange={(event) =>
                    setRenaming({ id: board.id, name: event.target.value })
                  }
                  aria-label={`Nuevo nombre de ${board.name}`}
                  maxLength={MAX_BOARD_NAME_LENGTH}
                  className="field w-full"
                  {...requiredField}
                />
                <div className="flex gap-2">
                  <button type="submit" className="button-primary">
                    Guardar
                  </button>
                  <button
                    type="button"
                    onClick={() => setRenaming(null)}
                    className="button-secondary"
                  >
                    Cancelar
                  </button>
                </div>
              </form>
            ) : (
              <h2 className="font-display text-lg font-semibold break-words">
                {board.name}
              </h2>
            )}
            <div>
              {!board.is_owner && (
                <p className="mb-1 text-sm break-words text-[var(--gray-text)]">
                  Compartido por {board.owner}
                </p>
              )}
              <p className="text-sm text-[var(--gray-text)]">
                {progressText(board)}
              </p>
              <div
                aria-hidden="true"
                className="mt-2 h-1.5 overflow-hidden rounded-full bg-[var(--stroke)]"
              >
                <div
                  className="h-full bg-[var(--primary-blue)]"
                  style={{
                    width: `${board.card_count && (board.done_count / board.card_count) * 100}%`,
                  }}
                />
              </div>
            </div>
            <div className="mt-auto flex items-center gap-1">
              <button
                type="button"
                onClick={() => onOpen(board.id)}
                aria-label={`Abrir ${board.name}`}
                className="button-secondary mr-auto"
              >
                Abrir
              </button>
              {board.is_owner ? (
                <>
              <button
                type="button"
                onClick={() => setRenaming({ id: board.id, name: board.name })}
                aria-label={`Renombrar ${board.name}`}
                title="Renombrar"
                className="button-icon"
              >
                <EditIcon />
              </button>
              <button
                type="button"
                onClick={() => setBoardToDelete(board)}
                aria-label={`Eliminar ${board.name}`}
                title="Eliminar"
                className="button-icon"
              >
                <DeleteIcon />
              </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => setBoardToLeave(board)}
                  aria-label={`Abandonar ${board.name}`}
                  className="button-secondary"
                >
                  Abandonar
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>

      {boardToLeave && (
        <ConfirmDialog
          title="Abandonar tablero"
          description={`Dejarás de ver "${boardToLeave.name}" y tus tarjetas quedarán sin responsable. ${boardToLeave.owner} puede volver a compartirlo contigo.`}
          confirmLabel="Abandonar"
          onConfirm={() =>
            void save(async () => {
              await api.removeMember(boardToLeave.id, currentUserId);
              return api.listBoards();
            }, onChange)
          }
          onClose={() => setBoardToLeave(null)}
        />
      )}
      {boardToDelete && (
        <ConfirmDialog
          title="Eliminar tablero"
          description={`Se eliminará "${boardToDelete.name}" con todas sus columnas y tarjetas. Esta acción no se puede deshacer.`}
          onConfirm={() =>
            void save(async () => {
              await api.deleteBoard(boardToDelete.id);
              return api.listBoards();
            }, onChange)
          }
          onClose={() => setBoardToDelete(null)}
        />
      )}
    </div>
  );
};
