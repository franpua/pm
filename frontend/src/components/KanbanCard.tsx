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
import { requiredField } from "@/lib/requiredField";
import { CloseIcon, DeleteIcon, EditIcon, GripIcon } from "@/components/Icons";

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
  } = useSortable({
    id: card.id,
    // Por defecto dnd-kit anuncia "sortable".
    attributes: { roleDescription: "tarjeta ordenable" },
  });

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
        "rounded-xl border border-[var(--stroke)] bg-white p-3 shadow-[0_2px_6px_rgba(3,33,71,0.06)]",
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
            className="w-full rounded-lg border border-[var(--stroke)] px-2 py-1.5 text-xs text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)]"
            {...requiredField}
          />
          <textarea
            value={details}
            onChange={(event) => setDetails(event.target.value)}
            aria-label={`Detalles de ${card.title}`}
            maxLength={MAX_CARD_DETAILS_LENGTH}
            rows={3}
            className="w-full resize-none rounded-lg border border-[var(--stroke)] px-2 py-1.5 text-xs text-[var(--gray-text)] outline-none focus:border-[var(--primary-blue)]"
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
              onClick={() => {
                setTitle(card.title);
                setDetails(card.details);
                setIsEditing(false);
              }}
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
                onClick={() => {
                  setTitle(card.title);
                  setDetails(card.details);
                  setIsEditing(true);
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
