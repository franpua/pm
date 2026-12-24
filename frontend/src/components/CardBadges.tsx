import clsx from "clsx";
import {
  formatDueDate,
  isOverdue,
  priorityLabels,
  type Card,
  type Member,
} from "@/lib/kanban";

type CardBadgesProps = {
  // En la lista de tareas no se cargan etiquetas, subtareas ni responsable.
  card: Pick<Card, "priority" | "due_date"> &
    Partial<Pick<Card, "assignee_id" | "labels" | "subtasks">>;
  isDone: boolean;
  members?: Member[];
};

const badgeClass = "rounded-md px-1.5 py-0.5";

// La prioridad media es la habitual y no se muestra.
export const CardBadges = ({ card, isDone, members = [] }: CardBadgesProps) => {
  const { labels = [], subtasks = [] } = card;
  const assignee = members.find(({ id }) => id === card.assignee_id);
  if (
    card.priority === "medium" &&
    !card.due_date &&
    !assignee &&
    labels.length === 0 &&
    subtasks.length === 0
  ) {
    return null;
  }
  const overdue = isOverdue(card, isDone);
  return (
    <div className="mt-2 flex flex-wrap gap-1 text-[11px] leading-4 font-semibold">
      {card.priority !== "medium" && (
        <span
          className={clsx(
            badgeClass,
            card.priority === "high"
              ? "bg-[var(--accent-yellow)]/25 text-[var(--navy-dark)]"
              : "bg-[var(--surface)] text-[var(--gray-text)]"
          )}
        >
          Prioridad {priorityLabels[card.priority].toLowerCase()}
        </span>
      )}
      {card.due_date && (
        <span
          className={clsx(
            badgeClass,
            overdue
              ? "bg-red-50 text-red-700"
              : "bg-[var(--surface)] text-[var(--gray-text)]"
          )}
        >
          {overdue ? "Venció" : "Vence"} el {formatDueDate(card.due_date)}
        </span>
      )}
      {subtasks.length > 0 && (
        <span
          className={clsx(badgeClass, "bg-[var(--surface)] text-[var(--gray-text)]")}
        >
          {subtasks.filter(({ done }) => done).length} de{" "}
          {subtasks.length}{" "}
          {subtasks.length === 1 ? "subtarea" : "subtareas"}
        </span>
      )}
      {labels.map((label) => (
        <span
          key={label}
          title={`Etiqueta: ${label}`}
          className={clsx(
            badgeClass,
            "max-w-full truncate bg-[var(--secondary-purple)]/10 text-[var(--secondary-purple)]"
          )}
        >
          <span className="sr-only">Etiqueta: </span>
          {label}
        </span>
      ))}
      {assignee && (
        <span
          title={`Responsable: ${assignee.username}`}
          className={clsx(
            badgeClass,
            "max-w-full truncate bg-[var(--primary-blue)]/15 text-[var(--navy-dark)]"
          )}
        >
          <span className="sr-only">Responsable: </span>
          {assignee.username}
        </span>
      )}
    </div>
  );
};
