import { useCallback, useState } from "react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { DeleteIcon } from "@/components/Icons";
import { Modal } from "@/components/Modal";
import {
  SubtasksSection,
  type SubtaskActions,
} from "@/components/SubtasksSection";
import { api } from "@/lib/api";
import {
  DELETED_ACCOUNT,
  MAX_COMMENT_LENGTH,
  formatDateTime,
  type BoardData,
  type Card,
} from "@/lib/kanban";
import { requiredField } from "@/lib/requiredField";
import { useBoardQuery } from "@/lib/useBoardQuery";

type CardDialogProps = SubtaskActions & {
  board: BoardData;
  card: Card;
  currentUserId: string;
  isPending: boolean;
  errorMessage: string;
  read: <T>(operation: () => Promise<T>) => Promise<T>;
  onAddComment: (body: string) => Promise<boolean>;
  onDeleteComment: (commentId: string) => void;
  onClose: () => void;
};

export const CardDialog = ({
  board,
  card,
  currentUserId,
  isPending,
  errorMessage,
  read,
  onAddComment,
  onDeleteComment,
  onClose,
  ...subtaskActions
}: CardDialogProps) => {
  const [body, setBody] = useState("");
  const [commentIdToDelete, setCommentIdToDelete] = useState<string | null>(null);
  const load = useCallback(
    () => read(() => api.listComments(board.id, card.id)),
    [read, board.id, card.id]
  );
  const { data: comments, error } = useBoardQuery(load, board);
  const isOwner = board.owner_id === currentUserId;

  return (
    <>
      <Modal
        title="Subtareas y comentarios"
        description={card.title}
        onClose={onClose}
      >
        {(close) => (
          <>
            <SubtasksSection
              subtasks={card.subtasks}
              isPending={isPending}
              {...subtaskActions}
            />
            <h3 className="mt-5 text-sm font-semibold">Comentarios</h3>
            {error ? (
              <p role="alert" className="mt-2 text-sm text-red-700">
                {error}
              </p>
            ) : comments === null ? (
              <p role="status" className="mt-2 text-sm text-[var(--gray-text)]">
                Cargando los comentarios...
              </p>
            ) : comments.length === 0 ? (
              <p className="mt-2 text-sm text-[var(--gray-text)]">
                Todavía no hay comentarios.
              </p>
            ) : (
              <ol
                // Con foco para poder desplazar la lista con el teclado.
                tabIndex={0}
                aria-label="Lista de comentarios"
                className="mt-1 max-h-[22dvh] divide-y divide-[var(--stroke)] overflow-y-auto"
              >
                {comments.map((comment) => {
                  const author = comment.author ?? DELETED_ACCOUNT;
                  return (
                    <li key={comment.id} className="py-2 text-sm">
                      <div className="flex min-h-7 items-center gap-2">
                        <span className="min-w-0 truncate font-semibold">
                          {author}
                        </span>
                        <time
                          dateTime={comment.created_at}
                          className="flex-1 text-xs text-[var(--gray-text)]"
                        >
                          {formatDateTime(comment.created_at)}
                        </time>
                        {(isOwner || comment.author_id === currentUserId) && (
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() => setCommentIdToDelete(comment.id)}
                            aria-label={`Eliminar comentario de ${author}`}
                            title="Eliminar"
                            className="button-icon"
                          >
                            <DeleteIcon />
                          </button>
                        )}
                      </div>
                      <p className="break-words whitespace-pre-wrap text-[var(--gray-text)]">
                        {comment.body}
                      </p>
                    </li>
                  );
                })}
              </ol>
            )}
            <form
              onSubmit={(event) => {
                event.preventDefault();
                if (body.trim()) {
                  void onAddComment(body.trim()).then((added) => {
                    if (added) {
                      setBody("");
                    }
                  });
                }
              }}
              className="mt-3 space-y-3"
            >
              <textarea
                value={body}
                onChange={(event) => setBody(event.target.value)}
                aria-label="Nuevo comentario"
                placeholder="Escribe un comentario"
                maxLength={MAX_COMMENT_LENGTH}
                rows={2}
                className="field w-full resize-none"
                {...requiredField}
              />
              {errorMessage && (
                <p role="alert" className="text-sm text-red-700">
                  {errorMessage}
                </p>
              )}
              <div className="flex justify-end gap-2">
                <button type="button" onClick={close} className="button-secondary">
                  Cerrar
                </button>
                <button type="submit" disabled={isPending} className="button-primary">
                  Comentar
                </button>
              </div>
            </form>
          </>
        )}
      </Modal>
      {commentIdToDelete && (
        <ConfirmDialog
          title="Eliminar comentario"
          description="Esta acción no se puede deshacer."
          onConfirm={() => onDeleteComment(commentIdToDelete)}
          onClose={() => setCommentIdToDelete(null)}
        />
      )}
    </>
  );
};
