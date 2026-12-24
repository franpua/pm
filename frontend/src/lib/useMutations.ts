import { useCallback, useRef, useState } from "react";
import { ApiError } from "@/lib/api";
import { getErrorMessage } from "@/lib/errors";

export const SESSION_EXPIRED = "La sesión ha expirado. Inicia sesión de nuevo.";

// Ejecuta la operación y entrega su resultado; false si falla (el error se muestra aparte).
export type Save = <T>(
  operation: () => Promise<T>,
  onSuccess?: (result: T) => void
) => Promise<boolean>;

// Cola única de cambios: se envían al servidor de uno en uno y en orden, aunque
// se cambie de vista mientras se guardan.
export const useMutations = (onSessionExpired: () => void) => {
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const [pending, setPending] = useState(0);
  const [errorMessage, setErrorMessage] = useState("");

  const enqueue = async <T>(operation: () => Promise<T>): Promise<T> => {
    setErrorMessage("");
    setPending((count) => count + 1);
    const result = queue.current.then(operation);
    queue.current = result.catch(() => undefined);
    try {
      return await result;
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        onSessionExpired();
        throw new ApiError(SESSION_EXPIRED, 401);
      }
      throw error;
    } finally {
      setPending((count) => count - 1);
    }
  };

  const save: Save = async (operation, onSuccess) => {
    try {
      const result = await enqueue(operation);
      onSuccess?.(result);
      return true;
    } catch (error) {
      if (!(error instanceof ApiError && error.status === 401)) {
        setErrorMessage(getErrorMessage(error));
      }
      return false;
    }
  };

  // Lectura en orden con los cambios: nunca devuelve un estado anterior a uno ya
  // enviado. No cuenta como cambio pendiente ni muestra errores.
  const queueRead = useCallback(<T>(operation: () => Promise<T>): Promise<T> => {
    const result = queue.current.then(operation);
    queue.current = result.catch(() => undefined);
    return result;
  }, []);

  // Termina cuando se han guardado los cambios pendientes.
  const whenIdle = useCallback(() => queue.current, []);

  return {
    enqueue,
    save,
    queueRead,
    whenIdle,
    isPending: pending > 0,
    errorMessage,
    setErrorMessage,
  };
};
