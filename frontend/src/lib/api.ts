import type {
  Activity,
  BoardData,
  BoardSummary,
  CardInput,
  Comment,
  Task,
} from "@/lib/kanban";
import type { User, UserSummary } from "@/lib/users";

export type ChatMessage = {
  role: "user" | "assistant";
  content: string;
};

export type ChatResponse = {
  reply: string;
  board: BoardData;
};

// El backend acepta como máximo 20 mensajes previos (ChatRequest.history).
export const MAX_CHAT_HISTORY = 20;

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
    this.name = "ApiError";
  }
}

const request = async <T>(
  path: string,
  options: RequestInit = {}
): Promise<T> => {
  const response = await fetch(path, {
    ...options,
    credentials: "same-origin",
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...options.headers,
    },
  }).catch(() => {
    // El navegador describe los fallos de red en inglés ("Failed to fetch").
    throw new Error("No se pudo conectar con el servidor.");
  });

  if (!response.ok) {
    let message = `La solicitud ha fallado (${response.status}).`;
    try {
      const body = (await response.json()) as { detail?: unknown };
      // Los errores de validación de Pydantic (422) traen una lista en detail.
      if (typeof body.detail === "string" && body.detail) {
        message = body.detail;
      }
    } catch {
      message = `La solicitud ha fallado (${response.status}).`;
    }
    throw new ApiError(message, response.status);
  }

  if (response.status === 204) {
    return undefined as T;
  }
  return (await response.json()) as T;
};

const jsonRequest = (method: string, body: unknown): RequestInit => ({
  method,
  body: JSON.stringify(body),
});

const boardPath = (boardId: string) =>
  `/api/boards/${encodeURIComponent(boardId)}`;
const columnPath = (boardId: string, columnId: string) =>
  `${boardPath(boardId)}/columns/${encodeURIComponent(columnId)}`;
const cardPath = (boardId: string, cardId: string) =>
  `${boardPath(boardId)}/cards/${encodeURIComponent(cardId)}`;
const userPath = (userId: string) => `/api/users/${encodeURIComponent(userId)}`;

export const api = {
  register: (username: string, password: string) =>
    request<User>(
      "/api/auth/register",
      jsonRequest("POST", { username, password })
    ),
  login: (username: string, password: string) =>
    request<User>("/api/auth/login", jsonRequest("POST", { username, password })),
  logout: () => request<void>("/api/auth/logout", { method: "POST" }),
  currentUser: () => request<User>("/api/auth/me"),
  changePassword: (currentPassword: string, newPassword: string) =>
    request<void>(
      "/api/auth/password",
      jsonRequest("PUT", {
        current_password: currentPassword,
        new_password: newPassword,
      })
    ),

  // La gestión de usuarios devuelve siempre la lista actualizada.
  listUsers: () => request<UserSummary[]>("/api/users"),
  createUser: (username: string, password: string, isAdmin: boolean) =>
    request<UserSummary[]>(
      "/api/users",
      jsonRequest("POST", { username, password, is_admin: isAdmin })
    ),
  updateUser: (
    userId: string,
    changes: { password?: string; is_admin?: boolean }
  ) => request<UserSummary[]>(userPath(userId), jsonRequest("PATCH", changes)),
  deleteUser: (userId: string) =>
    request<UserSummary[]>(userPath(userId), { method: "DELETE" }),

  listTasks: () => request<Task[]>("/api/tasks"),
  listBoards: () => request<BoardSummary[]>("/api/boards"),
  createBoard: (name: string) =>
    request<BoardData>("/api/boards", jsonRequest("POST", { name })),
  getBoard: (boardId: string) => request<BoardData>(boardPath(boardId)),
  renameBoard: (boardId: string, name: string) =>
    request<BoardData>(boardPath(boardId), jsonRequest("PATCH", { name })),
  deleteBoard: (boardId: string) =>
    request<void>(boardPath(boardId), { method: "DELETE" }),

  addMember: (boardId: string, username: string) =>
    request<BoardData>(
      `${boardPath(boardId)}/members`,
      jsonRequest("POST", { username })
    ),
  removeMember: (boardId: string, userId: string) =>
    request<void>(
      `${boardPath(boardId)}/members/${encodeURIComponent(userId)}`,
      { method: "DELETE" }
    ),

  createColumn: (boardId: string, title: string) =>
    request<BoardData>(
      `${boardPath(boardId)}/columns`,
      jsonRequest("POST", { title })
    ),
  renameColumn: (boardId: string, columnId: string, title: string) =>
    request<BoardData>(
      columnPath(boardId, columnId),
      jsonRequest("PATCH", { title })
    ),
  moveColumn: (boardId: string, columnId: string, position: number) =>
    request<BoardData>(
      `${columnPath(boardId, columnId)}/position`,
      jsonRequest("PUT", { position })
    ),
  deleteColumn: (boardId: string, columnId: string) =>
    request<BoardData>(columnPath(boardId, columnId), { method: "DELETE" }),

  createCard: (boardId: string, columnId: string, card: CardInput) =>
    request<BoardData>(
      `${columnPath(boardId, columnId)}/cards`,
      jsonRequest("POST", card)
    ),
  updateCard: (boardId: string, cardId: string, card: Partial<CardInput>) =>
    request<BoardData>(cardPath(boardId, cardId), jsonRequest("PATCH", card)),
  deleteCard: (boardId: string, cardId: string) =>
    request<BoardData>(cardPath(boardId, cardId), { method: "DELETE" }),
  moveCard: (
    boardId: string,
    cardId: string,
    columnId: string,
    position: number
  ) =>
    request<BoardData>(
      `${cardPath(boardId, cardId)}/position`,
      jsonRequest("PUT", { column_id: columnId, position })
    ),

  addSubtask: (boardId: string, cardId: string, title: string) =>
    request<BoardData>(
      `${cardPath(boardId, cardId)}/subtasks`,
      jsonRequest("POST", { title })
    ),
  setSubtaskDone: (
    boardId: string,
    cardId: string,
    subtaskId: string,
    done: boolean
  ) =>
    request<BoardData>(
      `${cardPath(boardId, cardId)}/subtasks/${encodeURIComponent(subtaskId)}`,
      jsonRequest("PATCH", { done })
    ),
  deleteSubtask: (boardId: string, cardId: string, subtaskId: string) =>
    request<BoardData>(
      `${cardPath(boardId, cardId)}/subtasks/${encodeURIComponent(subtaskId)}`,
      { method: "DELETE" }
    ),

  listComments: (boardId: string, cardId: string) =>
    request<Comment[]>(`${cardPath(boardId, cardId)}/comments`),
  addComment: (boardId: string, cardId: string, body: string) =>
    request<BoardData>(
      `${cardPath(boardId, cardId)}/comments`,
      jsonRequest("POST", { body })
    ),
  deleteComment: (boardId: string, cardId: string, commentId: string) =>
    request<BoardData>(
      `${cardPath(boardId, cardId)}/comments/${encodeURIComponent(commentId)}`,
      { method: "DELETE" }
    ),
  listActivity: (boardId: string) =>
    request<Activity[]>(`${boardPath(boardId)}/activity`),

  chat: (boardId: string, message: string, history: ChatMessage[]) =>
    request<ChatResponse>(
      `${boardPath(boardId)}/chat`,
      jsonRequest("POST", { message, history: history.slice(-MAX_CHAT_HISTORY) })
    ),
};
