import { DeleteIcon, EditIcon, GripIcon } from "@/components/Icons";
import type { Card } from "@/lib/kanban";

type KanbanCardPreviewProps = {
  card: Card;
};

export const KanbanCardPreview = ({ card }: KanbanCardPreviewProps) => (
  <article className="rounded-xl border border-[var(--stroke)] bg-white p-3 shadow-[0_18px_32px_rgba(3,33,71,0.16)]">
    <h4 className="font-display text-sm leading-5 font-semibold break-words text-[var(--navy-dark)]">
      {card.title}
    </h4>
    {card.details && (
      <p className="mt-1 text-xs leading-5 break-words text-[var(--gray-text)]">
        {card.details}
      </p>
    )}
    {/* Pie solo visual para que la vista previa mida lo mismo que la tarjeta. */}
    <div
      aria-hidden="true"
      className="mt-2 -mb-1 flex items-center justify-between py-1.5 text-[var(--gray-text)]"
    >
      <GripIcon />
      <span className="flex gap-3">
        <EditIcon />
        <DeleteIcon />
      </span>
    </div>
  </article>
);
