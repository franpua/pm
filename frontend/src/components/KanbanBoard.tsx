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
import { DemoLogin } from "@/components/DemoLogin";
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

  const handleDeleteCard = (cardId: string) => {
    return runMutation(() => api.deleteCard(cardId));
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
      <main className="flex min-h-screen items-center justify-center px-6">
        <p role="status" className="text-sm font-medium text-[var(--gray-text)]">
          Comprobando la sesión...
        </p>
      </main>
    );
  }

  if (sessionState === "error") {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-4 px-6">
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
    <div className="relative overflow-hidden">
      <div className="pointer-events-none absolute left-0 top-0 h-[420px] w-[420px] -translate-x-1/3 -translate-y-1/3 rounded-full bg-[radial-gradient(circle,_rgba(32,157,215,0.25)_0%,_rgba(32,157,215,0.05)_55%,_transparent_70%)]" />
      <div className="pointer-events-none absolute bottom-0 right-0 h-[520px] w-[520px] translate-x-1/4 translate-y-1/4 rounded-full bg-[radial-gradient(circle,_rgba(117,57,145,0.18)_0%,_rgba(117,57,145,0.05)_55%,_transparent_75%)]" />

      <main className="relative mx-auto flex min-h-screen max-w-[1500px] flex-col gap-10 px-6 pb-16 pt-12">
        <header className="flex flex-col gap-6 rounded-[32px] border border-[var(--stroke)] bg-white/80 p-8 shadow-[var(--shadow)] backdrop-blur">
          <div className="flex flex-wrap items-start justify-between gap-6">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.35em] text-[var(--gray-text)]">
                Tablero de proyecto
              </p>
              <h1 className="mt-3 font-display text-4xl font-semibold text-[var(--navy-dark)]">
                Tablero Kanban
              </h1>
              <p className="mt-3 max-w-xl text-sm leading-6 text-[var(--gray-text)]">
                Organiza el trabajo: cambia el nombre de las columnas, mueve
                tarjetas entre etapas y añade notas cuando lo necesites.
              </p>
            </div>
            <div className="rounded-2xl border border-[var(--stroke)] bg-[var(--surface)] px-5 py-4">
              <p className="text-xs font-semibold uppercase tracking-[0.25em] text-[var(--gray-text)]">
                Enfoque
              </p>
              <p className="mt-2 text-lg font-semibold text-[var(--primary-blue)]">
                Un tablero. Cinco columnas. Todo bajo control.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-[var(--gray-text)]">
              Sesión iniciada como{" "}
              <span className="font-semibold text-[var(--navy-dark)]">
                {username}
              </span>
            </p>
            <button
              type="button"
              onClick={() => void handleLogout()}
              disabled={isLoggingOut}
              className="rounded-full border border-[var(--stroke)] px-4 py-2 text-sm font-semibold text-[var(--gray-text)] transition hover:border-[var(--primary-blue)] hover:text-[var(--navy-dark)] disabled:cursor-wait disabled:opacity-60"
            >
              {isLoggingOut ? "Cerrando sesión..." : "Cerrar sesión"}
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            {board.columns.map((column) => (
              <div
                key={column.id}
                className="flex items-center gap-2 rounded-full border border-[var(--stroke)] px-4 py-2 text-xs font-semibold uppercase tracking-[0.2em] text-[var(--navy-dark)]"
              >
                <span className="h-2 w-2 rounded-full bg-[var(--accent-yellow)]" />
                {column.title}
              </div>
            ))}
          </div>
        </header>

        {errorMessage && (
          <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">
            No se pudo guardar el cambio: {errorMessage}
          </p>
        )}
        {pendingMutations > 0 && (
          <p role="status" className="text-sm text-[var(--gray-text)]">
            {isChatPending
              ? "Esperando la respuesta del asistente; podrás mover tarjetas cuando termine."
              : isLoggingOut
                ? "Guardando cambios antes de cerrar la sesión..."
                : "Guardando cambios..."}
          </p>
        )}

        <div className="grid items-start gap-6 2xl:grid-cols-[minmax(0,1fr)_340px]">
          <DndContext
            sensors={sensors}
            collisionDetection={collisionDetection}
            accessibility={{ announcements, screenReaderInstructions }}
            onDragStart={handleDragStart}
            onDragEnd={handleDragEnd}
            onDragCancel={() => setActiveCardId(null)}
          >
            <section className="grid gap-6 lg:grid-cols-5">
              {board.columns.map((column) => (
                <KanbanColumn
                  key={column.id}
                  column={column}
                  cards={column.cardIds.map((cardId) => board.cards[cardId])}
                  dragDisabled={pendingMutations > 0}
                  onRename={handleRenameColumn}
                  onAddCard={handleAddCard}
                  onDeleteCard={handleDeleteCard}
                  onUpdateCard={handleUpdateCard}
                />
              ))}
            </section>
            <DragOverlay>
              {activeCard ? (
                <div className="w-[260px]">
                  <KanbanCardPreview card={activeCard} />
                </div>
              ) : null}
            </DragOverlay>
          </DndContext>
          <div className="2xl:sticky 2xl:top-6">
            <ChatPanel onSend={handleChat} />
          </div>
        </div>
      </main>
    </div>
  );
};
