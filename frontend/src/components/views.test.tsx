import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ProjectApp } from "@/components/ProjectApp";
import { api, ApiError } from "@/lib/api";
import { todayIso } from "@/lib/kanban";
import type { Activity, BoardData, BoardSummary, Comment, Task } from "@/lib/kanban";
import type { UserSummary } from "@/lib/users";
import { initialData } from "@/test/board";

const admin = { id: "demo-user", username: "usuario", is_admin: true };
const member = { id: "user-ana", username: "ana", is_admin: false };

let boards: BoardSummary[];
let boardData: Record<string, BoardData>;

const summary = (id: string, name: string, card_count = 0, done_count = 0) => ({
  id,
  name,
  card_count,
  done_count,
  owner: "usuario",
  is_owner: true,
});
const emptyBoard = (id: string, name: string): BoardData => ({
  id,
  name,
  owner_id: "demo-user",
  members: [{ id: "demo-user", username: "usuario" }],
  columns: [
    { id: `${id}-todo`, title: "Por hacer", cardIds: [] },
    { id: `${id}-done`, title: "Terminado", cardIds: [] },
  ],
  cards: {},
});

const goTo = async (name: string) =>
  userEvent.click(
    await within(
      await screen.findByRole("navigation", { name: "Principal" })
    ).findByRole("button", { name })
  );

beforeEach(() => {
  vi.restoreAllMocks();
  window.history.replaceState(null, "", "/");
  boards = [
    summary("board-demo", "Tablero Kanban", 8, 2),
    summary("board-web", "Web nueva"),
  ];
  boardData = {
    "board-demo": structuredClone(initialData),
    "board-web": emptyBoard("board-web", "Web nueva"),
  };
  vi.spyOn(api, "currentUser").mockResolvedValue(admin);
  vi.spyOn(api, "listBoards").mockImplementation(async () => [...boards]);
  vi.spyOn(api, "getBoard").mockImplementation(async (id) =>
    structuredClone(boardData[id])
  );
});

