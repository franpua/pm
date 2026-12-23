import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { KanbanBoard } from "@/components/KanbanBoard";
import { api, ApiError } from "@/lib/api";
import {
  MAX_CARD_DETAILS_LENGTH,
  MAX_CARD_TITLE_LENGTH,
  MAX_COLUMN_TITLE_LENGTH,
  type BoardData,
} from "@/lib/kanban";
import { initialData } from "@/test/board";

let serverAuthenticated = false;
let serverBoard: BoardData;

const cloneBoard = () =>
  JSON.parse(JSON.stringify(serverBoard)) as BoardData;

const signIn = async (
  username = "usuario",
  password = "contraseña"
) => {
  await screen.findByLabelText("Usuario");
  await userEvent.type(screen.getByLabelText("Usuario"), username);
  await userEvent.type(screen.getByLabelText("Contraseña"), password);
  await userEvent.click(screen.getByRole("button", { name: "Entrar" }));
};

describe("KanbanBoard", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    serverAuthenticated = false;
    serverBoard = JSON.parse(JSON.stringify(initialData)) as BoardData;

    vi.spyOn(api, "currentUser").mockImplementation(async () => {
      if (!serverAuthenticated) {
        throw new ApiError("Inicia sesión para continuar.", 401);
      }
      return { username: "usuario" };
    });
    vi.spyOn(api, "login").mockImplementation(async (username, password) => {
      if (username !== "usuario" || password !== "contraseña") {
        throw new ApiError(
          "El usuario o la contraseña no son correctos.",
          401
        );
      }
      serverAuthenticated = true;
      return { username };
    });
    vi.spyOn(api, "logout").mockImplementation(async () => {
      serverAuthenticated = false;
    });
    vi.spyOn(api, "getBoard").mockImplementation(async () => cloneBoard());
    vi.spyOn(api, "renameColumn").mockImplementation(async (columnId, title) => {
      const column = serverBoard.columns.find(({ id }) => id === columnId);
      if (!column) {
        throw new ApiError("No existe la columna.", 404);
      }
      column.title = title;
      return cloneBoard();
    });
    vi.spyOn(api, "createCard").mockImplementation(
      async (columnId, title, details) => {
        const column = serverBoard.columns.find(({ id }) => id === columnId);
        if (!column) {
          throw new ApiError("No existe la columna.", 404);
        }
        const id = "card-new";
        serverBoard.cards[id] = { id, title, details };
        column.cardIds.push(id);
        return cloneBoard();
      }
    );
    vi.spyOn(api, "updateCard").mockImplementation(
      async (cardId, title, details) => {
        serverBoard.cards[cardId] = { id: cardId, title, details };
        return cloneBoard();
      }
    );
    vi.spyOn(api, "deleteCard").mockImplementation(async (cardId) => {
      delete serverBoard.cards[cardId];
      serverBoard.columns = serverBoard.columns.map((column) => ({
        ...column,
        cardIds: column.cardIds.filter((id) => id !== cardId),
      }));
      return cloneBoard();
    });
    vi.spyOn(api, "moveCard").mockResolvedValue(cloneBoard());
    vi.spyOn(api, "chat").mockImplementation(async (message, history) => {
      if (message === "Actualiza objetivos") {
        serverBoard.cards["card-1"].title = "Objetivos desde el chat";
      }
      return {
        reply:
          history.length > 0
            ? "He tenido en cuenta el contexto anterior."
            : "He actualizado el tablero.",
        board: cloneBoard(),
      };
    });
  });

  it("uses the backend to reject invalid credentials", async () => {
    render(<KanbanBoard />);
    await signIn("usuario", "incorrecta");

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "El usuario o la contraseña no son correctos."
    );
    expect(api.login).toHaveBeenCalledWith("usuario", "incorrecta");
    expect(screen.queryByTestId(/column-/i)).not.toBeInTheDocument();
  });

  it("logs in, loads the backend board, and logs out through the API", async () => {
    render(<KanbanBoard />);
    await signIn();

    expect(await screen.findByRole("heading", { name: "Tablero Kanban" })).toBeVisible();
    expect(api.login).toHaveBeenCalledWith("usuario", "contraseña");
    expect(api.getBoard).toHaveBeenCalled();
    expect(screen.getAllByTestId(/column-/i)).toHaveLength(5);
    expect(localStorage.length).toBe(0);

    await userEvent.click(screen.getByRole("button", { name: "Cerrar sesión" }));

    expect(await screen.findByRole("heading", { name: "Iniciar sesión" })).toBeVisible();
    expect(api.logout).toHaveBeenCalled();
    expect(screen.queryByTestId(/column-/i)).not.toBeInTheDocument();
  });

  it("saves pending changes before logging out without a false expiry notice", async () => {
    serverAuthenticated = true;
    let finishRename: () => void = () => {};
    vi.mocked(api.renameColumn).mockImplementationOnce(
      (columnId, title) =>
        new Promise<BoardData>((resolve, reject) => {
          finishRename = () => {
            if (!serverAuthenticated) {
              reject(new ApiError("Inicia sesión para continuar.", 401));
              return;
            }
            serverBoard.columns.find(({ id }) => id === columnId)!.title = title;
            resolve(cloneBoard());
          };
        })
    );
    render(<KanbanBoard />);
    await screen.findByRole("heading", { name: "Tablero Kanban" });
    const input = within(screen.getAllByTestId(/column-/i)[0]).getByLabelText(
      "Nombre de la columna"
    );
    await userEvent.clear(input);
    await userEvent.type(input, "Prioridades");
    fireEvent.blur(input);

    await userEvent.click(screen.getByRole("button", { name: "Cerrar sesión" }));

    expect(
      screen.getByRole("button", { name: "Cerrando sesión..." })
    ).toBeDisabled();
    expect(
      screen.getByText("Guardando cambios antes de cerrar la sesión...")
    ).toBeVisible();
    expect(api.logout).not.toHaveBeenCalled();

    finishRename();

    expect(await screen.findByRole("heading", { name: "Iniciar sesión" })).toBeVisible();
    expect(api.logout).toHaveBeenCalledTimes(1);
    expect(serverBoard.columns[0].title).toBe("Prioridades");
    expect(screen.queryByText(/La sesión ha expirado/)).not.toBeInTheDocument();
  });

  it("restores the server session and board when reloaded", async () => {
    serverAuthenticated = true;
    render(<KanbanBoard />);

    expect(await screen.findByRole("heading", { name: "Tablero Kanban" })).toBeVisible();
    expect(api.currentUser).toHaveBeenCalled();
    expect(api.getBoard).toHaveBeenCalled();
  });

  it("shows a session load error and recovers when retrying", async () => {
    serverAuthenticated = true;
    let resolveRetry: () => void = () => {};
    vi.mocked(api.getBoard)
      .mockRejectedValueOnce(new ApiError("Servidor no disponible.", 503))
      .mockImplementationOnce(
        () =>
          new Promise<BoardData>((resolve) => {
            resolveRetry = () => resolve(cloneBoard());
          })
      );
    render(<KanbanBoard />);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "No se pudo cargar la sesión: Servidor no disponible."
    );
    await userEvent.click(screen.getByRole("button", { name: "Reintentar" }));

    expect(await screen.findByText("Comprobando la sesión...")).toBeVisible();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    resolveRetry();
    expect(await screen.findByRole("heading", { name: "Tablero Kanban" })).toBeVisible();
    expect(api.getBoard).toHaveBeenCalledTimes(2);
  });

  it("saves a column rename through the backend", async () => {
    serverAuthenticated = true;
    render(<KanbanBoard />);
    await screen.findByRole("heading", { name: "Tablero Kanban" });
    const column = screen.getAllByTestId(/column-/i)[0];
    const input = within(column).getByLabelText("Nombre de la columna");
    await userEvent.clear(input);
    await userEvent.type(input, "Prioridades");
    fireEvent.blur(input);

    expect(await screen.findByDisplayValue("Prioridades")).toBeVisible();
    expect(api.renameColumn).toHaveBeenCalledWith(
      "col-backlog",
      "Prioridades"
    );
  });

  it("cancels a column rename with Escape without sending a request", async () => {
    serverAuthenticated = true;
    render(<KanbanBoard />);
    await screen.findByRole("heading", { name: "Tablero Kanban" });
    const column = screen.getAllByTestId(/column-/i)[0];
    const input = within(column).getByLabelText("Nombre de la columna");
    await userEvent.clear(input);
    await userEvent.type(input, "No guardar");
    fireEvent.keyDown(input, { key: "Escape" });

    await waitFor(() => expect(input).toHaveValue("Pendiente"));
    expect(api.renameColumn).not.toHaveBeenCalled();
  });

  it("limits board fields to the server lengths", async () => {
    serverAuthenticated = true;
    render(<KanbanBoard />);
    await screen.findByRole("heading", { name: "Tablero Kanban" });
    const column = screen.getAllByTestId(/column-/i)[0];

    const columnTitle = within(column).getByLabelText("Nombre de la columna");
    await userEvent.clear(columnTitle);
    await userEvent.type(columnTitle, "a".repeat(MAX_COLUMN_TITLE_LENGTH + 5));
    expect(columnTitle).toHaveValue("a".repeat(MAX_COLUMN_TITLE_LENGTH));
    fireEvent.keyDown(columnTitle, { key: "Escape" });

    await userEvent.click(
      within(column).getByRole("button", { name: /añadir una tarjeta/i })
    );
    expect(
      within(column).getByLabelText("Título de la nueva tarjeta")
    ).toHaveAttribute("maxLength", String(MAX_CARD_TITLE_LENGTH));
    expect(
      within(column).getByLabelText("Detalles de la nueva tarjeta")
    ).toHaveAttribute("maxLength", String(MAX_CARD_DETAILS_LENGTH));

    const cardTitle = initialData.cards["card-1"].title;
    await userEvent.click(
      within(column).getByRole("button", { name: `Editar ${cardTitle}` })
    );
    expect(
      within(column).getByLabelText(`Título de ${cardTitle}`)
    ).toHaveAttribute("maxLength", String(MAX_CARD_TITLE_LENGTH));
    expect(
      within(column).getByLabelText(`Detalles de ${cardTitle}`)
    ).toHaveAttribute("maxLength", String(MAX_CARD_DETAILS_LENGTH));
  });

  it("creates and deletes cards through the backend", async () => {
    serverAuthenticated = true;
    render(<KanbanBoard />);
    await screen.findByRole("heading", { name: "Tablero Kanban" });
    const column = screen.getAllByTestId(/column-/i)[0];
    await userEvent.click(
      within(column).getByRole("button", { name: /añadir una tarjeta/i })
    );
    await userEvent.type(
      within(column).getByPlaceholderText("Título de la tarjeta"),
      "Nueva tarea"
    );
    await userEvent.type(
      within(column).getByPlaceholderText("Detalles"),
      "Descripción"
    );
    await userEvent.click(
      within(column).getByRole("button", { name: "Añadir tarjeta" })
    );

    expect(await within(column).findByText("Nueva tarea")).toBeVisible();
    expect(api.createCard).toHaveBeenCalledWith(
      "col-backlog",
      "Nueva tarea",
      "Descripción"
    );

    await userEvent.click(
      within(column).getByRole("button", { name: "Eliminar Nueva tarea" })
    );
    const dialog = screen.getByRole("dialog", { name: "Eliminar tarjeta" });
    expect(dialog).toHaveTextContent('Se eliminará "Nueva tarea".');
    expect(api.deleteCard).not.toHaveBeenCalled();
    await userEvent.click(within(dialog).getByRole("button", { name: "Eliminar" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await waitFor(() =>
      expect(within(column).queryByText("Nueva tarea")).not.toBeInTheDocument()
    );
    expect(api.deleteCard).toHaveBeenCalledWith("card-new");
    expect(await within(column).queryByText("Nueva tarea")).not.toBeInTheDocument();
  });

  it("keeps the card when the deletion is not confirmed", async () => {
    serverAuthenticated = true;
    render(<KanbanBoard />);
    await screen.findByRole("heading", { name: "Tablero Kanban" });
    const card = screen.getByTestId("card-card-1");

    await userEvent.click(
      within(card).getByRole("button", {
        name: "Eliminar Definir los objetivos de la hoja de ruta",
      })
    );

    await userEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Cancelar" })
    );

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(api.deleteCard).not.toHaveBeenCalled();
    expect(screen.getByTestId("card-card-1")).toBeVisible();
  });

  it("creates a card without details as empty, without placeholder text", async () => {
    serverAuthenticated = true;
    render(<KanbanBoard />);
    await screen.findByRole("heading", { name: "Tablero Kanban" });
    const column = screen.getAllByTestId(/column-/i)[0];
    await userEvent.click(
      within(column).getByRole("button", { name: /añadir una tarjeta/i })
    );
    await userEvent.type(
      within(column).getByLabelText("Título de la nueva tarjeta"),
      "Tarea sin detalles"
    );
    await userEvent.click(
      within(column).getByRole("button", { name: "Añadir tarjeta" })
    );

    expect(await within(column).findByText("Tarea sin detalles")).toBeVisible();
    expect(api.createCard).toHaveBeenCalledWith(
      "col-backlog",
      "Tarea sin detalles",
      ""
    );
    expect(screen.getByTestId("card-card-new").querySelector("p")).toBeNull();
  });

  it("edits a card through the backend", async () => {
    serverAuthenticated = true;
    render(<KanbanBoard />);
    await screen.findByRole("heading", { name: "Tablero Kanban" });
    const card = screen.getByTestId("card-card-1");
    await userEvent.click(
      within(card).getByRole("button", {
        name: "Editar Definir los objetivos de la hoja de ruta",
      })
    );
    await userEvent.clear(
      within(card).getByRole("textbox", {
        name: "Título de Definir los objetivos de la hoja de ruta",
      })
    );
    await userEvent.type(
      within(card).getByRole("textbox", {
        name: "Título de Definir los objetivos de la hoja de ruta",
      }),
      "Objetivos actualizados"
    );
    await userEvent.click(within(card).getByRole("button", { name: "Guardar" }));

    expect(await within(card).findByText("Objetivos actualizados")).toBeVisible();
    expect(api.updateCard).toHaveBeenCalledWith(
      "card-1",
      "Objetivos actualizados",
      initialData.cards["card-1"].details
    );
  });

  it("keeps the chat visible and applies the returned board after a reply", async () => {
    serverAuthenticated = true;
    render(<KanbanBoard />);
    await screen.findByRole("heading", { name: "Tablero Kanban" });

    expect(screen.getByRole("complementary", { name: "Chat con IA" })).toBeVisible();
    const input = screen.getByRole("textbox", { name: "Tu mensaje" });
    await userEvent.type(input, "Actualiza objetivos");
    await userEvent.click(
      screen.getByRole("button", { name: "Enviar mensaje" })
    );

    expect(await screen.findByText("He actualizado el tablero.")).toBeVisible();
    expect(screen.getByText("Objetivos desde el chat")).toBeVisible();
    expect(input).toHaveValue("");
    expect(api.chat).toHaveBeenCalledWith("Actualiza objetivos", []);

    await userEvent.type(input, "¿Qué contexto tienes?");
    await userEvent.keyboard("{Enter}");

    expect(
      await screen.findByText("He tenido en cuenta el contexto anterior.")
    ).toBeVisible();
    expect(api.chat).toHaveBeenLastCalledWith("¿Qué contexto tienes?", [
      { role: "user", content: "Actualiza objetivos" },
      { role: "assistant", content: "He actualizado el tablero." },
    ]);
  });

  it("does not send the chat message while an IME composition is active", async () => {
    serverAuthenticated = true;
    render(<KanbanBoard />);
    await screen.findByRole("heading", { name: "Tablero Kanban" });
    const input = screen.getByRole("textbox", { name: "Tu mensaje" });
    await userEvent.type(input, "にほんご");

    fireEvent.keyDown(input, { key: "Enter", isComposing: true });
    // El envío llega a api.chat de forma asíncrona (tras la cola de cambios).
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(api.chat).not.toHaveBeenCalled();
    expect(input).toHaveValue("にほんご");

    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() => expect(api.chat).toHaveBeenCalledWith("にほんご", []));
  });

  it("shows a recoverable chat error and keeps the draft for retry", async () => {
    serverAuthenticated = true;
    vi.mocked(api.chat)
      .mockRejectedValueOnce(new Error("OpenRouter no disponible."))
      .mockResolvedValueOnce({
        reply: "Ya está disponible.",
        board: cloneBoard(),
      });
    render(<KanbanBoard />);
    await screen.findByRole("heading", { name: "Tablero Kanban" });
    const input = screen.getByRole("textbox", { name: "Tu mensaje" });
    await userEvent.type(input, "Intenta otra vez");
    await userEvent.click(
      screen.getByRole("button", { name: "Enviar mensaje" })
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "OpenRouter no disponible."
    );
    expect(input).toHaveValue("Intenta otra vez");
    expect(
      screen.getByRole("log", { name: "Conversación con el asistente" })
    ).not.toHaveTextContent("Intenta otra vez");

    await userEvent.click(
      screen.getByRole("button", { name: "Enviar mensaje" })
    );

    expect(await screen.findByText("Ya está disponible.")).toBeVisible();
    expect(input).toHaveValue("");
    expect(api.chat).toHaveBeenCalledTimes(2);
  });

  it("announces the waiting state and prevents duplicate submissions", async () => {
    serverAuthenticated = true;
    let resolveChat!: (response: {
      reply: string;
      board: BoardData;
    }) => void;
    vi.mocked(api.chat).mockReturnValueOnce(
      new Promise((resolve) => {
        resolveChat = resolve;
      })
    );
    render(<KanbanBoard />);
    await screen.findByRole("heading", { name: "Tablero Kanban" });
    const input = screen.getByRole("textbox", { name: "Tu mensaje" });
    const button = screen.getByRole("button", { name: "Enviar mensaje" });
    await userEvent.type(input, "Espera la respuesta");
    await userEvent.keyboard("{Enter}");

    expect(
      await screen.findByText("El asistente está preparando una respuesta...")
    ).toBeVisible();
    expect(button).toBeDisabled();
    expect(
      screen.getByText(
        "Esperando la respuesta del asistente; podrás mover tarjetas cuando termine."
      )
    ).toBeVisible();
    expect(input).toHaveAttribute("readonly");
    expect(input).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    await userEvent.type(input, " más texto");
    expect(input).toHaveValue("Espera la respuesta");
    resolveChat({ reply: "Respuesta lista.", board: cloneBoard() });

    expect(await screen.findByText("Respuesta lista.")).toBeVisible();
    expect(api.chat).toHaveBeenCalledTimes(1);
    expect(input).toHaveFocus();
    expect(input).not.toHaveAttribute("readonly");
  });

  it("shows a clear error and keeps an unsaved card form open", async () => {
    serverAuthenticated = true;
    vi.mocked(api.createCard).mockRejectedValueOnce(
      new Error("No se pudo conectar con el servidor.")
    );
    render(<KanbanBoard />);
    await screen.findByRole("heading", { name: "Tablero Kanban" });
    const column = screen.getAllByTestId(/column-/i)[0];
    await userEvent.click(
      within(column).getByRole("button", { name: /añadir una tarjeta/i })
    );
    await userEvent.type(
      within(column).getByPlaceholderText("Título de la tarjeta"),
      "No guardada"
    );
    await userEvent.click(
      within(column).getByRole("button", { name: "Añadir tarjeta" })
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "No se pudo guardar el cambio: No se pudo conectar con el servidor."
    );
    expect(
      within(column).getByPlaceholderText("Título de la tarjeta")
    ).toHaveValue("No guardada");
    expect(within(column).queryByText("No guardada")).not.toBeInTheDocument();
  });
});
