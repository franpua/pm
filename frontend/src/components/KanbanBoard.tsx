"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import clsx from "clsx";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  closestCorners,
  pointerWithin,
  type Announcements,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import { KanbanColumn } from "@/components/KanbanColumn";
import { KanbanCardPreview } from "@/components/KanbanCardPreview";
import { ChatPanel } from "@/components/ChatPanel";
import { ActivityDialog } from "@/components/ActivityDialog";
import { CardDialog } from "@/components/CardDialog";
import { BoardToolbar } from "@/components/BoardToolbar";
import { ColumnsDialog } from "@/components/ColumnsDialog";
import { MembersDialog } from "@/components/MembersDialog";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { ApiError, api, type ChatMessage } from "@/lib/api";
import { getErrorMessage } from "@/lib/errors";
import {
  UNASSIGNED,
  boardLabels,
  computeDropPosition,
  matchesFilters,
  noFilters,
  type BoardData,
} from "@/lib/kanban";
import type { Save } from "@/lib/useMutations";

type KanbanBoardProps = {
  boardId: string;
  // Tarjeta cuyo diálogo se abre al cargar; null si ninguna.
  initialCardId: string | null;
  messages: ChatMessage[];
  isPending: boolean;
  errorMessage: string;
  save: Save;
  currentUserId: string;
  queueRead: <T>(operation: () => Promise<T>) => Promise<T>;
  // Devuelve el tablero con los cambios que haya hecho el asistente.
  onChat: (message: string) => Promise<BoardData>;
  onSessionExpired: () => void;
};

// Cada cuánto se piden los cambios de otras personas en un tablero compartido.
export const REFRESH_INTERVAL = 10_000;

// Con teclado no hay coordenadas de puntero; se usa la tarjeta más cercana.
const collisionDetection: CollisionDetection = (args) =>
  args.pointerCoordinates ? pointerWithin(args) : closestCorners(args);

const screenReaderInstructions = {
  draggable:
    "Pulsa espacio o intro para levantar la tarjeta, usa las flechas para moverla y vuelve a pulsar espacio o intro para soltarla. Escape cancela.",
};

