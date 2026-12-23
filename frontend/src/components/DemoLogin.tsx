"use client";

import { useState, type FormEvent } from "react";
import { requiredField } from "@/lib/requiredField";

type DemoLoginProps = {
  onLogin: (username: string, password: string) => Promise<void>;
  notice?: string;
};

export const DemoLogin = ({ onLogin, notice }: DemoLoginProps) => {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setIsSubmitting(true);
    try {
      await onLogin(username, password);
    } catch (loginError) {
      setError(
        loginError instanceof Error
          ? loginError.message
          : "No se pudo iniciar sesión. Inténtalo de nuevo."
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <main className="relative flex min-h-dvh items-center justify-center px-6 py-12">
      <section className="w-full max-w-md rounded-[32px] border border-[var(--stroke)] bg-white/90 p-8 shadow-[var(--shadow)] backdrop-blur">
        <p className="text-xs font-semibold uppercase tracking-[0.3em] text-[var(--gray-text)]">
          Tablero de proyecto
        </p>
        <h1 className="mt-3 font-display text-3xl font-semibold text-[var(--navy-dark)]">
          Iniciar sesión
        </h1>
        <p className="mt-3 text-sm leading-6 text-[var(--gray-text)]">
          Introduce tus credenciales para acceder al tablero Kanban.
        </p>

        {notice && (
          <p role="status" className="mt-4 text-sm font-medium text-amber-800">
            {notice}
          </p>
        )}

        <form onSubmit={handleSubmit} className="mt-8 space-y-5">
          <div>
            <label
              htmlFor="username"
              className="mb-2 block text-sm font-semibold text-[var(--navy-dark)]"
            >
              Usuario
            </label>
            <input
              id="username"
              name="username"
              autoComplete="username"
              maxLength={100}
              value={username}
              onChange={(event) => {
                setUsername(event.target.value);
                setError("");
              }}
              className="w-full rounded-xl border border-[var(--stroke)] bg-white px-4 py-3 text-sm text-[var(--navy-dark)] outline-none transition focus:border-[var(--primary-blue)]"
              {...requiredField}
            />
          </div>

          <div>
            <label
              htmlFor="password"
              className="mb-2 block text-sm font-semibold text-[var(--navy-dark)]"
            >
              Contraseña
            </label>
            <input
              id="password"
              name="password"
              type="password"
              autoComplete="current-password"
              maxLength={200}
              value={password}
              onChange={(event) => {
                setPassword(event.target.value);
                setError("");
              }}
              className="w-full rounded-xl border border-[var(--stroke)] bg-white px-4 py-3 text-sm text-[var(--navy-dark)] outline-none transition focus:border-[var(--primary-blue)]"
              {...requiredField}
            />
          </div>

          {error && (
            <p role="alert" className="text-sm font-medium text-red-700">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full rounded-full bg-[var(--secondary-purple)] px-5 py-3 text-sm font-semibold text-white transition hover:brightness-110"
          >
            {isSubmitting ? "Iniciando sesión..." : "Entrar"}
          </button>
        </form>

        <p className="mt-6 rounded-xl bg-[var(--surface)] p-4 text-xs leading-5 text-[var(--gray-text)]">
          La sesión se valida en el servidor. Esta cuenta es solo para uso local
          y no está diseñada para producción.
        </p>
      </section>
    </main>
  );
};
