import { useEffect, useState } from "react";
import { getErrorMessage } from "@/lib/errors";
import type { BoardData } from "@/lib/kanban";

// Datos de un diálogo que dependen del tablero: se vuelven a pedir cada vez que
// este cambia, por una acción propia o al recibir las de otras personas.
// `load` debe ser estable (useCallback).
export const useBoardQuery = <T>(load: () => Promise<T>, board: BoardData) => {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    load().then(
      (loaded) => {
        if (!cancelled) {
          setData(loaded);
          setError("");
        }
      },
      (loadError: unknown) => {
        if (!cancelled) {
          setError(getErrorMessage(loadError));
        }
      }
    );
    return () => {
      cancelled = true;
    };
  }, [load, board]);

  // Un fallo al actualizar no oculta lo que ya se había cargado.
  return { data, error: data === null ? error : "" };
};
