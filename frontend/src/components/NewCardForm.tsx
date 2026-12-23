import { useState, type FormEvent } from "react";
import { MAX_CARD_DETAILS_LENGTH, MAX_CARD_TITLE_LENGTH } from "@/lib/kanban";
import { requiredField } from "@/lib/requiredField";
import { AddIcon, CloseIcon } from "@/components/Icons";

const initialFormState = { title: "", details: "" };

type NewCardFormProps = {
  onAdd: (title: string, details: string) => Promise<boolean>;
};

export const NewCardForm = ({ onAdd }: NewCardFormProps) => {
  const [isOpen, setIsOpen] = useState(false);
  const [formState, setFormState] = useState(initialFormState);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!formState.title.trim()) {
      return;
    }
    setIsSubmitting(true);
    try {
      if (await onAdd(formState.title.trim(), formState.details.trim())) {
        setFormState(initialFormState);
        setIsOpen(false);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="mt-3">
      {isOpen ? (
        <form
          onSubmit={(event) => void handleSubmit(event)}
          className="space-y-3"
        >
          <input
            value={formState.title}
            onChange={(event) =>
              setFormState((prev) => ({ ...prev, title: event.target.value }))
            }
            placeholder="Título de la tarjeta"
            aria-label="Título de la nueva tarjeta"
            maxLength={MAX_CARD_TITLE_LENGTH}
            className="w-full rounded-xl border border-[var(--stroke)] bg-white px-3 py-2 text-sm font-medium text-[var(--navy-dark)] outline-none transition focus:border-[var(--primary-blue)]"
            {...requiredField}
          />
          <textarea
            value={formState.details}
            onChange={(event) =>
              setFormState((prev) => ({ ...prev, details: event.target.value }))
            }
            placeholder="Detalles"
            aria-label="Detalles de la nueva tarjeta"
            maxLength={MAX_CARD_DETAILS_LENGTH}
            rows={3}
            className="w-full resize-none rounded-xl border border-[var(--stroke)] bg-white px-3 py-2 text-sm text-[var(--gray-text)] outline-none transition focus:border-[var(--primary-blue)]"
          />
          <div className="flex items-center gap-2">
            <button
              type="submit"
              disabled={isSubmitting}
              className="flex-1 rounded-full bg-[var(--secondary-purple)] px-3 py-2 text-xs font-semibold text-white transition hover:brightness-110"
            >
              Añadir tarjeta
            </button>
            <button
              type="button"
              onClick={() => {
                setIsOpen(false);
                setFormState(initialFormState);
              }}
              aria-label="Cancelar"
              title="Cancelar"
              className="rounded-full border border-[var(--stroke)] p-2 text-[var(--gray-text)] transition hover:text-[var(--navy-dark)]"
            >
              <CloseIcon />
            </button>
          </div>
        </form>
      ) : (
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-[var(--stroke)] px-2 py-2 text-xs font-semibold text-[var(--navy-dark)] transition hover:border-[var(--primary-blue)] hover:bg-[var(--surface)]"
        >
          <AddIcon />
          Añadir una tarjeta
        </button>
      )}
    </div>
  );
};