// Se monta uno por tablero (key): al cambiar de tablero empieza de cero.
export const KanbanBoard = ({
  boardId,
  initialCardId,
  messages,
  isPending,
  errorMessage,
  save,
  currentUserId,
  queueRead,
  onChat,
  onSessionExpired,
}: KanbanBoardProps) => {
  const [board, setBoard] = useState<BoardData | null>(null);
  const [loadError, setLoadError] = useState("");
  const [retryCount, setRetryCount] = useState(0);
  const [chosenFilters, setFilters] = useState(noFilters);
  const [isEditingColumns, setIsEditingColumns] = useState(false);
  const [activeCardId, setActiveCardId] = useState<string | null>(null);
  const [cardIdToDelete, setCardIdToDelete] = useState<string | null>(null);
  const [isEditingMembers, setIsEditingMembers] = useState(false);
  const [isShowingActivity, setIsShowingActivity] = useState(false);
  const [openCardId, setOpenCardId] = useState(initialCardId);
  const isDraggingRef = useRef(false);
  const sessionExpiredRef = useRef(onSessionExpired);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  useEffect(() => {
    sessionExpiredRef.current = onSessionExpired;
  }, [onSessionExpired]);

  useEffect(() => {
    let cancelled = false;

    queueRead(() => api.getBoard(boardId))
      .then((loaded) => {
        if (!cancelled) {
          setBoard(loaded);
        }
      })
      .catch((error: unknown) => {
        if (cancelled) {
          return;
        }
        if (error instanceof ApiError && error.status === 401) {
          sessionExpiredRef.current();
          return;
        }
        setLoadError(getErrorMessage(error));
      });
    return () => {
      cancelled = true;
    };
  }, [boardId, queueRead, retryCount]);

  const isShared = board !== null && board.members.length > 1;
  useEffect(() => {
    if (!isShared) {
      return;
    }
    let cancelled = false;
    let isRefreshing = false;

    const refresh = async () => {
      if (document.hidden || isRefreshing) {
        return;
      }
      isRefreshing = true;
      try {
        const updated = await queueRead(() => api.getBoard(boardId));
        // Cambiar las tarjetas en pleno arrastre movería el destino.
        if (!cancelled && !isDraggingRef.current) {
          setBoard(updated);
        }
      } catch (error) {
        if (cancelled || !(error instanceof ApiError)) {
          return;
        }
        if (error.status === 401) {
          sessionExpiredRef.current();
        } else if (error.status === 404) {
          // Se ha eliminado el tablero o retirado el acceso.
          setLoadError(error.message);
          setBoard(null);
        }
      } finally {
        isRefreshing = false;
      }
    };

    const timer = setInterval(() => void refresh(), REFRESH_INTERVAL);
    const handleVisibility = () => void refresh();
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      cancelled = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [boardId, isShared, queueRead]);

  // Lecturas de los diálogos; el tablero gestiona la sesión caducada.
  const readForDialog = useCallback(
    async <T,>(operation: () => Promise<T>): Promise<T> => {
      try {
        return await queueRead(operation);
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) {
          sessionExpiredRef.current();
        }
        throw error;
      }
    },
    [queueRead]
  );

  if (!board) {
    return loadError ? (
      <div className="panel flex flex-col items-center gap-4">
        <p role="alert" className="text-sm font-medium text-red-700">
          No se pudo cargar el tablero: {loadError}
        </p>
        <button
          type="button"
          onClick={() => {
            setLoadError("");
            setRetryCount((count) => count + 1);
          }}
          className="button-primary"
        >
          Reintentar
        </button>
      </div>
    ) : (
      <p role="status" className="p-4 text-sm text-[var(--gray-text)]">
        Cargando el tablero...
      </p>
    );
  }

  const cardsById = board.cards;
  const activeCard = activeCardId ? cardsById[activeCardId] : null;
  const cardToDelete = cardIdToDelete ? cardsById[cardIdToDelete] : null;
  const openCard = openCardId ? cardsById[openCardId] : null;
  const doneColumn = board.columns[board.columns.length - 1];
  // Sin esa persona en el tablero, el selector no mostraría el filtro que se aplica.
  const canFilterByAssignee =
    board.members.length > 1 &&
    (chosenFilters.assignee === UNASSIGNED ||
      board.members.some(({ id }) => id === chosenFilters.assignee));
  const filters = canFilterByAssignee
    ? chosenFilters
    : { ...chosenFilters, assignee: "" };
  const isFiltering =
    filters.text.trim() !== "" ||
    filters.priority !== "" ||
    filters.label !== "" ||
    filters.assignee !== "" ||
    filters.onlyOverdue;
  // Los movimientos se calculan sobre las columnas completas, también con filtros.
  const visibleCards = new Map(
    board.columns.map((column) => [
      column.id,
      column.cardIds
        .map((cardId) => cardsById[cardId])
        .filter((card) => matchesFilters(card, filters, column === doneColumn)),
    ])
  );
  const visibleCount = [...visibleCards.values()].reduce(
    (total, cards) => total + cards.length,
    0
  );

  const saveBoard = (operation: () => Promise<BoardData>) =>
    save(operation, setBoard);

  const describeTarget = (id: string) => {
    const column = board.columns.find(
      (candidate) => candidate.id === id || candidate.cardIds.includes(id)
    );
    if (!column) {
      return "fuera de las columnas";
    }
    return id === column.id
      ? `en la columna ${column.title}`
      : `sobre ${cardsById[id]?.title} en la columna ${column.title}`;
  };
  const cardTitle = (id: string | number) => cardsById[String(id)]?.title ?? "";
  const announcements: Announcements = {
    onDragStart: ({ active }) => `Tarjeta ${cardTitle(active.id)} levantada.`,
    onDragOver: ({ active, over }) =>
      `Tarjeta ${cardTitle(active.id)} ${over ? describeTarget(String(over.id)) : "fuera de las columnas"}.`,
    onDragEnd: ({ active, over }) =>
      `Tarjeta ${cardTitle(active.id)} soltada ${over ? describeTarget(String(over.id)) : "sin moverla"}.`,
    onDragCancel: ({ active }) =>
      `Movimiento de ${cardTitle(active.id)} cancelado.`,
  };

  const handleDragStart = (event: DragStartEvent) => {
    isDraggingRef.current = true;
    setActiveCardId(String(event.active.id));
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    isDraggingRef.current = false;
    setActiveCardId(null);
    if (!over) {
      return;
    }

    const activeId = String(active.id);
    const initialRect = active.rect.current.initial;
    const activeCenterY = initialRect
      ? initialRect.top + event.delta.y + initialRect.height / 2
      : active.rect.current.translated
        ? active.rect.current.translated.top +
          active.rect.current.translated.height / 2
        : null;
    const target = computeDropPosition(board.columns, activeId, String(over.id), {
      isKeyboard: event.activatorEvent instanceof KeyboardEvent,
      pointerY:
        event.activatorEvent instanceof MouseEvent
          ? event.activatorEvent.clientY + event.delta.y
          : activeCenterY,
      overRect: over.rect,
    });
    if (!target) {
      return;
    }

    void saveBoard(() =>
      api.moveCard(boardId, activeId, target.columnId, target.position)
    );
  };

  const handleChat = async (message: string) => {
    setBoard(await onChat(message));
  };

  return (
    <>
      <BoardToolbar
        filters={filters}
        isFiltering={isFiltering}
        visibleCount={visibleCount}
        totalCount={Object.keys(cardsById).length}
        onChange={setFilters}
        members={board.members}
        labels={boardLabels(board)}
        onShowActivity={() => setIsShowingActivity(true)}
        onEditMembers={() => setIsEditingMembers(true)}
        onEditColumns={() => setIsEditingColumns(true)}
      />
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-3 xl:grid-cols-[minmax(0,1fr)_280px] 2xl:grid-cols-[minmax(0,1fr)_340px]">
        <DndContext
          sensors={sensors}
          collisionDetection={collisionDetection}
          accessibility={{ announcements, screenReaderInstructions }}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
          onDragCancel={() => {
            isDraggingRef.current = false;
            setActiveCardId(null);
          }}
        >
          {/* Hasta cinco columnas caben sin desplazamiento desde 1024 px. */}
          <section
            style={{ "--columns": board.columns.length } as CSSProperties}
            className={clsx(
              "relative grid gap-3 sm:grid-cols-[repeat(var(--columns),minmax(220px,1fr))] sm:overflow-x-auto sm:p-0.5",
              board.columns.length <= 5 &&
                "lg:grid-cols-[repeat(var(--columns),minmax(0,1fr))] lg:overflow-visible lg:p-0"
            )}
          >
            {board.columns.map((column) => (
              <KanbanColumn
                key={column.id}
                column={column}
                cards={visibleCards.get(column.id)!}
                isDone={column === doneColumn}
                members={board.members}
                isFiltering={isFiltering}
                dragDisabled={isPending}
                onRename={(columnId, title) =>
                  saveBoard(() => api.renameColumn(boardId, columnId, title))
                }
                onAddCard={(columnId, card) =>
                  saveBoard(() => api.createCard(boardId, columnId, card))
                }
                onDeleteCard={setCardIdToDelete}
                onOpenCard={setOpenCardId}
                onUpdateCard={(cardId, card) =>
                  saveBoard(() => api.updateCard(boardId, cardId, card))
                }
              />
            ))}
          </section>
          <DragOverlay>
            {activeCard ? (
              <KanbanCardPreview
                card={activeCard}
                members={board.members}
                isDone={doneColumn.cardIds.includes(activeCard.id)}
              />
            ) : null}
          </DragOverlay>
        </DndContext>
        <div className="xl:sticky xl:top-3">
          <ChatPanel messages={messages} onSend={handleChat} />
        </div>
      </div>

      {isShowingActivity && (
        <ActivityDialog
          board={board}
          read={readForDialog}
          onClose={() => setIsShowingActivity(false)}
        />
      )}
      {openCard && (
        <CardDialog
          board={board}
          card={openCard}
          currentUserId={currentUserId}
          isPending={isPending}
          errorMessage={errorMessage}
          read={readForDialog}
          onAddSubtask={(title) =>
            saveBoard(() => api.addSubtask(boardId, openCard.id, title))
          }
          onToggleSubtask={(subtaskId, done) =>
            void saveBoard(() =>
              api.setSubtaskDone(boardId, openCard.id, subtaskId, done)
            )
          }
          onDeleteSubtask={(subtaskId) =>
            void saveBoard(() =>
              api.deleteSubtask(boardId, openCard.id, subtaskId)
            )
          }
          onAddComment={(body) =>
            saveBoard(() => api.addComment(boardId, openCard.id, body))
          }
          onDeleteComment={(commentId) =>
            void saveBoard(() =>
              api.deleteComment(boardId, openCard.id, commentId)
            )
          }
          onClose={() => setOpenCardId(null)}
        />
      )}
      {isEditingMembers && (
        <MembersDialog
          members={board.members}
          ownerId={board.owner_id}
          canManage={board.owner_id === currentUserId}
          isPending={isPending}
          errorMessage={errorMessage}
          onAdd={(username) => saveBoard(() => api.addMember(boardId, username))}
          onRemove={(userId) =>
            void saveBoard(async () => {
              await api.removeMember(boardId, userId);
              return api.getBoard(boardId);
            })
          }
          onClose={() => setIsEditingMembers(false)}
        />
      )}
      {isEditingColumns && (
        <ColumnsDialog
          columns={board.columns}
          isPending={isPending}
          errorMessage={errorMessage}
          onAdd={(title) => saveBoard(() => api.createColumn(boardId, title))}
          onMove={(columnId, position) =>
            void saveBoard(() => api.moveColumn(boardId, columnId, position))
          }
          onDelete={(columnId) =>
            void saveBoard(() => api.deleteColumn(boardId, columnId))
          }
          onClose={() => setIsEditingColumns(false)}
        />
      )}
      {cardToDelete && (
        <ConfirmDialog
          title="Eliminar tarjeta"
          description={`Se eliminará "${cardToDelete.title}". Esta acción no se puede deshacer.`}
          onConfirm={() =>
            void saveBoard(() => api.deleteCard(boardId, cardToDelete.id))
          }
          onClose={() => setCardIdToDelete(null)}
        />
      )}
    </>
  );
};
