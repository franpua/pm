import { useState } from "react";
import { DeleteIcon } from "@/components/Icons";
import { MAX_CARD_TITLE_LENGTH, type Subtask } from "@/lib/kanban";
import { requiredField } from "@/lib/requiredField";

export type SubtaskActions = {
  onAddSubtask: (title: string) => Promise<boolean>;
  onToggleSubtask: (subtaskId: string, done: boolean) => void;
  onDeleteSubtask: (subtaskId: string) => void;
};

type SubtasksSectionProps = SubtaskActions & {
  subtasks: Subtask[];
  isPending: boolean;
};

export const SubtasksSection = ({
  subtasks,
  isPending,
  onAddSubtask,
  onToggleSubtask,
  onDeleteSubtask,
}: SubtasksSectionProps) => {
  const [title, setTitle] = useState("");

  return (
    <section aria-label="Subtareas">
      <h3 className="mt-4 text-sm font-semibold">Subtareas</h3>
      {subtasks.length > 0 && (
        <ul className="mt-1 max-h-[18dvh] overflow-y-auto">
          {subtasks.map((subtask) => (
            <li key={subtask.id} className="flex min-h-8 items-center gap-2 text-sm">
              <label className="flex min-w-0 flex-1 items-center gap-2">
                <input
                  type="checkbox"
                  checked={subtask.done}
                  onChange={(event) =>
                    onToggleSubtask(subtask.id, event.target.checked)
                  }
                  className="h-4 w-4 shrink-0 accent-[var(--secondary-purple)]"
                />
                <span
                  className={
                    subtask.done
                      ? "min-w-0 break-words text-[var(--gray-text)] line-through"
                      : "min-w-0 break-words"
                  }
                >
                  {subtask.title}
                </span>
              </label>
              <button
                type="button"
                disabled={isPending}
                onClick={() => onDeleteSubtask(subtask.id)}
                aria-label={`Eliminar subtarea ${subtask.title}`}
                title="Eliminar"
                className="button-icon"
              >
                <DeleteIcon />
              </button>
            </li>
          ))}
        </ul>
      )}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (title.trim()) {
            void onAddSubtask(title.trim()).then((added) => {
              if (added) {
                setTitle("");
              }
            });
          }
        }}
        className="mt-2 flex gap-2"
      >
        <input
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          aria-label="Nueva subtarea"
          placeholder="Nueva subtarea"
          maxLength={MAX_CARD_TITLE_LENGTH}
          className="field min-w-0 flex-1"
          {...requiredField}
        />
        <button type="submit" disabled={isPending} className="button-secondary">
          Añadir
        </button>
      </form>
    </section>
  );
};
