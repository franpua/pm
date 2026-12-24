import { useEffect, useState, type FormEvent } from "react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Modal } from "@/components/Modal";
import { api } from "@/lib/api";
import { requiredField } from "@/lib/requiredField";
import type { Save } from "@/lib/useMutations";
import {
  MAX_PASSWORD_LENGTH,
  MAX_USERNAME_LENGTH,
  passwordError,
  usernameError,
  type UserSummary,
} from "@/lib/users";

type UsersViewProps = {
  currentUserId: string;
  save: Save;
};

type ResetPasswordDialogProps = {
  user: UserSummary;
  onSubmit: (password: string) => void;
  onClose: () => void;
};

const ResetPasswordDialog = ({
  user,
  onSubmit,
  onClose,
}: ResetPasswordDialogProps) => {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  return (
    <Modal
      title={`Restablecer la contraseña de ${user.username}`}
      description="Se cerrarán sus sesiones abiertas."
      onClose={onClose}
    >
      {(close) => (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const invalid = passwordError(password);
            setError(invalid);
            if (!invalid) {
              onSubmit(password);
              close();
            }
          }}
          className="mt-4 space-y-4"
        >
          <label className="block text-sm font-semibold">
            Nueva contraseña
            <input
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              maxLength={MAX_PASSWORD_LENGTH}
              className="field mt-2 w-full font-normal"
              {...requiredField}
            />
          </label>
          {error && (
            <p role="alert" className="text-sm text-red-700">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={close} className="button-secondary">
              Cancelar
            </button>
            <button type="submit" className="button-primary">
              Restablecer
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
};

export const UsersView = ({ currentUserId, save }: UsersViewProps) => {
  const [users, setUsers] = useState<UserSummary[]>([]);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [isAdmin, setIsAdmin] = useState(false);
  const [formError, setFormError] = useState("");
  const [userToReset, setUserToReset] = useState<UserSummary | null>(null);
  const [userToDelete, setUserToDelete] = useState<UserSummary | null>(null);

  useEffect(() => {
    void save(api.listUsers, setUsers);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleCreate = async (event: FormEvent) => {
    event.preventDefault();
    const invalid = usernameError(username) || passwordError(password);
    setFormError(invalid);
    if (invalid) {
      return;
    }
    await save(
      () => api.createUser(username.trim(), password, isAdmin),
      (updated) => {
        setUsers(updated);
        setUsername("");
        setPassword("");
        setIsAdmin(false);
      }
    );
  };

  return (
    <div className="mx-auto w-full max-w-5xl space-y-4">
      <form
        onSubmit={(event) => void handleCreate(event)}
        aria-label="Nuevo usuario"
        className="panel space-y-3"
      >
        <div className="flex flex-wrap items-end gap-3">
          <label className="min-w-44 flex-1 text-sm font-semibold">
            Nombre de usuario
            <input
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              autoComplete="off"
              maxLength={MAX_USERNAME_LENGTH}
              className="field mt-2 w-full font-normal"
              {...requiredField}
            />
          </label>
          <label className="min-w-44 flex-1 text-sm font-semibold">
            Contraseña inicial
            <input
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="new-password"
              maxLength={MAX_PASSWORD_LENGTH}
              className="field mt-2 w-full font-normal"
              {...requiredField}
            />
          </label>
          <label className="flex items-center gap-2 py-2 text-sm font-semibold">
            <input
              type="checkbox"
              checked={isAdmin}
              onChange={(event) => setIsAdmin(event.target.checked)}
              className="h-4 w-4 accent-[var(--secondary-purple)]"
            />
            Administrador
          </label>
          <button type="submit" className="button-primary">
            Crear usuario
          </button>
        </div>
        {formError && (
          <p role="alert" className="text-sm text-red-700">
            {formError}
          </p>
        )}
      </form>

      <div className="panel overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="text-xs text-[var(--gray-text)]">
            <tr>
              <th className="py-2 pr-4 font-semibold">Usuario</th>
              <th className="py-2 pr-4 font-semibold">Rol</th>
              <th className="py-2 pr-4 font-semibold">Tableros</th>
              <th className="py-2 font-semibold">Acciones</th>
            </tr>
          </thead>
          <tbody>
            {users.map((user) => (
              <tr key={user.id} className="border-t border-[var(--stroke)]">
                <td className="py-3 pr-4 font-semibold break-all">
                  {user.username}
                </td>
                <td className="py-3 pr-4">
                  {user.is_admin ? "Administrador" : "Miembro"}
                </td>
                <td className="py-3 pr-4">{user.board_count}</td>
                <td className="py-3">
                  {user.id === currentUserId ? (
                    <span className="text-[var(--gray-text)]">Tu cuenta</span>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          void save(
                            () =>
                              api.updateUser(user.id, {
                                is_admin: !user.is_admin,
                              }),
                            setUsers
                          )
                        }
                        aria-label={`${user.is_admin ? "Quitar administrador a" : "Hacer administrador a"} ${user.username}`}
                        className="button-secondary"
                      >
                        {user.is_admin
                          ? "Quitar administrador"
                          : "Hacer administrador"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setUserToReset(user)}
                        aria-label={`Restablecer la contraseña de ${user.username}`}
                        className="button-secondary"
                      >
                        Restablecer contraseña
                      </button>
                      <button
                        type="button"
                        onClick={() => setUserToDelete(user)}
                        aria-label={`Eliminar a ${user.username}`}
                        className="button-secondary hover:border-red-700 hover:text-red-700"
                      >
                        Eliminar
                      </button>
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {userToReset && (
        <ResetPasswordDialog
          user={userToReset}
          onSubmit={(newPassword) =>
            void save(
              () => api.updateUser(userToReset.id, { password: newPassword }),
              setUsers
            )
          }
          onClose={() => setUserToReset(null)}
        />
      )}
      {userToDelete && (
        <ConfirmDialog
          title="Eliminar usuario"
          description={`Se eliminará la cuenta "${userToDelete.username}" con todos sus tableros. Esta acción no se puede deshacer.`}
          onConfirm={() =>
            void save(() => api.deleteUser(userToDelete.id), setUsers)
          }
          onClose={() => setUserToDelete(null)}
        />
      )}
    </div>
  );
};
