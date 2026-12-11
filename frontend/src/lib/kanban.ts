export type Card = {
  id: string;
  title: string;
  details: string;
};

export type Column = {
  id: string;
  title: string;
  cardIds: string[];
};

export type BoardData = {
  columns: Column[];
  cards: Record<string, Card>;
};

// Deben coincidir con los límites de backend/app/schemas.py.
export const MAX_COLUMN_TITLE_LENGTH = 100;
export const MAX_CARD_TITLE_LENGTH = 200;
export const MAX_CARD_DETAILS_LENGTH = 5000;

export type DropContext = {
  isKeyboard: boolean;
  // Coordenada vertical del puntero al soltar; null si no se conoce.
  pointerY: number | null;
  overRect: { top: number; height: number };
};

// Devuelve la columna y posición de destino, o null si el movimiento no cambia nada.
export const computeDropPosition = (
  columns: Column[],
  activeId: string,
  overId: string,
  { isKeyboard, pointerY, overRect }: DropContext
): { columnId: string; position: number } | null => {
  if (activeId === overId) {
    return null;
  }
  const sourceColumn = columns.find((column) =>
    column.cardIds.includes(activeId)
  );
  const targetColumn = columns.find(
    (column) => column.id === overId || column.cardIds.includes(overId)
  );
  if (!sourceColumn || !targetColumn) {
    return null;
  }

  const currentPosition = sourceColumn.cardIds.indexOf(activeId);
  const targetCardIds = targetColumn.cardIds.filter(
    (cardId) => cardId !== activeId
  );
  const overIndex = targetCardIds.indexOf(overId);
  // Con teclado la tarjeta queda alineada con la de destino: al bajar dentro
  // de la misma columna ocupa su lugar; en otra columna se inserta antes.
  // Con puntero se inserta después si se suelta en la mitad inferior.
  const shouldInsertAfter =
    overId !== targetColumn.id &&
    (isKeyboard
      ? sourceColumn.id === targetColumn.id &&
        targetColumn.cardIds.indexOf(overId) > currentPosition
      : pointerY !== null && pointerY > overRect.top + overRect.height / 2);
  const position =
    overId === targetColumn.id || overIndex < 0
      ? targetCardIds.length
      : overIndex + Number(shouldInsertAfter);
  if (sourceColumn.id === targetColumn.id && currentPosition === position) {
    return null;
  }
  return { columnId: targetColumn.id, position };
};
