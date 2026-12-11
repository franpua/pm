import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/lib/api";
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
          history: history.slice(-20),
        }),
      })
    );
  });
});
