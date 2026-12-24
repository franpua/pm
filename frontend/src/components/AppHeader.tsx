import clsx from "clsx";
import { LogoutIcon } from "@/components/Icons";
import type { User } from "@/lib/users";

export type View = "board" | "tasks" | "boards" | "users" | "account";

type AppHeaderProps = {
  title: string;
  user: User;
  view: View;
  hasBoard: boolean;
  status: string;
  isLoggingOut: boolean;
  onNavigate: (view: View) => void;
  onLogout: () => void;
};

export const AppHeader = ({
  title,
  user,
  view,
  hasBoard,
  status,
  isLoggingOut,
  onNavigate,
  onLogout,
}: AppHeaderProps) => {
  const links: { view: View; label: string }[] = [
    ...(hasBoard ? [{ view: "board" as const, label: "Tablero" }] : []),
    { view: "tasks", label: "Mis tareas" },
    { view: "boards", label: "Tableros" },
    ...(user.is_admin ? [{ view: "users" as const, label: "Usuarios" }] : []),
    { view: "account", label: "Mi cuenta" },
  ];

  return (
    <header className="flex min-h-14 flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-[var(--stroke)] bg-white px-4 py-2">
      <h1
        title={title}
        className="max-w-full truncate font-display text-xl font-semibold text-[var(--navy-dark)] md:max-w-72"
      >
        {title}
      </h1>
      <nav aria-label="Principal" className="flex flex-wrap gap-1">
        {links.map((link) => (
          <button
            key={link.view}
            type="button"
            aria-current={link.view === view ? "page" : undefined}
            onClick={() => onNavigate(link.view)}
            className={clsx(
              "rounded-full px-3 py-1.5 text-sm font-semibold transition",
              link.view === view
                ? "bg-[var(--navy-dark)] text-white"
                : "text-[var(--gray-text)] hover:bg-[var(--surface)] hover:text-[var(--navy-dark)]"
            )}
          >
            {link.label}
          </button>
        ))}
      </nav>
      {/* En la cabecera, el aviso no desplaza el tablero al aparecer. */}
      <div className="order-last w-full text-xs text-[var(--gray-text)] empty:hidden lg:order-none lg:w-auto lg:flex-1">
        {status && <p role="status">{status}</p>}
      </div>
      <p className="ml-auto max-w-48 truncate text-sm text-[var(--gray-text)]">
        <span className="sr-only">Sesión iniciada como </span>
        <span className="font-semibold text-[var(--navy-dark)]">
          {user.username}
        </span>
      </p>
      <button
        type="button"
        onClick={onLogout}
        disabled={isLoggingOut}
        title="Cerrar sesión"
        className="relative flex items-center gap-2 rounded-full border border-[var(--stroke)] px-3 py-1.5 text-sm font-semibold text-[var(--gray-text)] transition hover:border-[var(--primary-blue)] hover:text-[var(--navy-dark)] disabled:cursor-wait disabled:opacity-60"
      >
        <LogoutIcon />
        <span className="max-sm:sr-only">
          {isLoggingOut ? "Cerrando sesión..." : "Cerrar sesión"}
        </span>
      </button>
    </header>
  );
};
