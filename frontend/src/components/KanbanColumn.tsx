import clsx from "clsx";
import { useRef, useState } from "react";
import { useDroppable } from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { MAX_COLUMN_TITLE_LENGTH, type Card, type Column } from "@/lib/kanban";
import { KanbanCard } from "@/components/KanbanCard";
import { NewCardForm } from "@/components/NewCardForm";

type KanbanColumnProps = {
  column: Column;
  cards: Card[];
  // Las posiciones se calculan sobre el tablero confirmado por el servidor.
  dragDisabled: boolean;
  onRename: (columnId: string, title: string) => Promise<boolean>;
  onAddCard: (columnId: string, title: string, details: string) => Promise<boolean>;
  onDeleteCard: (cardId: string) => Promise<boolean>;
  onUpdateCard: (
    cardId: string,
    title: string,
    details: string
  ) => Promise<boolean>;
};

export const KanbanColumn = ({
  column,
  cards,
  dragDisabled,
  onRename,
  onAddCard,
  onDeleteCard,
  onUpdateCard,
}: KanbanColumnProps) => {
  const [titleDraft, setTitleDraft] = useState<string | null>(null);
  const skipRenameRef = useRef(false);
  const { setNodeRef, isOver } = useDroppable({ id: column.id });

  const handleRename = async () => {
    if (titleDraft === null) {
      return;
    }
    if (titleDraft.trim() === column.title) {
      setTitleDraft(null);
      return;
    }
    if (await onRename(column.id, titleDraft)) {
      setTitleDraft(null);
    }
  };

  return (
    <section
      ref={setNodeRef}
      className={clsx(
        "flex min-h-[520px] flex-col rounded-3xl border border-[var(--stroke)] bg-[var(--surface-strong)] p-4 shadow-[var(--shadow)] transition",
        isOver && "ring-2 ring-[var(--accent-yellow)]"
      )}
      data-testid={`column-${column.id}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="w-full">
          <div className="flex items-center gap-3">
            <div className="h-2 w-10 rounded-full bg-[var(--accent-yellow)]" />
            <span className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--gray-text)]">
              {cards.length} {cards.length === 1 ? "tarjeta" : "tarjetas"}
            </span>
          </div>
          <input
            value={titleDraft ?? column.title}
            onChange={(event) => setTitleDraft(event.target.value)}
            onBlur={() => {
              if (skipRenameRef.current) {
                skipRenameRef.current = false;
                return;
              }
              void handleRename();
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.currentTarget.blur();
              }
              if (event.key === "Escape") {
                skipRenameRef.current = true;
                setTitleDraft(null);
                event.currentTarget.blur();
              }
            }}
            className="mt-3 w-full rounded-md bg-transparent font-display text-lg font-semibold text-[var(--navy-dark)] outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary-blue)]"
            aria-label="Nombre de la columna"
            maxLength={MAX_COLUMN_TITLE_LENGTH}
          />
        </div>
      </div>
      <div className="mt-4 flex flex-1 flex-col gap-3">
        <SortableContext
          items={column.cardIds}
          strategy={verticalListSortingStrategy}
          disabled={dragDisabled}
        >
          {cards.map((card) => (
            <KanbanCard
              key={card.id}
              card={card}
              onDelete={onDeleteCard}
              onUpdate={onUpdateCard}
            />
          ))}
        </SortableContext>
        {cards.length === 0 && (
          <div className="flex flex-1 items-center justify-center rounded-2xl border border-dashed border-[var(--stroke)] px-3 py-6 text-center text-xs font-semibold uppercase tracking-[0.2em] text-[var(--gray-text)]">
            Suelta una tarjeta aquí
          </div>
        )}
      </div>
      <NewCardForm
        onAdd={(title, details) => onAddCard(column.id, title, details)}
      />
    </section>
  );
};
