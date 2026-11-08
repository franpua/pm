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

export const initialData: BoardData = {
  columns: [
    { id: "col-backlog", title: "Pendiente", cardIds: ["card-1", "card-2"] },
    { id: "col-discovery", title: "Análisis", cardIds: ["card-3"] },
    {
      id: "col-progress",
      title: "En curso",
      cardIds: ["card-4", "card-5"],
    },
    { id: "col-review", title: "Revisión", cardIds: ["card-6"] },
    { id: "col-done", title: "Hecho", cardIds: ["card-7", "card-8"] },
  ],
  cards: {
    "card-1": {
      id: "card-1",
      title: "Definir los objetivos de la hoja de ruta",
      details: "Proponer los objetivos trimestrales con indicadores de impacto.",
    },
    "card-2": {
      id: "card-2",
      title: "Recopilar opiniones de clientes",
      details: "Revisar las consultas de soporte, las notas de ventas y las bajas.",
    },
    "card-3": {
      id: "card-3",
      title: "Crear un prototipo de analítica",
      details: "Diseñar la vista inicial del panel y sus datos principales.",
    },
    "card-4": {
      id: "card-4",
      title: "Unificar los nombres de estado",
      details: "Mantener etiquetas claras y coherentes en todo el tablero.",
    },
    "card-5": {
      id: "card-5",
      title: "Diseñar las tarjetas",
      details: "Mejorar la jerarquía y el espaciado para leer las tareas de un vistazo.",
    },
    "card-6": {
      id: "card-6",
      title: "Revisar las interacciones",
      details: "Comprobar los estados al pasar el cursor, enfocar y cargar.",
    },
    "card-7": {
      id: "card-7",
      title: "Publicar la página de marketing",
      details: "Texto aprobado y recursos gráficos listos para publicar.",
    },
    "card-8": {
      id: "card-8",
      title: "Cerrar el ciclo de incorporación",
      details: "Documentar los cambios y compartirlos con el equipo.",
    },
  },
};

const isColumnId = (columns: Column[], id: string) =>
  columns.some((column) => column.id === id);

const findColumnId = (columns: Column[], id: string) => {
  if (isColumnId(columns, id)) {
    return id;
  }
  return columns.find((column) => column.cardIds.includes(id))?.id;
};

export const moveCard = (
  columns: Column[],
  activeId: string,
  overId: string
): Column[] => {
  const activeColumnId = findColumnId(columns, activeId);
  const overColumnId = findColumnId(columns, overId);

  if (!activeColumnId || !overColumnId) {
    return columns;
  }

  const activeColumn = columns.find((column) => column.id === activeColumnId);
  const overColumn = columns.find((column) => column.id === overColumnId);

  if (!activeColumn || !overColumn) {
    return columns;
  }

  const isOverColumn = isColumnId(columns, overId);

  if (activeColumnId === overColumnId) {
    if (isOverColumn) {
      const nextCardIds = activeColumn.cardIds.filter(
        (cardId) => cardId !== activeId
      );
      nextCardIds.push(activeId);
      return columns.map((column) =>
        column.id === activeColumnId
          ? { ...column, cardIds: nextCardIds }
          : column
      );
    }

    const oldIndex = activeColumn.cardIds.indexOf(activeId);
    const newIndex = activeColumn.cardIds.indexOf(overId);

    if (oldIndex === -1 || newIndex === -1 || oldIndex === newIndex) {
      return columns;
    }

    const nextCardIds = [...activeColumn.cardIds];
    nextCardIds.splice(oldIndex, 1);
    nextCardIds.splice(newIndex, 0, activeId);

    return columns.map((column) =>
      column.id === activeColumnId
        ? { ...column, cardIds: nextCardIds }
        : column
    );
  }

  const activeIndex = activeColumn.cardIds.indexOf(activeId);
  if (activeIndex === -1) {
    return columns;
  }

  const nextActiveCardIds = [...activeColumn.cardIds];
  nextActiveCardIds.splice(activeIndex, 1);

  const nextOverCardIds = [...overColumn.cardIds];
  if (isOverColumn) {
    nextOverCardIds.push(activeId);
  } else {
    const overIndex = overColumn.cardIds.indexOf(overId);
    const insertIndex = overIndex === -1 ? nextOverCardIds.length : overIndex;
    nextOverCardIds.splice(insertIndex, 0, activeId);
  }

  return columns.map((column) => {
    if (column.id === activeColumnId) {
      return { ...column, cardIds: nextActiveCardIds };
    }
    if (column.id === overColumnId) {
      return { ...column, cardIds: nextOverCardIds };
    }
    return column;
  });
};

export const createId = (prefix: string) => {
  const randomPart = Math.random().toString(36).slice(2, 8);
  const timePart = Date.now().toString(36);
  return `${prefix}-${randomPart}${timePart}`;
};
