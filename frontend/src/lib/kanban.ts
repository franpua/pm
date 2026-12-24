export type Priority = "low" | "medium" | "high";

// Lo que se edita de una tarjeta; due_date es AAAA-MM-DD o null.
export type CardInput = {
  title: string;
  details: string;
  priority: Priority;
  due_date: string | null;
  assignee_id: string | null;
  // En minúsculas, sin repetir y en orden, como las guarda el servidor.
  labels: string[];
};

export type Subtask = { id: string; title: string; done: boolean };

export type Card = CardInput & {
  id: string;
  comment_count: number;
  subtasks: Subtask[];
};

export type Comment = {
  id: string;
  // Ambos son null si se eliminó la cuenta.
  author_id: string | null;
  author: string | null;
  body: string;
  created_at: string;
};

export type Activity = {
  id: number;
  author: string | null;
  // Frase sin sujeto: "creó la tarjeta «X» en «Pendiente»".
  description: string;
  created_at: string;
};

export const DELETED_ACCOUNT = "Cuenta eliminada";

export type Column = {
  id: string;
  title: string;
  cardIds: string[];
};

export type Member = { id: string; username: string };

export type BoardData = {
  id: string;
  name: string;
  owner_id: string;
  // Personas con acceso, el propietario primero.
  members: Member[];
  columns: Column[];
  cards: Record<string, Card>;
};

export type BoardSummary = {
  id: string;
  name: string;
  card_count: number;
  // Tarjetas de la última columna, que representa el trabajo terminado.
  done_count: number;
  owner: string;
  is_owner: boolean;
};

// Tarjeta sin terminar en la lista de tareas de todos los tableros.
export type Task = Pick<Card, "id" | "title" | "priority" | "due_date"> & {
  board_id: string;
  board_name: string;
  column_title: string;
};

export const priorityLabels: Record<Priority, string> = {
  low: "Baja",
  medium: "Media",
  high: "Alta",
};

export const emptyCard: CardInput = {
  title: "",
  details: "",
  priority: "medium",
  due_date: null,
  assignee_id: null,
  labels: [],
};

// Deben coincidir con los límites de backend/app/schemas.py.
export const MAX_BOARD_NAME_LENGTH = 100;
export const MAX_COLUMN_TITLE_LENGTH = 100;
export const MAX_CARD_TITLE_LENGTH = 200;
export const MAX_CARD_DETAILS_LENGTH = 5000;
export const MAX_COMMENT_LENGTH = 2000;
export const MAX_LABELS = 10;
export const MAX_LABEL_LENGTH = 30;

// "Web, api, web" -> ["api", "web"]
export const parseLabels = (text: string) =>
  [
    ...new Set(
      text
        .split(",")
        .map((label) => label.trim().toLowerCase())
        .filter(Boolean)
    ),
  ].sort();

export const boardLabels = (board: BoardData) =>
  [...new Set(Object.values(board.cards).flatMap(({ labels }) => labels))].sort(
    (a, b) => a.localeCompare(b, "es")
  );

export type DropContext = {
  isKeyboard: boolean;
  // Coordenada vertical del puntero al soltar; null si no se conoce.
  pointerY: number | null;
  overRect: { top: number; height: number };
};

// Devuelve la columna y posición de destino, o null si el movimiento no cambia nada.
export const computeDropPosition = (
  columns: Column[],
  activeId: string,
  overId: string,
  { isKeyboard, pointerY, overRect }: DropContext
): { columnId: string; position: number } | null => {
  if (activeId === overId) {
    return null;
  }
  const sourceColumn = columns.find((column) =>
    column.cardIds.includes(activeId)
  );
  const targetColumn = columns.find(
    (column) => column.id === overId || column.cardIds.includes(overId)
  );
  if (!sourceColumn || !targetColumn) {
    return null;
  }

  const currentPosition = sourceColumn.cardIds.indexOf(activeId);
  const targetCardIds = targetColumn.cardIds.filter(
    (cardId) => cardId !== activeId
  );
  const overIndex = targetCardIds.indexOf(overId);
  // Con teclado la tarjeta queda alineada con la de destino: al bajar dentro
  // de la misma columna ocupa su lugar; en otra columna se inserta antes.
  // Con puntero se inserta después si se suelta en la mitad inferior.
  const shouldInsertAfter =
    overId !== targetColumn.id &&
    (isKeyboard
      ? sourceColumn.id === targetColumn.id &&
        targetColumn.cardIds.indexOf(overId) > currentPosition
      : pointerY !== null && pointerY > overRect.top + overRect.height / 2);
  const position =
    overId === targetColumn.id || overIndex < 0
      ? targetCardIds.length
      : overIndex + Number(shouldInsertAfter);
  if (sourceColumn.id === targetColumn.id && currentPosition === position) {
    return null;
  }
  return { columnId: targetColumn.id, position };
};

// Fecha local (no UTC) en el formato de due_date, que se compara como texto.
export const todayIso = (now = new Date()) =>
  [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0"),
  ].join("-");

export const formatDueDate = (dueDate: string) => {
  const [year, month, day] = dueDate.split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString("es", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
};

// Las marcas de tiempo del servidor están en UTC y se muestran en hora local.
export const formatDateTime = (timestamp: string) =>
  new Date(timestamp).toLocaleString("es", {
    dateStyle: "medium",
    timeStyle: "short",
  });

export const isOverdue = (
  card: Pick<Card, "due_date">,
  isDone: boolean,
  today = todayIso()
) => !isDone && card.due_date !== null && card.due_date < today;

// Conserva el orden del servidor y omite los grupos vacíos.
export const groupTasks = (tasks: Task[], today = todayIso()) => {
  const groupOf = ({ due_date }: Task) => {
    if (!due_date) {
      return "Sin fecha";
    }
    return due_date < today ? "Vencidas" : due_date === today ? "Hoy" : "Próximas";
  };
  return ["Vencidas", "Hoy", "Próximas", "Sin fecha"]
    .map((title) => ({
      title,
      tasks: tasks.filter((task) => groupOf(task) === title),
    }))
    .filter((group) => group.tasks.length > 0);
};

export const UNASSIGNED = "unassigned";

export type CardFilters = {
  text: string;
  priority: Priority | "";
  onlyOverdue: boolean;
  // Id de la persona, UNASSIGNED o "" para no filtrar.
  assignee: string;
  label: string;
};

export const noFilters: CardFilters = {
  text: "",
  priority: "",
  onlyOverdue: false,
  assignee: "",
  label: "",
};

// Sin mayúsculas ni tildes: "analitica" encuentra "Analítica".
const searchable = (text: string) =>
  text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export const matchesFilters = (
  card: Card,
  filters: CardFilters,
  isDone: boolean,
  today = todayIso()
) =>
  searchable(`${card.title} ${card.details} ${card.labels.join(" ")}`).includes(
    searchable(filters.text.trim())
  ) &&
  (!filters.priority || card.priority === filters.priority) &&
  (!filters.label || card.labels.includes(filters.label)) &&
  (!filters.assignee ||
    (card.assignee_id ?? UNASSIGNED) === filters.assignee) &&
  (!filters.onlyOverdue || isOverdue(card, isDone, today));
