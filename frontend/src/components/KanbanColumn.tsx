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
  onDeleteCard: (cardId: string) => void;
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

  const cardCount = `${cards.length} ${cards.length === 1 ? "tarjeta" : "tarjetas"}`;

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
        "flex min-w-0 flex-col rounded-2xl border border-t-4 border-[var(--stroke)] border-t-[var(--accent-yellow)] bg-[var(--surface-strong)] p-3 transition sm:min-h-[260px] lg:min-h-[420px] xl:min-h-[var(--panel-height)]",
        isOver && "ring-2 ring-[var(--accent-yellow)]"
      )}
      data-testid={`column-${column.id}`}
    >
      <div className="flex items-center gap-2">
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
          className="min-w-0 flex-1 rounded-md bg-transparent px-1 py-0.5 font-display text-base font-semibold text-[var(--navy-dark)] outline-none transition hover:bg-[var(--surface)] focus-visible:ring-2 focus-visible:ring-[var(--primary-blue)]"
          title="Cambiar el nombre de la columna"
          aria-label="Nombre de la columna"
          maxLength={MAX_COLUMN_TITLE_LENGTH}
        />
        <span
          title={cardCount}
          className="rounded-full bg-[var(--surface)] px-2 py-0.5 text-xs font-semibold text-[var(--gray-text)]"
        >
          <span aria-hidden="true">{cards.length}</span>
          <span className="sr-only">{cardCount}</span>
        </span>
      </div>
      <div className="mt-3 flex flex-1 flex-col gap-2">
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
          <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-[var(--stroke)] px-3 py-6 text-center text-xs font-medium text-[var(--gray-text)]">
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
