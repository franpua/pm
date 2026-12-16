"use client";

import { useState, type FormEvent } from "react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import clsx from "clsx";
import {
  MAX_CARD_DETAILS_LENGTH,
  MAX_CARD_TITLE_LENGTH,
  type Card,
} from "@/lib/kanban";

type KanbanCardProps = {
  card: Card;
  onDelete: (cardId: string) => void;
  onUpdate: (cardId: string, title: string, details: string) => Promise<boolean>;
};

export const KanbanCard = ({ card, onDelete, onUpdate }: KanbanCardProps) => {
  const [isEditing, setIsEditing] = useState(false);
  const [title, setTitle] = useState(card.title);
  const [details, setDetails] = useState(card.details);
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: card.id });

  const handleUpdate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (await onUpdate(card.id, title, details)) {
      setIsEditing(false);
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
        "rounded-2xl border border-transparent bg-white px-4 py-4 shadow-[0_12px_24px_rgba(3,33,71,0.08)]",
        "transition-all duration-150",
        isDragging && "opacity-60 shadow-[0_18px_32px_rgba(3,33,71,0.16)]"
      )}
      // El ratón arrastra desde toda la tarjeta; el teclado solo desde el asa.
      // Al editar no hay asa y las teclas del formulario no deben levantarla.
      {...(isEditing ? {} : listeners)}
      data-testid={`card-${card.id}`}
    >
      {isEditing ? (
        <form
          onSubmit={(event) => void handleUpdate(event)}
          className="space-y-3"
          onPointerDown={(event) => event.stopPropagation()}
        >
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            aria-label={`Título de ${card.title}`}
            maxLength={MAX_CARD_TITLE_LENGTH}
            className="w-full rounded-lg border border-[var(--stroke)] px-3 py-2 text-sm text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)]"
            required
          />
          <textarea
            value={details}
            onChange={(event) => setDetails(event.target.value)}
            aria-label={`Detalles de ${card.title}`}
            maxLength={MAX_CARD_DETAILS_LENGTH}
            rows={3}
            className="w-full resize-none rounded-lg border border-[var(--stroke)] px-3 py-2 text-sm text-[var(--gray-text)] outline-none focus:border-[var(--primary-blue)]"
          />
          <div className="flex gap-2">
            <button
              type="submit"
              className="rounded-full bg-[var(--secondary-purple)] px-3 py-1 text-xs font-semibold text-white"
            >
              Guardar
            </button>
            <button
              type="button"
              onClick={() => {
                setTitle(card.title);
                setDetails(card.details);
                setIsEditing(false);
              }}
              className="rounded-full border border-[var(--stroke)] px-3 py-1 text-xs font-semibold text-[var(--gray-text)]"
            >
              Cancelar
            </button>
          </div>
        </form>
      ) : (
        <>
          <h4 className="font-display text-base font-semibold text-[var(--navy-dark)]">
            {card.title}
          </h4>
          {card.details && (
            <p className="mt-2 text-sm leading-6 text-[var(--gray-text)]">
              {card.details}
            </p>
          )}
          <div className="mt-3 flex items-center justify-between border-t border-[var(--stroke)] pt-2">
            <button
              ref={setActivatorNodeRef}
              type="button"
              {...attributes}
              aria-label={`Mover ${card.title}`}
              title="Mover"
              className="-ml-1 cursor-grab rounded-md p-1 text-[var(--gray-text)] transition hover:bg-[var(--surface)] hover:text-[var(--navy-dark)] focus-visible:outline-2 focus-visible:outline-[var(--primary-blue)]"
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 16 16"
                className="h-4 w-4"
                fill="currentColor"
              >
                <circle cx="5.5" cy="3.5" r="1.25" />
                <circle cx="10.5" cy="3.5" r="1.25" />
                <circle cx="5.5" cy="8" r="1.25" />
                <circle cx="10.5" cy="8" r="1.25" />
                <circle cx="5.5" cy="12.5" r="1.25" />
                <circle cx="10.5" cy="12.5" r="1.25" />
              </svg>
            </button>
            <div className="-mr-1.5 flex min-w-0 items-center">
              <button
                type="button"
                onClick={() => {
                  setTitle(card.title);
                  setDetails(card.details);
                  setIsEditing(true);
                }}
                onPointerDown={(event) => event.stopPropagation()}
                className="rounded-full px-2 py-1 text-xs font-semibold text-[var(--primary-blue)] transition hover:bg-[var(--surface)]"
                aria-label={`Editar ${card.title}`}
              >
                Editar
              </button>
              <button
                type="button"
                onClick={() => {
                  // Borrar no se puede deshacer.
                  if (window.confirm(`¿Eliminar la tarjeta "${card.title}"?`)) {
                    onDelete(card.id);
                  }
                }}
                onPointerDown={(event) => event.stopPropagation()}
                className="rounded-full px-2 py-1 text-xs font-semibold text-[var(--gray-text)] transition hover:bg-[var(--surface)] hover:text-[var(--navy-dark)]"
                aria-label={`Eliminar ${card.title}`}
              >
                Eliminar
              </button>
            </div>
          </div>
        </>
      )}
    </article>
  );
};
