import { useState, type FormEvent } from "react";
import { api } from "@/lib/api";
import { requiredField } from "@/lib/requiredField";
import type { Save } from "@/lib/useMutations";
import { MAX_PASSWORD_LENGTH, passwordError, type User } from "@/lib/users";

type AccountViewProps = {
  user: User;
  save: Save;
};

const emptyForm = { current: "", next: "", repeated: "" };

const fields = [
  { name: "current", label: "Contraseña actual", autoComplete: "current-password" },
  { name: "next", label: "Nueva contraseña", autoComplete: "new-password" },
  { name: "repeated", label: "Repite la nueva contraseña", autoComplete: "new-password" },
] as const;

export const AccountView = ({ user, save }: AccountViewProps) => {
  const [form, setForm] = useState(emptyForm);
  const [error, setError] = useState("");
  const [isSaved, setIsSaved] = useState(false);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setIsSaved(false);
    const invalid =
      passwordError(form.next) ||
      (form.next === form.repeated ? "" : "Las contraseñas no coinciden.");
    setError(invalid);
    if (invalid) {
      return;
    }
    await save(
      () => api.changePassword(form.current, form.next),
      () => {
        setForm(emptyForm);
        setIsSaved(true);
      }
    );
  };

  return (
    <section className="panel mx-auto w-full max-w-md">
      <h2 className="font-display text-lg font-semibold">Cambiar contraseña</h2>
      <p className="mt-1 text-sm leading-6 text-[var(--gray-text)]">
        {user.username}, {user.is_admin ? "administrador" : "miembro"}. Al cambiar
        la contraseña se cerrarán tus sesiones en otros navegadores.
      </p>
      <form
        onSubmit={(event) => void handleSubmit(event)}
        className="mt-5 space-y-4"
      >
        {fields.map(({ name, label, autoComplete }) => (
          <label key={name} className="block text-sm font-semibold">
            {label}
            <input
              type="password"
              autoComplete={autoComplete}
              maxLength={MAX_PASSWORD_LENGTH}
              value={form[name]}
              onChange={(event) =>
                setForm({ ...form, [name]: event.target.value })
              }
              className="field mt-2 w-full font-normal"
              {...requiredField}
            />
          </label>
        ))}
        {error && (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        )}
        {isSaved && (
          <p role="status" className="text-sm font-medium text-green-800">
            Contraseña actualizada.
          </p>
        )}
        <button type="submit" className="button-primary">
          Cambiar contraseña
        </button>
      </form>
    </section>
  );
};
