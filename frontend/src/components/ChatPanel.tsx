"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import type { ChatMessage } from "@/lib/api";

type ChatPanelProps = {
  onSend: (message: string, history: ChatMessage[]) => Promise<string>;
};

export const ChatPanel = ({ onSend }: ChatPanelProps) => {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [isSending, setIsSending] = useState(false);
  const logRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const log = logRef.current;
    if (log) {
      log.scrollTop = log.scrollHeight;
    }
  }, [messages, isSending]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const message = draft.trim();
    if (!message || isSending) {
      return;
    }

    setErrorMessage("");
    setIsSending(true);
    try {
      const reply = await onSend(message, messages);
      setMessages((current) => [
        ...current,
        { role: "user", content: message },
        { role: "assistant", content: reply },
      ]);
      setDraft("");
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "No se pudo enviar el mensaje. Inténtalo de nuevo."
      );
    } finally {
      setIsSending(false);
    }
  };

  return (
    <aside
      aria-label="Chat con IA"
      className="flex max-h-[calc(100vh-3rem)] min-h-[520px] flex-col overflow-hidden rounded-3xl border border-[var(--stroke)] bg-white shadow-[var(--shadow)]"
    >
      <header className="border-b border-[var(--stroke)] bg-white/90 p-5">
        <p className="text-xs font-semibold uppercase tracking-[0.25em] text-[var(--primary-blue)]">
          Asistente del proyecto
        </p>
        <h2 className="mt-2 font-display text-xl font-semibold text-[var(--navy-dark)]">
          Chat con IA
        </h2>
        <p className="mt-2 text-sm leading-5 text-[var(--gray-text)]">
          Pide información o solicita cambios en las tarjetas del tablero.
        </p>
      </header>

      <div
        ref={logRef}
        role="log"
        aria-label="Conversación con el asistente"
        aria-live="polite"
        aria-relevant="additions"
        className="flex flex-1 flex-col gap-3 overflow-y-auto p-4"
      >
        {messages.length === 0 ? (
          <p className="my-auto rounded-2xl bg-[var(--surface)] p-4 text-sm leading-6 text-[var(--gray-text)]">
            Tu conversación aparecerá aquí. El asistente solo modificará el
            tablero cuando la solicitud lo indique.
          </p>
        ) : (
          messages.map((message, index) => (
            <p
              key={`${index}-${message.role}`}
              className={
                message.role === "user"
                  ? "max-w-[90%] self-end rounded-2xl rounded-br-sm bg-[var(--secondary-purple)] px-4 py-3 text-sm leading-5 text-white"
                  : "max-w-[95%] self-start rounded-2xl rounded-bl-sm border border-[var(--stroke)] bg-[var(--surface)] px-4 py-3 text-sm leading-5 text-[var(--navy-dark)]"
              }
            >
              {message.content}
            </p>
          ))
        )}
        {isSending && (
          <p role="status" className="px-2 py-1 text-sm text-[var(--gray-text)]">
            El asistente está preparando una respuesta...
          </p>
        )}
      </div>

      <form
        onSubmit={handleSubmit}
        className="border-t border-[var(--stroke)] p-4"
      >
        {errorMessage && (
          <p role="alert" className="mb-3 text-sm leading-5 text-red-700">
            {errorMessage}
          </p>
        )}
        <label
          htmlFor="chat-message"
          className="mb-2 block text-sm font-semibold text-[var(--navy-dark)]"
        >
          Tu mensaje
        </label>
        <textarea
          id="chat-message"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            // Durante una composición IME, Enter confirma el texto, no envía.
            if (
              event.key === "Enter" &&
              !event.shiftKey &&
              !event.nativeEvent.isComposing
            ) {
              event.preventDefault();
              event.currentTarget.form?.requestSubmit();
            }
          }}
          placeholder="Escribe una solicitud..."
          rows={3}
          maxLength={2000}
          // readOnly en lugar de disabled: un campo deshabilitado pierde el foco.
          readOnly={isSending}
          aria-busy={isSending}
          className="w-full resize-y rounded-xl border border-[var(--stroke)] bg-white px-3 py-2 text-sm text-[var(--navy-dark)] outline-none transition placeholder:text-[var(--gray-text)] focus:border-[var(--primary-blue)] read-only:bg-[var(--surface)]"
        />
        <p className="mt-2 text-xs text-[var(--gray-text)]">
          Enter para enviar; Shift+Enter para una nueva línea.
        </p>
        <button
          type="submit"
          disabled={isSending || !draft.trim()}
          className="mt-3 w-full rounded-full bg-[var(--secondary-purple)] px-4 py-3 text-sm font-semibold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isSending ? "Enviando..." : "Enviar mensaje"}
        </button>
      </form>
    </aside>
  );
};
