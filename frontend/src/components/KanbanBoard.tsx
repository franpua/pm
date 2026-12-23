"use client";

import { useEffect, useMemo, useRef, useState } from "react";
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
import { DeleteCardDialog } from "@/components/DeleteCardDialog";
import { DemoLogin } from "@/components/DemoLogin";
import { LogoutIcon } from "@/components/Icons";
import { ApiError, api } from "@/lib/api";
import type { ChatMessage } from "@/lib/api";
import { computeDropPosition, type BoardData } from "@/lib/kanban";

type SessionState = "checking" | "signed-out" | "signed-in" | "error";

// Con teclado no hay coordenadas de puntero; se usa la tarjeta más cercana.
const collisionDetection: CollisionDetection = (args) =>
  args.pointerCoordinates ? pointerWithin(args) : closestCorners(args);

const screenReaderInstructions = {
  draggable:
    "Pulsa espacio o intro para levantar la tarjeta, usa las flechas para moverla y vuelve a pulsar espacio o intro para soltarla. Escape cancela.",
};

const getErrorMessage = (error: unknown) =>
  error instanceof Error
    ? error.message
    : "No se pudo completar la operación. Inténtalo de nuevo.";

export const KanbanBoard = () => {
  const [board, setBoard] = useState<BoardData | null>(null);
  const [username, setUsername] = useState("");
  const [sessionState, setSessionState] = useState<SessionState>("checking");
  const [activeCardId, setActiveCardId] = useState<string | null>(null);
  const [cardIdToDelete, setCardIdToDelete] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState("");
  const [authNotice, setAuthNotice] = useState("");
  const [pendingMutations, setPendingMutations] = useState(0);
  const [isChatPending, setIsChatPending] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const mutationQueue = useRef<Promise<void>>(Promise.resolve());

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  useEffect(() => {
    let cancelled = false;

    const loadSession = async () => {
      try {
        const user = await api.currentUser();
        const loadedBoard = await api.getBoard();
        if (cancelled) {
          return;
        }
        setUsername(user.username);
        setBoard(loadedBoard);
        setSessionState("signed-in");
      } catch (error) {
        if (cancelled) {
          return;
        }
        if (error instanceof ApiError && error.status === 401) {
          setBoard(null);
          setUsername("");
          setSessionState("signed-out");
          return;
        }
        setErrorMessage(getErrorMessage(error));
        setSessionState("error");
      }
    };

    void loadSession();
    return () => {
      cancelled = true;
    };
  }, [retryCount]);

  const cardsById = useMemo(() => board?.cards ?? {}, [board?.cards]);
  const activeCard = activeCardId ? cardsById[activeCardId] : null;
  const cardToDelete = cardIdToDelete ? cardsById[cardIdToDelete] : null;

  const describeTarget = (id: string) => {
    const column = board?.columns.find(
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

  const handleLogin = async (user: string, password: string) => {
    const session = await api.login(user, password);
    const loadedBoard = await api.getBoard();
    setUsername(session.username);
    setBoard(loadedBoard);
    setErrorMessage("");
    setAuthNotice("");
    setSessionState("signed-in");
    // En pantallas bajas el formulario se desplaza; el tablero empieza arriba.
    document.documentElement.scrollTop = 0;
  };

  const runMutation = async (
    operation: () => Promise<BoardData>
  ): Promise<boolean> => {
    setErrorMessage("");
    setPendingMutations((count) => count + 1);
    const result = mutationQueue.current.then(operation);
    mutationQueue.current = result.then(
      () => undefined,
      () => undefined
    );

    try {
      setBoard(await result);
      return true;
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        setBoard(null);
        setUsername("");
        setSessionState("signed-out");
        setAuthNotice("La sesión ha expirado. Inicia sesión de nuevo.");
        setErrorMessage("");
        return false;
      }
      setErrorMessage(getErrorMessage(error));
      return false;
    } finally {
      setPendingMutations((count) => count - 1);
    }
  };

  const handleLogout = async () => {
    setErrorMessage("");
    setIsLoggingOut(true);
    try {
      // Los cambios en cola se guardan antes de cerrar la sesión; si no, se
      // ejecutarían sin sesión y mostrarían un falso aviso de caducidad.
      await mutationQueue.current;
      await api.logout();
      setBoard(null);
      setUsername("");
      setAuthNotice("");
      setSessionState("signed-out");
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
    } finally {
      setIsLoggingOut(false);
    }
  };

  const handleDragStart = (event: DragStartEvent) => {
    setActiveCardId(String(event.active.id));
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    setActiveCardId(null);
    if (!over || !board) {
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

    void runMutation(() =>
      api.moveCard(activeId, target.columnId, target.position)
    );
  };

  const handleRenameColumn = (columnId: string, title: string) => {
    if (!title.trim()) {
      setErrorMessage("El nombre de la columna no puede estar vacío.");
      return Promise.resolve(false);
    }
    return runMutation(() => api.renameColumn(columnId, title.trim()));
  };

  const handleAddCard = (columnId: string, title: string, details: string) =>
    runMutation(() => api.createCard(columnId, title, details));

  const handleUpdateCard = (
    cardId: string,
    title: string,
    details: string
  ) => {
    if (!title.trim()) {
      setErrorMessage("El título de la tarjeta no puede estar vacío.");
      return Promise.resolve(false);
    }
    return runMutation(() =>
      api.updateCard(cardId, title.trim(), details.trim())
    );
  };

  const handleChat = async (message: string, history: ChatMessage[]) => {
    setErrorMessage("");
    setPendingMutations((count) => count + 1);
    setIsChatPending(true);
    const result = mutationQueue.current.then(async () => {
      const response = await api.chat(message, history);
      setBoard(response.board);
      return response.reply;
    });
    mutationQueue.current = result.then(
      () => undefined,
      () => undefined
    );

    try {
      return await result;
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        setBoard(null);
        setUsername("");
        setSessionState("signed-out");
        setAuthNotice("La sesión ha expirado. Inicia sesión de nuevo.");
        throw new Error("La sesión ha expirado. Inicia sesión de nuevo.");
      }
      throw error;
    } finally {
      setPendingMutations((count) => count - 1);
      setIsChatPending(false);
    }
  };

  if (sessionState === "checking") {
    return (
      <main className="flex min-h-dvh items-center justify-center px-6">
        <p role="status" className="text-sm font-medium text-[var(--gray-text)]">
          Comprobando la sesión...
        </p>
      </main>
    );
  }

  if (sessionState === "error") {
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center gap-4 px-6">
        <p role="alert" className="text-sm font-medium text-red-700">
          No se pudo cargar la sesión: {errorMessage}
        </p>
        <button
          type="button"
          onClick={() => {
            setErrorMessage("");
            setSessionState("checking");
            setRetryCount((count) => count + 1);
          }}
          className="rounded-full bg-[var(--secondary-purple)] px-5 py-3 text-sm font-semibold text-white"
        >
          Reintentar
        </button>
      </main>
    );
  }

  if (sessionState === "signed-out" || !board) {
    return <DemoLogin onLogin={handleLogin} notice={authNotice} />;
  }

  return (
    <main className="flex min-h-dvh flex-col gap-3 p-3 lg:px-4">
      <header className="flex min-h-14 flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-[var(--stroke)] bg-white px-4 py-2">
        <h1 className="font-display text-xl font-semibold text-[var(--navy-dark)]">
          Tablero Kanban
        </h1>
        {/* En la cabecera, el aviso no desplaza el tablero al aparecer. */}
        <div className="order-last w-full text-xs text-[var(--gray-text)] empty:hidden md:order-none md:w-auto md:flex-1">
          {pendingMutations > 0 && (
            <p role="status">
              {isChatPending
                ? "Esperando la respuesta del asistente; podrás mover tarjetas cuando termine."
                : isLoggingOut
                  ? "Guardando cambios antes de cerrar la sesión..."
                  : "Guardando cambios..."}
            </p>
          )}
        </div>
        <p className="ml-auto text-sm text-[var(--gray-text)]">
          <span className="sr-only">Sesión iniciada como </span>
          <span className="font-semibold text-[var(--navy-dark)]">
            {username}
          </span>
        </p>
        <button
          type="button"
          onClick={() => void handleLogout()}
          disabled={isLoggingOut}
          title="Cerrar sesión"
          className="relative flex items-center gap-2 rounded-full border border-[var(--stroke)] px-3 py-1.5 text-sm font-semibold text-[var(--gray-text)] transition hover:border-[var(--primary-blue)] hover:text-[var(--navy-dark)] disabled:cursor-wait disabled:opacity-60"
        >
          <LogoutIcon />
          <span className="max-sm:sr-only">
            {isLoggingOut ? "Cerrando sesión..." : "Cerrar sesión"}
          </span>
        </button>
      </header>

      {errorMessage && (
        <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">
          No se pudo guardar el cambio: {errorMessage}
        </p>
      )}

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-3 xl:grid-cols-[minmax(0,1fr)_280px] 2xl:grid-cols-[minmax(0,1fr)_340px]">
        <DndContext
          sensors={sensors}
          collisionDetection={collisionDetection}
          accessibility={{ announcements, screenReaderInstructions }}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
          onDragCancel={() => setActiveCardId(null)}
        >
          <section className="relative grid gap-3 sm:grid-cols-[repeat(5,minmax(220px,1fr))] sm:overflow-x-auto sm:p-0.5 lg:grid-cols-5 lg:overflow-visible lg:p-0">
            {board.columns.map((column) => (
              <KanbanColumn
                key={column.id}
                column={column}
                cards={column.cardIds.map((cardId) => board.cards[cardId])}
                dragDisabled={pendingMutations > 0}
                onRename={handleRenameColumn}
                onAddCard={handleAddCard}
                onDeleteCard={setCardIdToDelete}
                onUpdateCard={handleUpdateCard}
              />
            ))}
          </section>
          <DragOverlay>
            {activeCard ? <KanbanCardPreview card={activeCard} /> : null}
          </DragOverlay>
        </DndContext>
        <div className="xl:sticky xl:top-3">
          <ChatPanel onSend={handleChat} />
        </div>
      </div>

      {cardToDelete && (
        <DeleteCardDialog
          cardTitle={cardToDelete.title}
          onConfirm={() =>
            void runMutation(() => api.deleteCard(cardToDelete.id))
          }
          onClose={() => setCardIdToDelete(null)}
        />
      )}
    </main>
  );
};
