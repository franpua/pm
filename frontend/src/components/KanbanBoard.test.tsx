import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach } from "vitest";
import { KanbanBoard } from "@/components/KanbanBoard";

const getFirstColumn = () => screen.getAllByTestId(/column-/i)[0];

const login = async (username = "usuario", password = "contraseña") => {
  await userEvent.type(screen.getByLabelText("Usuario"), username);
  await userEvent.type(screen.getByLabelText("Contraseña"), password);
  await userEvent.click(screen.getByRole("button", { name: "Entrar" }));
};

describe("KanbanBoard", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("rejects incorrect credentials without showing the board", async () => {
    render(<KanbanBoard />);
    await login("usuario", "incorrecta");

    expect(screen.getByRole("alert")).toHaveTextContent(
      "El usuario o la contraseña no son correctos."
    );
    expect(screen.queryByTestId(/column-/i)).not.toBeInTheDocument();
    expect(localStorage.getItem("project-manager-demo-session")).toBeNull();
  });

  it("logs in and logs out", async () => {
    render(<KanbanBoard />);
    await login();

    expect(screen.getByRole("heading", { name: "Tablero Kanban" })).toBeVisible();
    expect(localStorage.getItem("project-manager-demo-session")).toBe("active");

    await userEvent.click(screen.getByRole("button", { name: "Cerrar sesión" }));

    expect(screen.getByRole("heading", { name: "Iniciar sesión" })).toBeVisible();
    expect(screen.queryByTestId(/column-/i)).not.toBeInTheDocument();
    expect(localStorage.getItem("project-manager-demo-session")).toBeNull();
  });

  it("shows the login screen before authentication", () => {
    render(<KanbanBoard />);
    expect(screen.getByRole("heading", { name: "Iniciar sesión" })).toBeVisible();
  });

  it("renders five columns after login", async () => {
    localStorage.setItem("project-manager-demo-session", "active");
    render(<KanbanBoard />);
    await screen.findByRole("heading", { name: "Tablero Kanban" });
    expect(screen.getAllByTestId(/column-/i)).toHaveLength(5);
  });

  it("renames a column", async () => {
    localStorage.setItem("project-manager-demo-session", "active");
    render(<KanbanBoard />);
    await screen.findByRole("heading", { name: "Tablero Kanban" });
    const column = getFirstColumn();
    const input = within(column).getByLabelText("Nombre de la columna");
    await userEvent.clear(input);
    await userEvent.type(input, "New Name");
    expect(input).toHaveValue("New Name");
  });

  it("adds and removes a card", async () => {
    localStorage.setItem("project-manager-demo-session", "active");
    render(<KanbanBoard />);
    await screen.findByRole("heading", { name: "Tablero Kanban" });
    const column = getFirstColumn();
    const addButton = within(column).getByRole("button", {
      name: /añadir una tarjeta/i,
    });
    await userEvent.click(addButton);

    const titleInput = within(column).getByPlaceholderText(/título de la tarjeta/i);
    await userEvent.type(titleInput, "New card");
    const detailsInput = within(column).getByPlaceholderText(/detalles/i);
    await userEvent.type(detailsInput, "Notes");

    await userEvent.click(
      within(column).getByRole("button", { name: /añadir tarjeta/i })
    );

    expect(within(column).getByText("New card")).toBeInTheDocument();

    const deleteButton = within(column).getByRole("button", {
      name: /eliminar new card/i,
    });
    await userEvent.click(deleteButton);

    expect(within(column).queryByText("New card")).not.toBeInTheDocument();
  });
});
