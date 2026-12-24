"""Operaciones sobre columnas; como en ``cards``, quien llama abre la transacción."""

import sqlite3
import uuid


class ColumnNotRemovableError(Exception):
    pass


def _board_column_ids(connection: sqlite3.Connection, board_id: str) -> list[str]:
    rows = connection.execute(
        "SELECT id FROM columns WHERE board_id = ? ORDER BY position", (board_id,)
    ).fetchall()
    return [row["id"] for row in rows]


def column_title(
    connection: sqlite3.Connection, board_id: str, column_id: str
) -> str | None:
    column = connection.execute(
        "SELECT title FROM columns WHERE id = ? AND board_id = ?",
        (column_id, board_id),
    ).fetchone()
    return None if column is None else column["title"]


def _set_column_order(
    connection: sqlite3.Connection, board_id: str, column_ids: list[str]
) -> None:
    # Primero se desplazan todas para no chocar con UNIQUE(board_id, position).
    connection.execute(
        "UPDATE columns SET position = position + ? WHERE board_id = ?",
        (len(column_ids) + 1, board_id),
    )
    connection.executemany(
        "UPDATE columns SET position = ? WHERE id = ?",
        [(position, column_id) for position, column_id in enumerate(column_ids)],
    )


def create_column(connection: sqlite3.Connection, board_id: str, title: str) -> str:
    column_id = f"col-{uuid.uuid4().hex}"
    connection.execute(
        "INSERT INTO columns (id, board_id, title, position) VALUES (?, ?, ?, ?)",
        (column_id, board_id, title, len(_board_column_ids(connection, board_id))),
    )
    return column_id


def rename_column(
    connection: sqlite3.Connection, board_id: str, column_id: str, title: str
) -> None:
    connection.execute(
        "UPDATE columns SET title = ? WHERE id = ? AND board_id = ?",
        (title, column_id, board_id),
    )


def reorder_column(
    connection: sqlite3.Connection, board_id: str, column_id: str, position: int
) -> None:
    column_ids = _board_column_ids(connection, board_id)
    if column_id not in column_ids:
        raise LookupError("No existe la columna.")
    column_ids.remove(column_id)
    if position > len(column_ids):
        raise ValueError("La posición está fuera del rango del tablero.")
    column_ids.insert(position, column_id)
    _set_column_order(connection, board_id, column_ids)


def delete_column(
    connection: sqlite3.Connection, board_id: str, column_id: str
) -> None:
    """Elimina una columna vacía; el tablero conserva siempre al menos una."""
    column_ids = _board_column_ids(connection, board_id)
    if column_id not in column_ids:
        raise LookupError("No existe la columna.")
    if len(column_ids) == 1:
        raise ColumnNotRemovableError("El tablero debe conservar al menos una columna.")
    if connection.execute(
        "SELECT 1 FROM cards WHERE column_id = ?", (column_id,)
    ).fetchone():
        raise ColumnNotRemovableError(
            "Mueve o elimina las tarjetas de la columna antes de eliminarla."
        )
    connection.execute("DELETE FROM columns WHERE id = ?", (column_id,))
    column_ids.remove(column_id)
    _set_column_order(connection, board_id, column_ids)
