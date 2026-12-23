import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Página no encontrada" };

export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-4 px-6 text-center">
      <h1 className="font-display text-3xl font-semibold text-[var(--navy-dark)]">
        Página no encontrada
      </h1>
      <p className="text-sm text-[var(--gray-text)]">
        La dirección que has abierto no existe.
      </p>
      <Link
        href="/"
        className="rounded-full bg-[var(--secondary-purple)] px-5 py-3 text-sm font-semibold text-white transition hover:brightness-110"
      >
        Volver al tablero
      </Link>
    </main>
  );
}
