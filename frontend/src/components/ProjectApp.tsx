"use client";

import { useEffect, useState } from "react";
import { AccountView } from "@/components/AccountView";
import { AppHeader, type View } from "@/components/AppHeader";
import { AuthScreen } from "@/components/AuthScreen";
import { BoardsView } from "@/components/BoardsView";
import { KanbanBoard } from "@/components/KanbanBoard";
import { TasksView } from "@/components/TasksView";
import { UsersView } from "@/components/UsersView";
import { ApiError, api, type ChatMessage } from "@/lib/api";
import { readBoardHash, writeBoardHash } from "@/lib/boardHash";
import { getErrorMessage } from "@/lib/errors";
import type { BoardSummary } from "@/lib/kanban";
import { SESSION_EXPIRED, useMutations } from "@/lib/useMutations";
import type { User } from "@/lib/users";

type SessionState = "checking" | "signed-out" | "signed-in" | "error";

const viewTitles = {
  tasks: "Mis tareas",
  boards: "Mis tableros",
  users: "Usuarios",
  account: "Mi cuenta",
};

// Coordina la sesión, la vista activa y la cola de cambios.
export const ProjectApp = () => {
  const [sessionState, setSessionState] = useState<SessionState>("checking");
  const [user, setUser] = useState<User | null>(null);
  const [boards, setBoards] = useState<BoardSummary[]>([]);
  const [boardId, setBoardId] = useState<string | null>(null);
  const [cardIdToOpen, setCardIdToOpen] = useState<string | null>(null);
  const [view, setView] = useState<View>("board");
  // Las conversaciones se conservan al cambiar de tablero, hasta cerrar sesión.
  const [chats, setChats] = useState<Record<string, ChatMessage[]>>({});
  const [isChatPending, setIsChatPending] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [authNotice, setAuthNotice] = useState("");
  const [loadError, setLoadError] = useState("");
  const [retryCount, setRetryCount] = useState(0);

  const endSession = (notice: string) => {
    setUser(null);
    setBoards([]);
    setBoardId(null);
    setCardIdToOpen(null);
    setChats({});
    setAuthNotice(notice);
    setSessionState("signed-out");
  };
  const mutations = useMutations(() => endSession(SESSION_EXPIRED));
  const { whenIdle, errorMessage, setErrorMessage } = mutations;

  const startSession = (signedIn: User, userBoards: BoardSummary[]) => {
    const linked = userBoards.find(({ id }) => id === readBoardHash());
    const initial = linked ?? userBoards[0];
    setUser(signedIn);
    setBoards(userBoards);
    setBoardId(initial?.id ?? null);
    setView(initial ? "board" : "boards");
    setAuthNotice("");
    setErrorMessage("");
    setSessionState("signed-in");
  };

  useEffect(() => {
    let cancelled = false;

    const loadSession = async () => {
      try {
        const signedIn = await api.currentUser();
        const userBoards = await api.listBoards();
        if (!cancelled) {
          startSession(signedIn, userBoards);
        }
      } catch (error) {
        if (cancelled) {
          return;
        }
        if (error instanceof ApiError && error.status === 401) {
          setSessionState("signed-out");
          return;
        }
        setLoadError(getErrorMessage(error));
        setSessionState("error");
      }
    };

    void loadSession();
    return () => {
      cancelled = true;
    };
    // Solo al montar y al reintentar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [retryCount]);

  const authenticate =
    (action: typeof api.login) => async (username: string, password: string) => {
      const signedIn = await action(username, password);
      startSession(signedIn, await api.listBoards());
      // En pantallas bajas el formulario se desplaza; el tablero empieza arriba.
      document.documentElement.scrollTop = 0;
    };

  const handleLogout = async () => {
    setErrorMessage("");
    setIsLoggingOut(true);
    try {
      // Los cambios en cola se guardan antes de cerrar la sesión; si no, se
      // ejecutarían sin sesión y mostrarían un falso aviso de caducidad.
      await whenIdle();
      await api.logout();
      writeBoardHash(null);
      endSession("");
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
    } finally {
      setIsLoggingOut(false);
    }
  };

  const openBoard = (id: string, cardId: string | null = null) => {
    setCardIdToOpen(cardId);
    setBoardId(id);
    writeBoardHash(id);
    setView("board");
  };

  const handleBoardsChange = (updated: BoardSummary[]) => {
    setBoards(updated);
    if (!updated.some(({ id }) => id === boardId)) {
      setBoardId(updated[0]?.id ?? null);
      writeBoardHash(null);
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
          No se pudo cargar la sesión: {loadError}
        </p>
        <button
          type="button"
          onClick={() => {
            setSessionState("checking");
            setRetryCount((count) => count + 1);
          }}
          className="button-primary"
        >
          Reintentar
        </button>
      </main>
    );
  }

  if (sessionState === "signed-out" || !user) {
    return (
      <AuthScreen
        onLogin={authenticate(api.login)}
        onRegister={authenticate(api.register)}
        notice={authNotice}
      />
    );
  }

  const activeBoard = boards.find(({ id }) => id === boardId);
  const status = !mutations.isPending
    ? ""
    : isChatPending
      ? "Esperando la respuesta del asistente; podrás mover tarjetas cuando termine."
      : isLoggingOut
        ? "Guardando cambios antes de cerrar la sesión..."
        : "Guardando cambios...";

  const sendChat = async (id: string, message: string) => {
    setIsChatPending(true);
    try {
      const response = await mutations.enqueue(() =>
        api.chat(id, message, chats[id] ?? [])
      );
      setChats((current) => ({
        ...current,
        [id]: [
          ...(current[id] ?? []),
          { role: "user", content: message },
          { role: "assistant", content: response.reply },
        ],
      }));
      return response.board;
    } finally {
      setIsChatPending(false);
    }
  };

  return (
    <main className="flex min-h-dvh flex-col gap-3 p-3 lg:px-4">
      <AppHeader
        title={view === "board" ? (activeBoard?.name ?? "") : viewTitles[view]}
        user={user}
        view={view}
        hasBoard={activeBoard !== undefined}
        status={status}
        isLoggingOut={isLoggingOut}
        onNavigate={(next) => {
          setErrorMessage("");
          setCardIdToOpen(null);
          setView(next);
        }}
        onLogout={() => void handleLogout()}
      />

      {errorMessage && (
        <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">
          No se pudo completar la operación: {errorMessage}
        </p>
      )}

      {view === "board" && activeBoard && (
        <KanbanBoard
          key={activeBoard.id}
          boardId={activeBoard.id}
          initialCardId={cardIdToOpen}
          messages={chats[activeBoard.id] ?? []}
          isPending={mutations.isPending}
          errorMessage={errorMessage}
          save={mutations.save}
          currentUserId={user.id}
          queueRead={mutations.queueRead}
          onChat={(message) => sendChat(activeBoard.id, message)}
          onSessionExpired={() => endSession(SESSION_EXPIRED)}
        />
      )}
      {view === "tasks" && (
        <TasksView
          save={mutations.save}
          onOpen={openBoard}
          onBoardsChange={handleBoardsChange}
        />
      )}
      {view === "boards" && (
        <BoardsView
          boards={boards}
          currentUserId={user.id}
          save={mutations.save}
          onOpen={openBoard}
          onChange={handleBoardsChange}
        />
      )}
      {view === "users" && (
        <UsersView currentUserId={user.id} save={mutations.save} />
      )}
      {view === "account" && <AccountView user={user} save={mutations.save} />}
    </main>
  );
};
