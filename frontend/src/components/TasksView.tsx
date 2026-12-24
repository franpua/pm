import { useEffect, useState } from "react";
import { CardBadges } from "@/components/CardBadges";
import { api } from "@/lib/api";
import { groupTasks, type BoardSummary, type Task } from "@/lib/kanban";
import type { Save } from "@/lib/useMutations";

type TasksViewProps = {
  save: Save;
  onOpen: (boardId: string, cardId: string) => void;
  onBoardsChange: (boards: BoardSummary[]) => void;
};

// Trabajo pendiente de todos los tableros.
export const TasksView = ({ save, onOpen, onBoardsChange }: TasksViewProps) => {
  const [tasks, setTasks] = useState<Task[] | null>(null);

  // También se piden los tableros: una tarea puede ser de uno recién compartido.
  useEffect(() => {
    void save(
      async () => ({
        tasks: await api.listTasks(),
        boards: await api.listBoards(),
      }),
      (loaded) => {
        setTasks(loaded.tasks);
        onBoardsChange(loaded.boards);
      }
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!tasks) {
    return null;
  }

  return (
    <div className="mx-auto w-full max-w-3xl space-y-4">
      <p className="px-1 text-sm text-[var(--gray-text)]">
        Tarjetas sin terminar de tus tableros. De los compartidos, solo las que
        tienes asignadas.
      </p>
      {tasks.length === 0 && (
        <p className="panel text-sm text-[var(--gray-text)]">
          No tienes tareas pendientes.
        </p>
      )}
      {groupTasks(tasks).map((group) => (
        <section key={group.title} aria-label={group.title} className="panel">
          <h2 className="font-display text-lg font-semibold">
            {group.title}{" "}
            <span className="text-sm text-[var(--gray-text)]">
              ({group.tasks.length})
            </span>
          </h2>
          <ul className="mt-2 divide-y divide-[var(--stroke)]">
            {group.tasks.map((task) => (
              <li key={task.id} className="flex items-center gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold break-words">{task.title}</p>
                  <p className="text-xs break-words text-[var(--gray-text)]">
                    {task.board_name} · {task.column_title}
                  </p>
                  <CardBadges card={task} isDone={false} />
                </div>
                <button
                  type="button"
                  onClick={() => onOpen(task.board_id, task.id)}
                  aria-label={`Abrir ${task.title}`}
                  className="button-secondary shrink-0"
                >
                  Abrir
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
};
