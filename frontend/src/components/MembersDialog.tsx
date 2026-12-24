import { useState } from "react";
import { CloseIcon } from "@/components/Icons";
import { Modal } from "@/components/Modal";
import type { Member } from "@/lib/kanban";
import { requiredField } from "@/lib/requiredField";
import { MAX_USERNAME_LENGTH } from "@/lib/users";

type MembersDialogProps = {
  members: Member[];
  ownerId: string;
  // Solo el propietario añade y retira personas.
  canManage: boolean;
  isPending: boolean;
  errorMessage: string;
  onAdd: (username: string) => Promise<boolean>;
  onRemove: (userId: string) => void;
  onClose: () => void;
};

export const MembersDialog = ({
  members,
  ownerId,
  canManage,
  isPending,
  errorMessage,
  onAdd,
  onRemove,
  onClose,
}: MembersDialogProps) => {
  const [username, setUsername] = useState("");

  return (
    <Modal
      title="Compartir tablero"
      description={
        canManage
          ? "Quien tenga acceso puede cambiar tarjetas y columnas. Al retirarlo, sus tarjetas quedan sin responsable."
          : "Solo el propietario puede añadir o retirar personas."
      }
      onClose={onClose}
    >
      {(close) => (
        <>
          <ul className="mt-4 divide-y divide-[var(--stroke)]">
            {members.map((member) => (
              <li key={member.id} className="flex min-h-11 items-center gap-2 text-sm">
                <span className="min-w-0 flex-1 font-semibold break-words">
                  {member.username}
                </span>
                {member.id === ownerId ? (
                  <span className="text-[var(--gray-text)]">Propietario</span>
                ) : (
                  canManage && (
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => onRemove(member.id)}
                      aria-label={`Retirar a ${member.username}`}
                      title="Retirar"
                      className="button-icon"
                    >
                      <CloseIcon />
                    </button>
                  )
                )}
              </li>
            ))}
          </ul>
          {canManage && (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                if (username.trim()) {
                  void onAdd(username.trim()).then((added) => {
                    if (added) {
                      setUsername("");
                    }
                  });
                }
              }}
              className="mt-3 flex gap-2"
            >
              <input
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                aria-label="Usuario con quien compartir"
                placeholder="Nombre de usuario"
                autoComplete="off"
                maxLength={MAX_USERNAME_LENGTH}
                className="field min-w-0 flex-1"
                {...requiredField}
              />
              <button type="submit" disabled={isPending} className="button-primary">
                Añadir
              </button>
            </form>
          )}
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
