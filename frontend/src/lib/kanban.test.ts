import { computeDropPosition, type Column, type DropContext } from "@/lib/kanban";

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
