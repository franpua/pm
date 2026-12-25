"use client";

import { useState, type FormEvent } from "react";
import { getErrorMessage } from "@/lib/errors";
import { requiredField } from "@/lib/requiredField";
import {
  MAX_PASSWORD_LENGTH,
  MAX_USERNAME_LENGTH,
  passwordError,
  usernameError,
} from "@/lib/users";

type AuthAction = (username: string, password: string) => Promise<void>;

type AuthScreenProps = {
  onLogin: AuthAction;
  onRegister: AuthAction;
  notice?: string;
};

const labelClass = "mb-2 block text-sm font-semibold text-[var(--navy-dark)]";

export const AuthScreen = ({ onLogin, onRegister, notice }: AuthScreenProps) => {
  const [isRegistering, setIsRegistering] = useState(false);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [repeated, setRepeated] = useState("");
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isRegistering) {
      const invalid =
        usernameError(username) ||
        passwordError(password) ||
        (password === repeated ? "" : "Las contraseñas no coinciden.");
      if (invalid) {
        setError(invalid);
        return;
      }
    }
    setError("");
    setIsSubmitting(true);
    try {
      await (isRegistering ? onRegister : onLogin)(username.trim(), password);
    } catch (submitError) {
      setError(getErrorMessage(submitError));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <main className="relative flex min-h-dvh items-center justify-center px-6 py-12">
      <section className="w-full max-w-md rounded-[32px] border border-[var(--stroke)] bg-white/90 p-8 shadow-[var(--shadow)] backdrop-blur">
        <p className="text-xs font-semibold uppercase tracking-[0.3em] text-[var(--gray-text)]">
          Gestor de proyectos
        </p>
        <h1 className="mt-3 font-display text-3xl font-semibold text-[var(--navy-dark)]">
          {isRegistering ? "Crear cuenta" : "Iniciar sesión"}
        </h1>
        <p className="mt-3 text-sm leading-6 text-[var(--gray-text)]">
          {isRegistering
            ? "Elige un nombre de usuario y una contraseña. Empezarás con un tablero vacío."
            : "Introduce tus credenciales para acceder a tus tableros."}
        </p>

        {notice && (
          <p role="status" className="mt-4 text-sm font-medium text-amber-800">
            {notice}
          </p>
        )}

        <form
          onSubmit={(event) => void handleSubmit(event)}
          onChange={() => setError("")}
          className="mt-8 space-y-5"
        >
          <div>
            <label htmlFor="username" className={labelClass}>
              Usuario
            </label>
            <input
              id="username"
              name="username"
              autoComplete="username"
              maxLength={MAX_USERNAME_LENGTH}
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              className="field w-full"
              {...requiredField}
            />
          </div>
          <div>
            <label htmlFor="password" className={labelClass}>
              Contraseña
            </label>
            <input
              id="password"
              name="password"
              type="password"
              autoComplete={isRegistering ? "new-password" : "current-password"}
              maxLength={MAX_PASSWORD_LENGTH}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="field w-full"
              {...requiredField}
            />
          </div>
          {isRegistering && (
            <div>
              <label htmlFor="repeated-password" className={labelClass}>
                Repite la contraseña
              </label>
              <input
                id="repeated-password"
                type="password"
                autoComplete="new-password"
                maxLength={MAX_PASSWORD_LENGTH}
                value={repeated}
                onChange={(event) => setRepeated(event.target.value)}
                className="field w-full"
                {...requiredField}
              />
            </div>
          )}

          {error && (
            <p role="alert" className="text-sm font-medium text-red-700">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={isSubmitting}
            className="button-primary w-full py-3"
          >
            {isRegistering
              ? isSubmitting
                ? "Creando cuenta..."
                : "Registrarme"
              : isSubmitting
                ? "Iniciando sesión..."
                : "Entrar"}
          </button>
        </form>

        <p className="mt-6 border-t border-[var(--stroke)] pt-5 text-center text-sm text-[var(--gray-text)]">
          {isRegistering ? "¿Ya tienes cuenta?" : "¿No tienes cuenta?"}
        </p>
        <button
          type="button"
          onClick={() => {
            setIsRegistering(!isRegistering);
            setPassword("");
            setRepeated("");
            setError("");
          }}
          className="mt-3 w-full rounded-full border border-[var(--secondary-purple)] px-4 py-3 text-sm font-semibold text-[var(--secondary-purple)] transition hover:bg-[var(--secondary-purple)]/10"
        >
          {isRegistering ? "Iniciar sesión" : "Crear una cuenta"}
        </button>
      </section>
    </main>
  );
};
