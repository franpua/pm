import { beforeEach, describe, expect, it, vi } from "vitest";
import { api, ApiError, MAX_CHAT_HISTORY } from "@/lib/api";
import { initialData } from "@/test/board";

describe("api.chat", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("sends the message and only the latest 20 history entries", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ reply: "Respuesta", board: initialData }),
    });
    vi.stubGlobal("fetch", fetchMock);
    const history = Array.from({ length: 22 }, (_, index) => ({
      role: index % 2 === 0 ? ("user" as const) : ("assistant" as const),
      content: `Mensaje ${index}`,
    }));

    await api.chat("board/1", "Consulta actual", history);

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/boards/board%2F1/chat",
      expect.objectContaining({
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: "Consulta actual",
          history: history.slice(-MAX_CHAT_HISTORY),
        }),
      })
    );
  });
});

describe("api error messages", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  const stubErrorResponse = (status: number, body: unknown) =>
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status,
        json: async () => body,
      })
    );

  it("uses the backend detail when it is a text message", async () => {
    stubErrorResponse(404, { detail: "No existe la tarjeta." });

    await expect(api.getBoard("board-demo")).rejects.toEqual(
      new ApiError("No existe la tarjeta.", 404)
    );
  });

  it("falls back to a generic message for Pydantic validation errors", async () => {
    stubErrorResponse(422, {
      detail: [
        {
          type: "string_too_long",
          loc: ["body", "title"],
          msg: "String should have at most 200 characters",
        },
      ],
    });

    const error = await api.getBoard("board-demo").catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).message).toBe("La solicitud ha fallado (422).");
    expect((error as ApiError).status).toBe(422);
  });

  it("reports network failures in Spanish", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockRejectedValue(new TypeError("Failed to fetch"))
    );

    await expect(api.getBoard("board-demo")).rejects.toThrow(
      "No se pudo conectar con el servidor."
    );
  });

  it("falls back to a generic message when the body is not JSON", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 500,
        json: async () => {
          throw new SyntaxError("Unexpected token");
        },
      })
    );

    await expect(api.getBoard("board-demo")).rejects.toThrow("La solicitud ha fallado (500).");
  });
});

describe("api routes", () => {
  const card = {
    title: "T",
    details: "",
    priority: "high" as const,
    due_date: "2027-01-31",
    assignee_id: null,
    labels: ["web"],
  };

  it.each<[string, () => Promise<unknown>, string, string, unknown]>([
    ["register", () => api.register("ana", "x"), "POST", "/api/auth/register", { username: "ana", password: "x" }],
    ["changePassword", () => api.changePassword("a", "b"), "PUT", "/api/auth/password", { current_password: "a", new_password: "b" }],
    ["createUser", () => api.createUser("ana", "x", true), "POST", "/api/users", { username: "ana", password: "x", is_admin: true }],
    ["updateUser", () => api.updateUser("u", { is_admin: false }), "PATCH", "/api/users/u", { is_admin: false }],
    ["deleteUser", () => api.deleteUser("u"), "DELETE", "/api/users/u", undefined],
    ["createBoard", () => api.createBoard("B"), "POST", "/api/boards", { name: "B" }],
    ["renameBoard", () => api.renameBoard("b", "B"), "PATCH", "/api/boards/b", { name: "B" }],
    ["deleteBoard", () => api.deleteBoard("b"), "DELETE", "/api/boards/b", undefined],
    ["addMember", () => api.addMember("b", "ana"), "POST", "/api/boards/b/members", { username: "ana" }],
    ["removeMember", () => api.removeMember("b", "u"), "DELETE", "/api/boards/b/members/u", undefined],
    ["createColumn", () => api.createColumn("b", "C"), "POST", "/api/boards/b/columns", { title: "C" }],
    ["renameColumn", () => api.renameColumn("b", "c", "C"), "PATCH", "/api/boards/b/columns/c", { title: "C" }],
    ["moveColumn", () => api.moveColumn("b", "c", 1), "PUT", "/api/boards/b/columns/c/position", { position: 1 }],
    ["deleteColumn", () => api.deleteColumn("b", "c"), "DELETE", "/api/boards/b/columns/c", undefined],
    ["createCard", () => api.createCard("b", "c", card), "POST", "/api/boards/b/columns/c/cards", card],
    ["updateCard", () => api.updateCard("b", "k", card), "PATCH", "/api/boards/b/cards/k", card],
    ["deleteCard", () => api.deleteCard("b", "k"), "DELETE", "/api/boards/b/cards/k", undefined],
    ["moveCard", () => api.moveCard("b", "k", "c", 2), "PUT", "/api/boards/b/cards/k/position", { column_id: "c", position: 2 }],
    ["addSubtask", () => api.addSubtask("b", "k", "Paso"), "POST", "/api/boards/b/cards/k/subtasks", { title: "Paso" }],
    ["setSubtaskDone", () => api.setSubtaskDone("b", "k", "s", true), "PATCH", "/api/boards/b/cards/k/subtasks/s", { done: true }],
    ["deleteSubtask", () => api.deleteSubtask("b", "k", "s"), "DELETE", "/api/boards/b/cards/k/subtasks/s", undefined],
    ["addComment", () => api.addComment("b", "k", "Nota"), "POST", "/api/boards/b/cards/k/comments", { body: "Nota" }],
    ["deleteComment", () => api.deleteComment("b", "k", "m"), "DELETE", "/api/boards/b/cards/k/comments/m", undefined],
  ])("%s", async (_name, call, method, path, body) => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue({ ok: true, status: 200, json: async () => ({}) });
    vi.stubGlobal("fetch", fetchMock);

    await call();

    const [url, options] = fetchMock.mock.calls[0];
    expect([options.method, url]).toEqual([method, path]);
    expect(options.body && JSON.parse(options.body)).toEqual(body);
  });
});
