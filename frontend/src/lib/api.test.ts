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

    await api.chat("Consulta actual", history);

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/chat",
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

    await expect(api.getBoard()).rejects.toEqual(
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

    const error = await api.getBoard().catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).message).toBe("La solicitud ha fallado (422).");
    expect((error as ApiError).status).toBe(422);
  });

  it("reports network failures in Spanish", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockRejectedValue(new TypeError("Failed to fetch"))
    );

    await expect(api.getBoard()).rejects.toThrow(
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

    await expect(api.getBoard()).rejects.toThrow("La solicitud ha fallado (500).");
  });
});