describe("registro", () => {
  beforeEach(() => {
    vi.mocked(api.currentUser).mockRejectedValue(new ApiError("Sin sesión", 401));
  });

  it("valida los datos, crea la cuenta y abre su primer tablero", async () => {
    const register = vi.spyOn(api, "register").mockResolvedValue(member);
    boards = [summary("board-web", "Mi tablero")];
    render(<ProjectApp />);
    await userEvent.click(
      await screen.findByRole("button", { name: "Crear una cuenta" })
    );
    const submit = screen.getByRole("button", { name: "Registrarme" });
    const username = screen.getByLabelText("Usuario");
    const password = screen.getByLabelText("Contraseña");
    const repeated = screen.getByLabelText("Repite la contraseña");

    await userEvent.type(username, "a b");
    await userEvent.type(password, "corta");
    await userEvent.type(repeated, "clave-segura");
    await userEvent.click(submit);
    expect(screen.getByRole("alert")).toHaveTextContent("El usuario debe tener");
    await userEvent.clear(username);
    await userEvent.type(username, "ana");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    await userEvent.click(submit);
    expect(screen.getByRole("alert")).toHaveTextContent("al menos 8 caracteres");
    await userEvent.clear(password);
    await userEvent.type(password, "clave-distinta");
    await userEvent.click(submit);
    expect(screen.getByRole("alert")).toHaveTextContent("no coinciden");
    expect(register).not.toHaveBeenCalled();
    await userEvent.clear(password);
    await userEvent.type(password, "clave-segura");
    await userEvent.click(submit);

    expect(await screen.findByRole("heading", { name: "Mi tablero" })).toBeVisible();
    expect(register).toHaveBeenCalledWith("ana", "clave-segura");
    // Un miembro no ve la gestión de usuarios.
    expect(screen.queryByRole("button", { name: "Usuarios" })).not.toBeInTheDocument();
  });

  it("muestra el error del servidor y permite volver al inicio de sesión", async () => {
    vi.spyOn(api, "register").mockRejectedValue(
      new ApiError("Ya existe un usuario con ese nombre.", 409)
    );
    render(<ProjectApp />);
    await userEvent.click(
      await screen.findByRole("button", { name: "Crear una cuenta" })
    );
    await userEvent.type(screen.getByLabelText("Usuario"), "usuario");
    await userEvent.type(screen.getByLabelText("Contraseña"), "clave-segura");
    await userEvent.type(
      screen.getByLabelText("Repite la contraseña"),
      "clave-segura"
    );
    await userEvent.click(screen.getByRole("button", { name: "Registrarme" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Ya existe un usuario");

    await userEvent.click(screen.getByRole("button", { name: "Ya tengo una cuenta" }));
    expect(screen.getByRole("heading", { name: "Iniciar sesión" })).toBeVisible();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Contraseña")).toHaveValue("");
  });
});

describe("tableros", () => {
  it("abre el tablero de la URL y cambia a otro", async () => {
    window.history.replaceState(null, "", "/#board-web");
    render(<ProjectApp />);
    expect(await screen.findByRole("heading", { name: "Web nueva" })).toBeVisible();
    expect(await screen.findByTestId("column-board-web-todo")).toBeVisible();

    await goTo("Tableros");
    expect(screen.getByText("2 de 8 tarjetas completadas")).toBeVisible();
    expect(screen.getByText("Sin tarjetas")).toBeVisible();
    await userEvent.click(
      screen.getByRole("button", { name: "Abrir Tablero Kanban" })
    );

    expect(await screen.findByTestId("column-col-backlog")).toBeVisible();
    expect(window.location.hash).toBe("#board-demo");
  });

  it("crea un tablero y lo abre", async () => {
    vi.spyOn(api, "createBoard").mockImplementation(async (name) => {
      boards.push(summary("board-new", name));
      return (boardData["board-new"] = emptyBoard("board-new", name));
    });
    render(<ProjectApp />);
    await goTo("Tableros");
    await userEvent.type(
      screen.getByLabelText("Nombre del nuevo tablero"),
      "  Mudanza {Enter}"
    );

    expect(await screen.findByRole("heading", { name: "Mudanza" })).toBeVisible();
    expect(api.createBoard).toHaveBeenCalledWith("Mudanza");
    expect(await screen.findByTestId("column-board-new-todo")).toBeVisible();
  });

  it("renombra un tablero y elimina otro tras confirmar", async () => {
    const rename = vi
      .spyOn(api, "renameBoard")
      .mockImplementation(async (id, name) => {
        boards = boards.map((board) => (board.id === id ? { ...board, name } : board));
        return boardData[id];
      });
    const remove = vi.spyOn(api, "deleteBoard").mockImplementation(async (id) => {
      boards = boards.filter((board) => board.id !== id);
    });
    render(<ProjectApp />);
    await goTo("Tableros");

    await userEvent.click(screen.getByRole("button", { name: "Renombrar Web nueva" }));
    await userEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    await userEvent.click(screen.getByRole("button", { name: "Renombrar Web nueva" }));
    const input = screen.getByLabelText("Nuevo nombre de Web nueva");
    await userEvent.clear(input);
    await userEvent.type(input, "Web 2{Enter}");
    expect(await screen.findByRole("heading", { name: "Web 2" })).toBeVisible();
    expect(rename).toHaveBeenCalledWith("board-web", "Web 2");

    for (const name of ["Tablero Kanban", "Web 2"]) {
      await userEvent.click(screen.getByRole("button", { name: `Eliminar ${name}` }));
      const dialog = screen.getByRole("dialog", { name: "Eliminar tablero" });
      expect(dialog).toHaveTextContent(name);
      await userEvent.click(within(dialog).getByRole("button", { name: "Eliminar" }));
      await waitFor(() =>
        expect(screen.queryByRole("heading", { name })).not.toBeInTheDocument()
      );
    }
    expect(remove).toHaveBeenCalledTimes(2);
    expect(screen.getByText(/Todavía no tienes tableros/)).toBeVisible();
    expect(screen.queryByRole("button", { name: "Tablero" })).not.toBeInTheDocument();
  });

  it("empieza en la lista cuando no hay tableros", async () => {
    boards = [];
    render(<ProjectApp />);
    expect(await screen.findByRole("heading", { name: "Mis tableros" })).toBeVisible();
    expect(api.getBoard).not.toHaveBeenCalled();
  });

  it("permite reintentar si un tablero no carga y detecta la sesión caducada", async () => {
    vi.mocked(api.getBoard)
      .mockRejectedValueOnce(new ApiError("Servidor no disponible.", 503))
      .mockRejectedValueOnce(new ApiError("Inicia sesión para continuar.", 401));
    render(<ProjectApp />);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "No se pudo cargar el tablero: Servidor no disponible."
    );
    await userEvent.click(screen.getByRole("button", { name: "Reintentar" }));

    expect(await screen.findByRole("heading", { name: "Iniciar sesión" })).toBeVisible();
    expect(screen.getByRole("status")).toHaveTextContent("La sesión ha expirado");
  });

  it("vuelve al inicio de sesión si caduca al guardar un cambio", async () => {
    vi.spyOn(api, "renameColumn").mockRejectedValue(new ApiError("Caducada", 401));
    render(<ProjectApp />);
    const column = await screen.findByTestId("column-col-backlog");
    await userEvent.type(
      within(column).getByLabelText("Nombre de la columna"),
      " nueva{Enter}"
    );
    expect(await screen.findByRole("heading", { name: "Iniciar sesión" })).toBeVisible();
    expect(screen.getByRole("status")).toHaveTextContent("La sesión ha expirado");
  });

  it("no mezcla tableros si se cambia mientras responde el chat", async () => {
    let answer = () => {};
    vi.spyOn(api, "chat").mockImplementation(
      () =>
        new Promise((resolve) => {
          answer = () =>
            resolve({ reply: "Listo.", board: boardData["board-demo"] });
        })
    );
    render(<ProjectApp />);
    await screen.findByTestId("column-col-backlog");
    await userEvent.type(screen.getByLabelText("Tu mensaje"), "Hola{Enter}");
    await goTo("Tableros");
    await userEvent.click(screen.getByRole("button", { name: "Abrir Web nueva" }));
    await act(async () => answer());

    expect(await screen.findByTestId("column-board-web-todo")).toBeVisible();
    expect(screen.queryByTestId("column-col-backlog")).not.toBeInTheDocument();
    expect(screen.queryByText("Listo.")).not.toBeInTheDocument();

    // La respuesta sigue en la conversación del tablero al que pertenece.
    await goTo("Tableros");
    await userEvent.click(
      screen.getByRole("button", { name: "Abrir Tablero Kanban" })
    );
    expect(await screen.findByText("Listo.")).toBeVisible();
  });
});

describe("tablero", () => {
  it("filtra por texto, prioridad y vencimiento", async () => {
    Object.assign(boardData["board-demo"].cards["card-3"], {
      priority: "high",
      due_date: "2020-01-02",
    });
    // En la última columna una fecha pasada no cuenta como vencida.
    boardData["board-demo"].cards["card-7"].due_date = "2020-01-02";
    render(<ProjectApp />);
    const search = await screen.findByLabelText("Buscar tarjetas");
    const visible = () =>
      screen.queryAllByTestId(/^card-/).map((card) => card.dataset.testid);
    expect(within(screen.getByTestId("card-card-3")).getByText(/Venció el/)).toBeVisible();
    expect(within(screen.getByTestId("card-card-7")).getByText(/Vence el/)).toBeVisible();

    await userEvent.type(search, "ANALITICA");
    expect(visible()).toEqual(["card-card-3"]);
    expect(screen.getByText("1 de 8 tarjetas")).toBeVisible();
    expect(screen.getAllByText("Ninguna tarjeta coincide")).toHaveLength(4);

    await userEvent.click(screen.getByRole("button", { name: "Quitar filtros" }));
    expect(visible()).toHaveLength(8);
    await userEvent.selectOptions(
      screen.getByLabelText("Filtrar por prioridad"),
      "high"
    );
    expect(visible()).toEqual(["card-card-3"]);
    await userEvent.selectOptions(screen.getByLabelText("Filtrar por prioridad"), "");
    await userEvent.click(screen.getByLabelText("Solo vencidas"));
    expect(visible()).toEqual(["card-card-3"]);
  });

  it("guarda la prioridad y la fecha límite de una tarjeta", async () => {
    const update = vi
      .spyOn(api, "updateCard")
      .mockImplementation(async (boardId, cardId, card) => {
        boardData[boardId].cards[cardId] = {
          ...boardData[boardId].cards[cardId],
          ...card,
        };
        return structuredClone(boardData[boardId]);
      });
    render(<ProjectApp />);
    const card = await screen.findByTestId("card-card-1");
    const { title } = initialData.cards["card-1"];
    await userEvent.click(within(card).getByRole("button", { name: `Editar ${title}` }));
    await userEvent.selectOptions(
      within(card).getByLabelText(`Prioridad de ${title}`),
      "low"
    );
    await userEvent.type(
      within(card).getByLabelText(`Fecha límite de ${title}`),
      "2099-05-04"
    );
    await userEvent.click(within(card).getByRole("button", { name: "Guardar" }));

    expect(await within(card).findByText("Prioridad baja")).toBeVisible();
    expect(within(card).getByText("Vence el 4 may 2099")).toBeVisible();
    expect(update).toHaveBeenCalledWith("board-demo", "card-1", {
      priority: "low",
      due_date: "2099-05-04",
    });
  });

  it("recupera el nombre de la columna si se deja vacío", async () => {
    const rename = vi.spyOn(api, "renameColumn");
    render(<ProjectApp />);
    const column = await screen.findByTestId("column-col-backlog");
    const input = within(column).getByLabelText("Nombre de la columna");
    await userEvent.clear(input);
    await userEvent.tab();
    expect(input).toHaveValue("Pendiente");
    expect(rename).not.toHaveBeenCalled();
  });

  it("añade, ordena y elimina columnas", async () => {
    window.history.replaceState(null, "", "/#board-web");
    const board = boardData["board-web"];
    board.columns[1].cardIds = ["card-x"];
    board.cards["card-x"] = { ...initialData.cards["card-1"], id: "card-x" };
    const reply = async () => structuredClone(board);
    vi.spyOn(api, "createColumn")
      .mockRejectedValueOnce(new Error("No se pudo conectar con el servidor."))
      .mockImplementation(async (_boardId, title) => {
        board.columns.push({ id: "col-new", title, cardIds: [] });
        return reply();
      });
    vi.spyOn(api, "moveColumn").mockImplementation(async (_id, columnId, position) => {
      const [column] = board.columns.splice(
        board.columns.findIndex(({ id }) => id === columnId),
        1
      );
      board.columns.splice(position, 0, column);
      return reply();
    });
    vi.spyOn(api, "deleteColumn").mockImplementation(async (_id, columnId) => {
      board.columns = board.columns.filter(({ id }) => id !== columnId);
      return reply();
    });
    render(<ProjectApp />);
    await userEvent.click(
      await screen.findByRole("button", { name: "Editar columnas" })
    );
    const dialog = screen.getByRole("dialog", { name: "Editar columnas" });
    const titles = () =>
      within(dialog)
        .getAllByRole("listitem")
        .map((item) => item.textContent);
    expect(
      within(dialog).getByRole("button", { name: "Eliminar columna Terminado" })
    ).toBeDisabled();

    const input = within(dialog).getByLabelText("Nombre de la nueva columna");
    await userEvent.type(input, "Bloqueado{Enter}");
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "No se pudo conectar"
    );
    expect(input).toHaveValue("Bloqueado");
    await userEvent.click(within(dialog).getByRole("button", { name: "Añadir" }));
    await waitFor(() =>
      expect(titles()).toEqual(["Por hacer", "Terminado", "Bloqueado"])
    );
    await waitFor(() => expect(input).toHaveValue(""));

    await userEvent.click(
      within(dialog).getByRole("button", { name: "Adelantar Bloqueado" })
    );
    await waitFor(() =>
      expect(titles()).toEqual(["Por hacer", "Bloqueado", "Terminado"])
    );
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Retrasar Por hacer" })
    );
    await waitFor(() =>
      expect(titles()).toEqual(["Bloqueado", "Por hacer", "Terminado"])
    );
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Eliminar columna Bloqueado" })
    );
    await waitFor(() => expect(titles()).toEqual(["Por hacer", "Terminado"]));
    await userEvent.click(within(dialog).getByRole("button", { name: "Cerrar" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("usuarios", () => {
  let users: UserSummary[];

  beforeEach(() => {
    users = [
      { ...member, board_count: 1 },
      { ...admin, board_count: 2 },
    ];
    vi.spyOn(api, "listUsers").mockImplementation(async () => [...users]);
  });

  const row = (name: string) => screen.findByRole("row", { name: new RegExp(name) });

  it("crea usuarios tras validar los datos", async () => {
    const create = vi
      .spyOn(api, "createUser")
      .mockImplementation(async (username, _password, is_admin) => {
        users.push({ id: "user-eva", username, is_admin, board_count: 1 });
        return [...users];
      });
    render(<ProjectApp />);
    await goTo("Usuarios");
    await userEvent.type(screen.getByLabelText("Nombre de usuario"), "eva");
    await userEvent.type(screen.getByLabelText("Contraseña inicial"), "corta");
    await userEvent.click(screen.getByLabelText("Administrador"));
    await userEvent.click(screen.getByRole("button", { name: "Crear usuario" }));
    expect(screen.getByRole("alert")).toHaveTextContent("al menos 8 caracteres");
    expect(create).not.toHaveBeenCalled();

    await userEvent.type(screen.getByLabelText("Contraseña inicial"), "-pero-larga");
    await userEvent.click(screen.getByRole("button", { name: "Crear usuario" }));

    expect(await row("eva Administrador")).toBeVisible();
    expect(create).toHaveBeenCalledWith("eva", "corta-pero-larga", true);
    expect(screen.getByLabelText("Nombre de usuario")).toHaveValue("");
  });

  it("cambia roles, restablece contraseñas y elimina cuentas", async () => {
    const update = vi
      .spyOn(api, "updateUser")
      .mockImplementation(async (id, { is_admin }) => {
        users = users.map((user) =>
          user.id === id && is_admin !== undefined ? { ...user, is_admin } : user
        );
        return [...users];
      });
    const remove = vi.spyOn(api, "deleteUser").mockImplementation(async (id) => {
      users = users.filter((user) => user.id !== id);
      return [...users];
    });
    render(<ProjectApp />);
    await goTo("Usuarios");
    expect(within(await row("usuario")).getByText("Tu cuenta")).toBeVisible();

    await userEvent.click(
      screen.getByRole("button", { name: "Hacer administrador a ana" })
    );
    expect(await row("ana Administrador")).toBeVisible();

    await userEvent.click(
      screen.getByRole("button", { name: "Restablecer la contraseña de ana" })
    );
    const dialog = screen.getByRole("dialog");
    const input = within(dialog).getByLabelText("Nueva contraseña");
    await userEvent.type(input, "corta{Enter}");
    expect(within(dialog).getByRole("alert")).toBeVisible();
    await userEvent.type(input, "-ya-no{Enter}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await waitFor(() =>
      expect(update).toHaveBeenLastCalledWith("user-ana", { password: "corta-ya-no" })
    );

    await userEvent.click(screen.getByRole("button", { name: "Eliminar a ana" }));
    await userEvent.click(
      within(screen.getByRole("dialog", { name: "Eliminar usuario" })).getByRole(
        "button",
        { name: "Eliminar" }
      )
    );
    await waitFor(() =>
      expect(screen.queryByRole("row", { name: /ana/ })).not.toBeInTheDocument()
    );
    expect(remove).toHaveBeenCalledWith("user-ana");
  });
});

describe("cuenta", () => {
  it("cambia la contraseña y muestra los errores", async () => {
    const change = vi
      .spyOn(api, "changePassword")
      .mockRejectedValueOnce(new ApiError("La contraseña actual no es correcta.", 422))
      .mockResolvedValueOnce(undefined);
    render(<ProjectApp />);
    await goTo("Mi cuenta");
    const current = screen.getByLabelText("Contraseña actual");
    const submit = screen.getByRole("button", { name: "Cambiar contraseña" });
    await userEvent.type(current, "contraseña");
    await userEvent.type(screen.getByLabelText("Nueva contraseña"), "clave-nueva");
    await userEvent.type(screen.getByLabelText("Repite la nueva contraseña"), "otra");
    await userEvent.click(submit);
    expect(screen.getByRole("alert")).toHaveTextContent("no coinciden");
    expect(change).not.toHaveBeenCalled();

    const repeated = screen.getByLabelText("Repite la nueva contraseña");
    await userEvent.clear(repeated);
    await userEvent.type(repeated, "clave-nueva");
    await userEvent.click(submit);
    expect(await screen.findByRole("alert")).toHaveTextContent("no es correcta");
    expect(current).toHaveValue("contraseña");

    await userEvent.click(submit);
    expect(await screen.findByText("Contraseña actualizada.")).toBeVisible();
    expect(current).toHaveValue("");
    expect(change).toHaveBeenLastCalledWith("contraseña", "clave-nueva");
  });

  it("mantiene la sesión si falla el cierre", async () => {
    vi.spyOn(api, "logout").mockRejectedValue(new Error("Sin conexión."));
    render(<ProjectApp />);
    await userEvent.click(
      await screen.findByRole("button", { name: "Cerrar sesión" })
    );
    expect(await screen.findByRole("alert")).toHaveTextContent("Sin conexión.");
    expect(screen.getByRole("button", { name: "Cerrar sesión" })).toBeEnabled();
  });
});

describe("tablero compartido", () => {
  const ana = { id: member.id, username: member.username };
  const demo = () => boardData["board-demo"];

  it("comparte, asigna, filtra y retira el acceso", async () => {
    const add = vi
      .spyOn(api, "addMember")
      .mockRejectedValueOnce(new ApiError("No existe el usuario.", 404))
      .mockImplementation(async () => {
        demo().members.push(ana);
        return structuredClone(demo());
      });
    const remove = vi.spyOn(api, "removeMember").mockImplementation(async () => {
      demo().members.pop();
      demo().cards["card-1"].assignee_id = null;
    });
    const update = vi
      .spyOn(api, "updateCard")
      .mockImplementation(async (_id, cardId, changes) => {
        Object.assign(demo().cards[cardId], changes);
        return structuredClone(demo());
      });
    render(<ProjectApp />);
    const card = await screen.findByTestId("card-card-1");
    const { title } = initialData.cards["card-1"];
    expect(screen.queryByLabelText("Filtrar por responsable")).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Compartir" }));
    const dialog = screen.getByRole("dialog", { name: "Compartir tablero" });
    const input = within(dialog).getByLabelText("Usuario con quien compartir");
    await userEvent.type(input, "ana{Enter}");
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "No existe el usuario."
    );
    await userEvent.click(within(dialog).getByRole("button", { name: "Añadir" }));
    expect(await within(dialog).findByText("ana")).toBeVisible();
    expect(add).toHaveBeenLastCalledWith("board-demo", "ana");
    await waitFor(() => expect(input).toHaveValue(""));
    await userEvent.click(within(dialog).getByRole("button", { name: "Cerrar" }));

    await userEvent.click(within(card).getByRole("button", { name: `Editar ${title}` }));
    await userEvent.selectOptions(
      within(card).getByLabelText(`Responsable de ${title}`),
      "ana"
    );
    await userEvent.click(within(card).getByRole("button", { name: "Guardar" }));
    expect(await within(card).findByTitle("Responsable: ana")).toBeVisible();
    expect(update).toHaveBeenCalledWith("board-demo", "card-1", {
      assignee_id: "user-ana",
    });

    const filter = screen.getByLabelText("Filtrar por responsable");
    await userEvent.selectOptions(filter, "ana");
    expect(screen.getAllByTestId(/^card-/)).toHaveLength(1);
    await userEvent.selectOptions(filter, "Sin asignar");
    expect(screen.getAllByTestId(/^card-/)).toHaveLength(7);
    await userEvent.selectOptions(filter, "ana");

    await userEvent.click(screen.getByRole("button", { name: "Compartir" }));
    await userEvent.click(screen.getByRole("button", { name: "Retirar a ana" }));
    await waitFor(() =>
      expect(screen.queryByTitle("Responsable: ana")).not.toBeInTheDocument()
    );
    expect(remove).toHaveBeenCalledWith("board-demo", "user-ana");
    // Filtrar por quien ya no tiene acceso ocultaría tarjetas sin que se viera por qué.
    expect(screen.getAllByTestId(/^card-/)).toHaveLength(8);
    expect(screen.queryByText("Quitar filtros")).not.toBeInTheDocument();
  });

  it("un miembro no gestiona el tablero, pero puede abandonarlo", async () => {
    vi.mocked(api.currentUser).mockResolvedValue(member);
    demo().members.push(ana);
    boards = [{ ...boards[0], is_owner: false }];
    const leave = vi.spyOn(api, "removeMember").mockImplementation(async () => {
      boards = [];
    });
    render(<ProjectApp />);
    await userEvent.click(await screen.findByRole("button", { name: "Compartir" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("Propietario")).toBeVisible();
    expect(within(dialog).queryByRole("textbox")).not.toBeInTheDocument();
    expect(
      within(dialog).queryByRole("button", { name: /Retirar/ })
    ).not.toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole("button", { name: "Cerrar" }));

    await goTo("Tableros");
    expect(screen.getByText("Compartido por usuario")).toBeVisible();
    expect(screen.queryByRole("button", { name: /^Eliminar/ })).not.toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: "Abandonar Tablero Kanban" })
    );
    await userEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Abandonar" })
    );
    expect(await screen.findByText(/Todavía no tienes tableros/)).toBeVisible();
    expect(leave).toHaveBeenCalledWith("board-demo", "user-ana");
  });

  const refresh = () => fireEvent(document, new Event("visibilitychange"));

  it("recibe cambios ajenos sin deshacerlos al guardar una edición", async () => {
    demo().members.push(ana);
    const update = vi
      .spyOn(api, "updateCard")
      .mockImplementation(async (_id, cardId, changes) => {
        Object.assign(demo().cards[cardId], changes);
        return structuredClone(demo());
      });
    render(<ProjectApp />);
    const card = await screen.findByTestId("card-card-1");
    const { title } = initialData.cards["card-1"];
    await userEvent.click(within(card).getByRole("button", { name: `Editar ${title}` }));
    await userEvent.type(
      within(card).getByLabelText(`Detalles de ${title}`),
      " Con fechas."
    );

    demo().cards["card-1"].title = "Título de Ana";
    demo().cards["card-2"].title = "Otra de Ana";
    refresh();
    expect(await screen.findByText("Otra de Ana")).toBeVisible();
    await userEvent.click(within(card).getByRole("button", { name: "Guardar" }));

    expect(await within(card).findByText("Título de Ana")).toBeVisible();
    expect(update).toHaveBeenCalledWith("board-demo", "card-1", {
      details: `${initialData.cards["card-1"].details} Con fechas.`,
    });
  });

  it("ignora fallos pasajeros al actualizar y avisa si pierde el acceso", async () => {
    demo().members.push(ana);
    render(<ProjectApp />);
    await screen.findByTestId("card-card-1");

    vi.mocked(api.getBoard).mockRejectedValueOnce(new Error("Sin red"));
    refresh();
    await waitFor(() => expect(api.getBoard).toHaveBeenCalledTimes(2));
    expect(screen.getByTestId("card-card-1")).toBeVisible();

    vi.mocked(api.getBoard).mockRejectedValue(
      new ApiError("No existe el tablero.", 404)
    );
    await act(async () => {
      refresh();
    });
    expect(await screen.findByRole("alert")).toHaveTextContent("No existe el tablero.");
    expect(screen.queryByTestId("card-card-1")).not.toBeInTheDocument();
  });

  it("vuelve al inicio de sesión si caduca al actualizar", async () => {
    demo().members.push(ana);
    render(<ProjectApp />);
    await screen.findByTestId("card-card-1");
    vi.mocked(api.getBoard).mockRejectedValue(new ApiError("Caducada", 401));
    refresh();
    expect(await screen.findByRole("heading", { name: "Iniciar sesión" })).toBeVisible();
  });
});

describe("etiquetas, comentarios y actividad", () => {
  const demo = () => boardData["board-demo"];
  const { title } = initialData.cards["card-1"];
  let comments: Comment[];

  const comment = (id: string, body: string, author: string | null = "ana") => ({
    id,
    author_id: author && `user-${author}`,
    author,
    body,
    created_at: "2026-03-10T09:30:00Z",
  });
  const setComments = (next: Comment[]) => {
    comments = next;
    demo().cards["card-1"].comment_count = next.length;
  };
  const openCard = async () => {
    await userEvent.click(
      await screen.findByRole("button", {
        name: `Subtareas y comentarios de ${title} (${comments.length})`,
      })
    );
    return screen.getByRole("dialog", { name: "Subtareas y comentarios" });
  };

  beforeEach(() => {
    comments = [];
    vi.spyOn(api, "listComments").mockImplementation(async () => [...comments]);
  });

  it("guarda las etiquetas, solo si cambian, y filtra por ellas", async () => {
    const update = vi
      .spyOn(api, "updateCard")
      .mockImplementation(async (_id, cardId, changes) => {
        Object.assign(demo().cards[cardId], changes);
        return structuredClone(demo());
      });
    demo().cards["card-3"].labels = ["datos"];
    render(<ProjectApp />);
    const card = await screen.findByTestId("card-card-1");
    const edit = async (text: string) => {
      await userEvent.click(within(card).getByRole("button", { name: `Editar ${title}` }));
      const input = within(card).getByLabelText(`Etiquetas de ${title}`);
      await userEvent.clear(input);
      await userEvent.type(input, text);
      await userEvent.click(within(card).getByRole("button", { name: "Guardar" }));
      return input;
    };

    await edit("Web, API, web");
    expect(await within(card).findByTitle("Etiqueta: api")).toBeVisible();
    expect(update).toHaveBeenLastCalledWith("board-demo", "card-1", {
      labels: ["api", "web"],
    });
    await edit("web, api");
    expect(update).toHaveBeenCalledTimes(1);

    const filter = screen.getByLabelText("Filtrar por etiqueta");
    expect(within(filter).getAllByRole("option").map((o) => o.textContent)).toEqual([
      "Todas las etiquetas",
      "api",
      "datos",
      "web",
    ]);
    await userEvent.selectOptions(filter, "web");
    expect(screen.getAllByTestId(/^card-/)).toHaveLength(1);

    // Una etiqueta demasiado larga no se envía.
    const input = await edit("x".repeat(31));
    expect(input).toBeInvalid();
    expect(update).toHaveBeenCalledTimes(1);
    await userEvent.clear(input);
    await userEvent.click(within(card).getByRole("button", { name: "Guardar" }));
    // El filtro elegido se mantiene aunque la etiqueta ya no se use.
    await waitFor(() => expect(screen.queryAllByTestId(/^card-/)).toHaveLength(0));
    expect(filter).toHaveValue("web");
  });

  it("añade, completa y elimina subtareas con su progreso en la tarjeta", async () => {
    const list = () => demo().cards["card-1"].subtasks;
    const add = vi
      .spyOn(api, "addSubtask")
      .mockRejectedValueOnce(new Error("Sin conexión."))
      .mockImplementation(async (_board, _card, subtaskTitle) => {
        list().push({ id: `s${list().length}`, title: subtaskTitle, done: false });
        return structuredClone(demo());
      });
    const toggle = vi
      .spyOn(api, "setSubtaskDone")
      .mockImplementation(async (_board, _card, id, done) => {
        list().find((subtask) => subtask.id === id)!.done = done;
        return structuredClone(demo());
      });
    vi.spyOn(api, "deleteSubtask").mockImplementation(async (_board, _card, id) => {
      demo().cards["card-1"].subtasks = list().filter((subtask) => subtask.id !== id);
      return structuredClone(demo());
    });
    render(<ProjectApp />);
    const dialog = await openCard();
    const card = screen.getByTestId("card-card-1");
    const input = within(dialog).getByLabelText("Nueva subtarea");

    await userEvent.type(input, " Uno {Enter}");
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Sin conexión.");
    expect(input).toHaveValue(" Uno ");
    await userEvent.type(input, "{Enter}");
    expect(await within(card).findByText("0 de 1 subtarea")).toBeInTheDocument();
    expect(add).toHaveBeenLastCalledWith("board-demo", "card-1", "Uno");
    await userEvent.type(input, "Dos{Enter}");
    await userEvent.click(await within(dialog).findByRole("checkbox", { name: "Dos" }));
    expect(await within(card).findByText("1 de 2 subtareas")).toBeInTheDocument();
    expect(toggle).toHaveBeenCalledWith("board-demo", "card-1", "s1", true);
    expect(within(dialog).getByRole("checkbox", { name: "Dos" })).toBeChecked();

    await userEvent.click(
      within(dialog).getByRole("button", { name: "Eliminar subtarea Uno" })
    );
    expect(await within(card).findByText("1 de 1 subtarea")).toBeInTheDocument();
  });

  it("añade comentarios y conserva el texto si falla", async () => {
    const add = vi
      .spyOn(api, "addComment")
      .mockRejectedValueOnce(new Error("Sin conexión."))
      .mockImplementation(async (_board, _card, body) => {
        setComments([...comments, comment("c1", body, "usuario")]);
        return structuredClone(demo());
      });
    render(<ProjectApp />);
    const dialog = await openCard();
    expect(await within(dialog).findByText("Todavía no hay comentarios.")).toBeVisible();

    const input = within(dialog).getByLabelText("Nuevo comentario");
    await userEvent.type(input, "Primera nota ");
    const send = within(dialog).getByRole("button", { name: "Comentar" });
    await userEvent.click(send);
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Sin conexión.");
    expect(input).toHaveValue("Primera nota ");
    await userEvent.click(send);

    const list = await within(dialog).findByRole("list", { name: "Lista de comentarios" });
    expect(within(list).getByText("Primera nota")).toBeVisible();
    expect(input).toHaveValue("");
    expect(add).toHaveBeenLastCalledWith("board-demo", "card-1", "Primera nota");
    await userEvent.click(within(dialog).getByRole("button", { name: "Cerrar" }));
    expect(
      screen.getByRole("button", { name: `Subtareas y comentarios de ${title} (1)` })
    ).toBeVisible();
  });

  it("un miembro solo elimina sus comentarios, tras confirmar", async () => {
    vi.mocked(api.currentUser).mockResolvedValue(member);
    demo().members.push({ id: member.id, username: member.username });
    setComments([
      comment("c1", "De otra persona", "usuario"),
      comment("c2", "De Ana"),
      comment("c3", "Huérfano", null),
    ]);
    const remove = vi
      .spyOn(api, "deleteComment")
      .mockImplementation(async (_board, _card, id) => {
        setComments(comments.filter((item) => item.id !== id));
        return structuredClone(demo());
      });
    render(<ProjectApp />);
    const dialog = await openCard();
    expect(await within(dialog).findByText("Cuenta eliminada")).toBeVisible();
    const buttons = within(dialog).getAllByRole("button", { name: /^Eliminar/ });
    expect(buttons).toHaveLength(1);

    await userEvent.click(buttons[0]);
    await userEvent.click(
      within(screen.getByRole("dialog", { name: "Eliminar comentario" })).getByRole(
        "button",
        { name: "Eliminar" }
      )
    );
    await waitFor(() =>
      expect(within(dialog).queryByText("De Ana")).not.toBeInTheDocument()
    );
    expect(remove).toHaveBeenCalledWith("board-demo", "card-1", "c2");
    expect(within(dialog).getByText("De otra persona")).toBeVisible();
  });

  it("el propietario puede eliminar cualquier comentario y ve llegar los ajenos", async () => {
    demo().members.push({ id: member.id, username: member.username });
    setComments([comment("c1", "Uno"), comment("c2", "Dos", null)]);
    render(<ProjectApp />);
    const dialog = await openCard();
    expect(await within(dialog).findAllByRole("button", { name: /^Eliminar/ })).toHaveLength(2);

    setComments([...comments, comment("c3", "Tres")]);
    fireEvent(document, new Event("visibilitychange"));
    expect(await within(dialog).findByText("Tres")).toBeVisible();

    // Un fallo pasajero conserva lo ya cargado.
    vi.mocked(api.listComments).mockRejectedValueOnce(new Error("Sin red"));
    fireEvent(document, new Event("visibilitychange"));
    await waitFor(() => expect(api.listComments).toHaveBeenCalledTimes(3));
    expect(within(dialog).getByText("Tres")).toBeVisible();
    expect(within(dialog).queryByRole("alert")).not.toBeInTheDocument();
  });

  it("muestra la actividad y avisa si no carga", async () => {
    const entry = (id: number, author: string | null, description: string): Activity => ({
      id,
      author,
      description,
      created_at: "2026-03-10T09:30:00Z",
    });
    const list = vi
      .spyOn(api, "listActivity")
      .mockRejectedValueOnce(new Error("Sin conexión."))
      .mockResolvedValueOnce([])
      .mockResolvedValue([
        entry(2, "ana", "movió «A» a «Hecho»"),
        entry(1, null, "creó la tarjeta «A»"),
      ]);
    render(<ProjectApp />);
    const open = async () => {
      await userEvent.click(await screen.findByRole("button", { name: "Actividad" }));
      return screen.getByRole("dialog", { name: "Actividad" });
    };
    const close = async () =>
      userEvent.click(screen.getByRole("button", { name: "Cerrar" }));

    expect(await within(await open()).findByRole("alert")).toHaveTextContent("Sin conexión.");
    await close();
    expect(await within(await open()).findByText("Todavía no hay cambios.")).toBeVisible();
    await close();
    const items = await within(await open()).findAllByRole("listitem");
    expect(items[0]).toHaveTextContent("ana movió «A» a «Hecho»");
    expect(items[1]).toHaveTextContent("Cuenta eliminada creó la tarjeta «A»");
    expect(list).toHaveBeenCalledWith("board-demo");
  });

  it("vuelve al inicio de sesión si caduca al abrir un diálogo", async () => {
    vi.mocked(api.listComments).mockRejectedValue(new ApiError("Caducada", 401));
    render(<ProjectApp />);
    await userEvent.click(
      await screen.findByRole("button", { name: `Subtareas y comentarios de ${title} (0)` })
    );
    expect(await screen.findByRole("heading", { name: "Iniciar sesión" })).toBeVisible();
  });
});

describe("mis tareas", () => {
  const task = (id: string, title: string, due_date: string | null): Task => ({
    id,
    title,
    priority: "medium",
    due_date,
    board_id: "board-demo",
    board_name: "Tablero Kanban",
    column_title: "Pendiente",
  });

  it("agrupa las tareas por fecha y abre la tarjeta en su tablero", async () => {
    vi.spyOn(api, "listTasks").mockResolvedValue([
      task("card-1", "Atrasada", "2020-01-01"),
      task("card-2", "Para hoy", todayIso()),
      task("card-3", "Futura", "2999-01-01"),
      { ...task("card-4", "Algún día", null), priority: "high" },
    ]);
    vi.spyOn(api, "listComments").mockResolvedValue([]);
    // El tablero de la tarea se acaba de compartir: aún no está en la lista.
    vi.mocked(api.listBoards).mockResolvedValueOnce([boards[1]]);
    render(<ProjectApp />);
    await goTo("Mis tareas");

    const overdue = await screen.findByRole("region", { name: "Vencidas" });
    expect(overdue).toHaveTextContent("Tablero Kanban · Pendiente");
    expect(within(overdue).getByText(/^Venció el/)).toBeVisible();
    for (const [group, title] of [
      ["Hoy", "Para hoy"],
      ["Próximas", "Futura"],
      ["Sin fecha", "Algún día"],
    ]) {
      const region = screen.getByRole("region", { name: group });
      expect(within(region).getAllByRole("listitem")).toHaveLength(1);
      expect(region).toHaveTextContent(title);
    }
    expect(screen.getByText("Prioridad alta")).toBeVisible();

    await userEvent.click(screen.getByRole("button", { name: "Abrir Atrasada" }));
    const dialog = await screen.findByRole("dialog", {
      name: "Subtareas y comentarios",
    });
    expect(dialog).toHaveTextContent(initialData.cards["card-1"].title);
    expect(window.location.hash).toBe("#board-demo");

    // Volver al tablero desde el menú no reabre la tarjeta.
    await userEvent.click(within(dialog).getByRole("button", { name: "Cerrar" }));
    await goTo("Tableros");
    await goTo("Tablero");
    expect(await screen.findByTestId("card-card-1")).toBeVisible();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("indica que no hay tareas y muestra los errores", async () => {
    const list = vi
      .spyOn(api, "listTasks")
      .mockRejectedValueOnce(new Error("Sin conexión."))
      .mockResolvedValue([]);
    render(<ProjectApp />);
    await goTo("Mis tareas");
    expect(await screen.findByRole("alert")).toHaveTextContent("Sin conexión.");
    await goTo("Tableros");
    await goTo("Mis tareas");
    expect(await screen.findByText("No tienes tareas pendientes.")).toBeVisible();
    expect(list).toHaveBeenCalledTimes(2);
  });
});
