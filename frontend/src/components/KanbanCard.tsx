"use client";

import { useState, type FormEvent } from "react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import clsx from "clsx";
import {
  MAX_CARD_DETAILS_LENGTH,
  MAX_CARD_TITLE_LENGTH,
  type Card,
  type CardInput,
  type Member,
} from "@/lib/kanban";
import { requiredField } from "@/lib/requiredField";
import { CardBadges } from "@/components/CardBadges";
import { CardMetaFields } from "@/components/CardMetaFields";
import {
  CloseIcon,
  CommentIcon,
  DeleteIcon,
  EditIcon,
  GripIcon,
} from "@/components/Icons";

type KanbanCardProps = {
  card: Card;
  isDone: boolean;
  members: Member[];
  onDelete: (cardId: string) => void;
  onOpenCard: (cardId: string) => void;
  onUpdate: (cardId: string, changes: Partial<CardInput>) => Promise<boolean>;
};

export const KanbanCard = ({
  card,
  isDone,
  members,
  onDelete,
  onOpenCard,
  onUpdate,
}: KanbanCardProps) => {
  // null cuando no se está editando.
  const [draft, setDraft] = useState<CardInput | null>(null);
  // La tarjeta al empezar a editar: solo se envían los campos cambiados, para no
  // deshacer lo que otra persona haya guardado mientras tanto.
  const [original, setOriginal] = useState(card);
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: card.id,
    // Por defecto dnd-kit anuncia "sortable".
    attributes: { roleDescription: "tarjeta ordenable" },
  });

  const handleUpdate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!draft?.title.trim()) {
      return;
    }
    const edited: CardInput = {
      ...draft,
      title: draft.title.trim(),
      details: draft.details.trim(),
    };
    const changes: Partial<CardInput> = Object.fromEntries(
      Object.entries(edited).filter(
        ([field, value]) =>
          // Las etiquetas son una lista: se comparan por contenido.
          JSON.stringify(value) !==
          JSON.stringify(original[field as keyof CardInput])
      )
    );
    if (
      Object.keys(changes).length === 0 ||
      (await onUpdate(card.id, changes))
    ) {
      setDraft(null);
    }
  };

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <article
      ref={setNodeRef}
      style={style}
      className={clsx(
        "rounded-xl border border-[var(--stroke)] bg-white p-3 shadow-[0_2px_6px_rgba(3,33,71,0.06)]",
        "transition-all duration-150",
        isDragging && "opacity-60 shadow-[0_18px_32px_rgba(3,33,71,0.16)]"
      )}
      // El ratón arrastra desde toda la tarjeta; el teclado solo desde el asa.
      // Al editar no hay asa y las teclas del formulario no deben levantarla.
      {...(draft ? {} : listeners)}
      data-testid={`card-${card.id}`}
    >
      {draft ? (
        <form
          onSubmit={(event) => void handleUpdate(event)}
          className="space-y-3"
          onPointerDown={(event) => event.stopPropagation()}
        >
          <input
            value={draft.title}
            onChange={(event) => setDraft({ ...draft, title: event.target.value })}
            aria-label={`Título de ${card.title}`}
            maxLength={MAX_CARD_TITLE_LENGTH}
            className="w-full rounded-lg border border-[var(--stroke)] px-2 py-1.5 text-xs text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)]"
            {...requiredField}
          />
          <textarea
            value={draft.details}
            onChange={(event) =>
              setDraft({ ...draft, details: event.target.value })
            }
            aria-label={`Detalles de ${card.title}`}
            maxLength={MAX_CARD_DETAILS_LENGTH}
            rows={3}
            className="w-full resize-none rounded-lg border border-[var(--stroke)] px-2 py-1.5 text-xs text-[var(--gray-text)] outline-none focus:border-[var(--primary-blue)]"
          />
          <CardMetaFields
            labelSuffix={`de ${card.title}`}
            value={draft}
            members={members}
            onChange={setDraft}
          />
          <div className="flex gap-2">
            <button
              type="submit"
              className="flex-1 rounded-full bg-[var(--secondary-purple)] px-3 py-1.5 text-xs font-semibold text-white transition hover:brightness-110"
            >
              Guardar
            </button>
            <button
              type="button"
              onClick={() => setDraft(null)}
              aria-label="Cancelar"
              title="Cancelar"
              className="rounded-full border border-[var(--stroke)] p-1.5 text-[var(--gray-text)] transition hover:text-[var(--navy-dark)]"
            >
              <CloseIcon />
            </button>
          </div>
        </form>
      ) : (
        <>
          <h4 className="font-display text-sm leading-5 font-semibold break-words text-[var(--navy-dark)]">
            {card.title}
          </h4>
          {card.details && (
            <p className="mt-1 text-xs leading-5 break-words text-[var(--gray-text)]">
              {card.details}
            </p>
          )}
          <CardBadges card={card} isDone={isDone} members={members} />
          <div className="mt-2 -mb-1 flex items-center justify-between">
            <button
              ref={setActivatorNodeRef}
              type="button"
              {...attributes}
              aria-label={`Mover ${card.title}`}
              title="Mover"
              className="-ml-1.5 cursor-grab touch-none rounded-md p-1.5 text-[var(--gray-text)] transition hover:bg-[var(--surface)] hover:text-[var(--navy-dark)] focus-visible:outline-2 focus-visible:outline-[var(--primary-blue)]"
            >
              <GripIcon />
            </button>
            <div className="-mr-1.5 flex min-w-0 items-center">
              <button
                type="button"
                onClick={() => onOpenCard(card.id)}
                onPointerDown={(event) => event.stopPropagation()}
                className="button-icon flex items-center gap-1 text-xs font-semibold"
                aria-label={`Subtareas y comentarios de ${card.title} (${card.comment_count})`}
                title="Subtareas y comentarios"
              >
                <CommentIcon />
                {card.comment_count > 0 && card.comment_count}
              </button>
              <button
                type="button"
                onClick={() => {
                  setOriginal(card);
                  setDraft({
                    title: card.title,
                    details: card.details,
                    priority: card.priority,
                    due_date: card.due_date,
                    assignee_id: card.assignee_id,
                    labels: card.labels,
                  });
                }}
                onPointerDown={(event) => event.stopPropagation()}
                className="rounded-md p-1.5 text-[var(--gray-text)] transition hover:bg-[var(--surface)] hover:text-[var(--primary-blue)] focus-visible:outline-2 focus-visible:outline-[var(--primary-blue)]"
                aria-label={`Editar ${card.title}`}
                title="Editar"
              >
                <EditIcon />
              </button>
              <button
                type="button"
                onClick={() => onDelete(card.id)}
                onPointerDown={(event) => event.stopPropagation()}
                className="rounded-md p-1.5 text-[var(--gray-text)] transition hover:bg-red-50 hover:text-red-700 focus-visible:outline-2 focus-visible:outline-red-700"
                aria-label={`Eliminar ${card.title}`}
                title="Eliminar"
              >
                <DeleteIcon />
              </button>
            </div>
          </div>
        </>
      )}
    </article>
  );
};
