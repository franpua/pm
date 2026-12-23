import type { BoardData } from "@/lib/kanban";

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

export const api = {
  login: (username: string, password: string) =>
    request<{ username: string }>(
      "/api/auth/login",
      jsonRequest("POST", { username, password })
    ),
  logout: () => request<void>("/api/auth/logout", { method: "POST" }),
  currentUser: () => request<{ username: string }>("/api/auth/me"),
  getBoard: () => request<BoardData>("/api/board"),
  renameColumn: (columnId: string, title: string) =>
    request<BoardData>(
      `/api/columns/${encodeURIComponent(columnId)}`,
      jsonRequest("PATCH", { title })
    ),
  createCard: (columnId: string, title: string, details: string) =>
    request<BoardData>(
      `/api/columns/${encodeURIComponent(columnId)}/cards`,
      jsonRequest("POST", { title, details })
    ),
  updateCard: (cardId: string, title: string, details: string) =>
    request<BoardData>(
      `/api/cards/${encodeURIComponent(cardId)}`,
      jsonRequest("PATCH", { title, details })
    ),
  deleteCard: (cardId: string) =>
    request<BoardData>(
      `/api/cards/${encodeURIComponent(cardId)}`,
      { method: "DELETE" }
    ),
  moveCard: (cardId: string, columnId: string, position: number) =>
    request<BoardData>(
      `/api/cards/${encodeURIComponent(cardId)}/position`,
      jsonRequest("PUT", { column_id: columnId, position })
    ),
  chat: (message: string, history: ChatMessage[]) =>
    request<ChatResponse>(
      "/api/chat",
      jsonRequest("POST", { message, history: history.slice(-MAX_CHAT_HISTORY) })
    ),
};
