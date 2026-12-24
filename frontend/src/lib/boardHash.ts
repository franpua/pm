// El tablero abierto va en la URL (#id) para conservarlo al recargar.
export const readBoardHash = () =>
  decodeURIComponent(window.location.hash.slice(1));

export const writeBoardHash = (boardId: string | null) =>
  window.history.replaceState(
    null,
    "",
    boardId ? `#${encodeURIComponent(boardId)}` : window.location.pathname
  );
