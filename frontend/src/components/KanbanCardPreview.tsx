import type { Card } from "@/lib/kanban";

type KanbanCardPreviewProps = {
  card: Card;
};

export const KanbanCardPreview = ({ card }: KanbanCardPreviewProps) => (
  <article className="rounded-2xl border border-transparent bg-white px-4 py-4 shadow-[0_18px_32px_rgba(3,33,71,0.16)]">
    <h4 className="font-display text-base font-semibold text-[var(--navy-dark)]">
      {card.title}
    </h4>
    {card.details && (
      <p className="mt-2 text-sm leading-6 text-[var(--gray-text)]">
        {card.details}
      </p>
    )}
    {/* Pie solo visual para que la vista previa mida lo mismo que la tarjeta. */}
    <div
      aria-hidden="true"
      className="mt-3 flex items-center justify-between border-t border-[var(--stroke)] pt-2"
    >
      <svg viewBox="0 0 16 16" className="h-6 w-4 text-[var(--gray-text)]" fill="currentColor">
        <circle cx="5.5" cy="3.5" r="1.25" />
        <circle cx="10.5" cy="3.5" r="1.25" />
        <circle cx="5.5" cy="8" r="1.25" />
        <circle cx="10.5" cy="8" r="1.25" />
        <circle cx="5.5" cy="12.5" r="1.25" />
        <circle cx="10.5" cy="12.5" r="1.25" />
      </svg>
      <span className="-mr-1.5 flex text-xs font-semibold">
        <span className="px-2 py-1 text-[var(--primary-blue)]">Editar</span>
        <span className="px-2 py-1 text-[var(--gray-text)]">Eliminar</span>
      </span>
    </div>
  </article>
);
