import {
  computeDropPosition,
  isOverdue,
  matchesFilters,
  noFilters,
  parseLabels,
  todayIso,
  type Card,
  type CardFilters,
  type Column,
  type DropContext,
} from "@/lib/kanban";

describe("computeDropPosition", () => {
  const columns: Column[] = [
    { id: "col-a", title: "A", cardIds: ["card-1", "card-2", "card-3"] },
    { id: "col-b", title: "B", cardIds: ["card-4", "card-5"] },
    { id: "col-c", title: "C", cardIds: [] },
  ];
  // La tarjeta de destino ocupa de y=100 a y=200; la mitad está en y=150.
  const overRect = { top: 100, height: 100 };
  const pointerAt = (pointerY: number | null): DropContext => ({
    isKeyboard: false,
    pointerY,
    overRect,
  });
  const keyboard: DropContext = { isKeyboard: true, pointerY: 150, overRect };

  it("inserts before or after a card in another column by pointer half", () => {
    expect(computeDropPosition(columns, "card-1", "card-5", pointerAt(120))).toEqual(
      { columnId: "col-b", position: 1 }
    );
    expect(computeDropPosition(columns, "card-1", "card-5", pointerAt(180))).toEqual(
      { columnId: "col-b", position: 2 }
    );
  });

  it("reorders within the same column by pointer half", () => {
    expect(computeDropPosition(columns, "card-1", "card-3", pointerAt(180))).toEqual(
      { columnId: "col-a", position: 2 }
    );
    expect(computeDropPosition(columns, "card-3", "card-1", pointerAt(120))).toEqual(
      { columnId: "col-a", position: 0 }
    );
  });

  it("appends when dropped on a column", () => {
    expect(computeDropPosition(columns, "card-1", "col-c", pointerAt(120))).toEqual(
      { columnId: "col-c", position: 0 }
    );
    expect(computeDropPosition(columns, "card-4", "col-a", pointerAt(120))).toEqual(
      { columnId: "col-a", position: 3 }
    );
  });

  it("inserts before when the pointer position is unknown", () => {
    expect(computeDropPosition(columns, "card-1", "card-5", pointerAt(null))).toEqual(
      { columnId: "col-b", position: 1 }
    );
  });

  it("takes the place of the target card with the keyboard", () => {
    expect(computeDropPosition(columns, "card-1", "card-2", keyboard)).toEqual({
      columnId: "col-a",
      position: 1,
    });
    expect(computeDropPosition(columns, "card-3", "card-2", keyboard)).toEqual({
      columnId: "col-a",
      position: 1,
    });
    expect(computeDropPosition(columns, "card-1", "card-4", keyboard)).toEqual({
      columnId: "col-b",
      position: 0,
    });
  });

  it("returns null when nothing would change", () => {
    expect(computeDropPosition(columns, "card-1", "card-1", pointerAt(180))).toBeNull();
    expect(computeDropPosition(columns, "card-2", "card-1", pointerAt(180))).toBeNull();
    expect(computeDropPosition(columns, "card-3", "col-a", pointerAt(120))).toBeNull();
    expect(computeDropPosition(columns, "missing", "card-1", pointerAt(120))).toBeNull();
  });
});

describe("fechas y filtros", () => {
  const card: Card = {
    id: "card-1",
    title: "Diseño de Página",
    details: "Revisar los textos",
    priority: "high",
    due_date: "2026-03-10",
    assignee_id: null,
    labels: ["diseño", "web"],
    comment_count: 0,
    subtasks: [],
  };

  it("usa la fecha local en formato ISO", () => {
    expect(todayIso(new Date(2026, 0, 5, 23, 59))).toBe("2026-01-05");
  });

  it("una tarjeta vence al día siguiente de su fecha y nunca si está terminada", () => {
    expect(isOverdue(card, false, "2026-03-10")).toBe(false);
    expect(isOverdue(card, false, "2026-03-11")).toBe(true);
    expect(isOverdue(card, true, "2026-03-11")).toBe(false);
    expect(isOverdue({ ...card, due_date: null }, false, "2026-03-11")).toBe(false);
  });

  it("combina todos los filtros", () => {
    const matches = (filters: Partial<CardFilters>) =>
      matchesFilters(card, { ...noFilters, ...filters }, false, "2026-03-11");
    expect(matches({})).toBe(true);
    expect(matches({ text: " pagina " })).toBe(true);
    expect(matches({ text: "textos" })).toBe(true);
    expect(matches({ text: "otra" })).toBe(false);
    expect(matches({ priority: "high", onlyOverdue: true })).toBe(true);
    expect(matches({ text: "pagina", priority: "low" })).toBe(false);
    expect(matches({ text: "web" })).toBe(true);
    expect(matches({ label: "web", priority: "high" })).toBe(true);
    expect(matches({ label: "we" })).toBe(false);
  });

  it("interpreta las etiquetas escritas igual que el servidor", () => {
    expect(parseLabels(" Web, API,, web , ")).toEqual(["api", "web"]);
    expect(parseLabels("  ")).toEqual([]);
  });
});
