"""Operaciones sobre tarjetas.

Ninguna abre transacción: quien llama las agrupa con ``write_transaction`` para
que varias operaciones (por ejemplo, las acciones del chat) sean atómicas.
"""

import sqlite3
import uuid
from collections.abc import Sequence

from app.database.boards import board_role
from app.database.columns import column_title

EDITABLE_CARD_FIELDS = frozenset(
    {"title", "details", "priority", "due_date", "assignee_id", "labels"}
)


def _card_column_id(
    connection: sqlite3.Connection, board_id: str, card_id: str
) -> str | None:
    card = connection.execute(
        """
        SELECT cards.column_id
        FROM cards
        JOIN columns ON columns.id = cards.column_id
        WHERE cards.id = ? AND columns.board_id = ?
        """,
        (card_id, board_id),
    ).fetchone()
    return None if card is None else card["column_id"]


def _column_card_ids(connection: sqlite3.Connection, column_id: str) -> list[str]:
    rows = connection.execute(
        "SELECT id FROM cards WHERE column_id = ? ORDER BY position",
        (column_id,),
    ).fetchall()
    return [row["id"] for row in rows]


def _require_member(
    connection: sqlite3.Connection, board_id: str, assignee_id: str | None
) -> None:
    if assignee_id and board_role(connection, board_id, assignee_id) is None:
        raise ValueError("El responsable debe tener acceso al tablero.")


def card_exists(connection: sqlite3.Connection, board_id: str, card_id: str) -> bool:
    return _card_column_id(connection, board_id, card_id) is not None


def _set_labels(
    connection: sqlite3.Connection, card_id: str, labels: Sequence[str]
) -> None:
    connection.execute("DELETE FROM card_labels WHERE card_id = ?", (card_id,))
    connection.executemany(
        "INSERT INTO card_labels (card_id, label) VALUES (?, ?)",
        [(card_id, label) for label in labels],
    )


def normalize_card_positions(
    connection: sqlite3.Connection, column_id: str, card_ids: list[str]
) -> None:
    """Asigna posiciones 0..n-1 a ``card_ids`` respetando UNIQUE(column_id, position)."""
    if not card_ids:
        return
    max_position = connection.execute(
        "SELECT MAX(position) FROM cards WHERE column_id = ?", (column_id,)
    ).fetchone()[0]
    # Primero se desplazan todas fuera del rango final para no chocar entre sí.
    offset = max_position + len(card_ids) + 1
    connection.execute(
        "UPDATE cards SET position = position + ? WHERE column_id = ?",
        (offset, column_id),
    )
    connection.executemany(
        "UPDATE cards SET position = ? WHERE id = ?",
        [(position, card_id) for position, card_id in enumerate(card_ids)],
    )


def create_card(
    connection: sqlite3.Connection,
    board_id: str,
    column_id: str,
    title: str,
    details: str,
    priority: str = "medium",
    due_date: str | None = None,
    assignee_id: str | None = None,
    labels: Sequence[str] = (),
) -> str:
    if column_title(connection, board_id, column_id) is None:
        raise LookupError("No existe la columna.")
    _require_member(connection, board_id, assignee_id)
    position = connection.execute(
        "SELECT COUNT(*) FROM cards WHERE column_id = ?", (column_id,)
    ).fetchone()[0]
    card_id = f"card-{uuid.uuid4().hex}"
    connection.execute(
        """
        INSERT INTO cards (id, column_id, title, details, priority, due_date,
            assignee_id, position)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (card_id, column_id, title, details, priority, due_date, assignee_id, position),
    )
    _set_labels(connection, card_id, labels)
    return card_id


def update_card(
    connection: sqlite3.Connection,
    board_id: str,
    card_id: str,
    changes: dict[str, str | list[str] | None],
) -> bool:
    # Los nombres de campo se interpolan en el SQL: solo se admiten los conocidos.
    if not changes:
        raise ValueError("Indica algún campo para editar.")
    unknown_fields = set(changes) - EDITABLE_CARD_FIELDS
    if unknown_fields:
        raise ValueError(f"Campos no editables: {', '.join(sorted(unknown_fields))}.")
    if not card_exists(connection, board_id, card_id):
        return False
    _require_member(connection, board_id, changes.get("assignee_id"))
    fields = {field: value for field, value in changes.items() if field != "labels"}
    if fields:
        assignments = ", ".join(f"{field} = ?" for field in fields)
        connection.execute(
            f"UPDATE cards SET {assignments} WHERE id = ?",  # noqa: S608 - campos validados arriba
            [*fields.values(), card_id],
        )
    if "labels" in changes:
        _set_labels(connection, card_id, changes["labels"])
    return True


def delete_card(connection: sqlite3.Connection, board_id: str, card_id: str) -> bool:
    column_id = _card_column_id(connection, board_id, card_id)
    if column_id is None:
        return False
    remaining_ids = [
        other_id
        for other_id in _column_card_ids(connection, column_id)
        if other_id != card_id
    ]
    connection.execute("DELETE FROM cards WHERE id = ?", (card_id,))
    normalize_card_positions(connection, column_id, remaining_ids)
    return True


def reorder_card(
    connection: sqlite3.Connection,
    board_id: str,
    card_id: str,
    target_column_id: str,
    target_position: int,
) -> bool:
    """Mueve la tarjeta; True si cambia de columna y no solo de posición."""
    source_column_id = _card_column_id(connection, board_id, card_id)
    if (
        source_column_id is None
        or column_title(connection, board_id, target_column_id) is None
    ):
        raise LookupError("No existe la tarjeta o la columna.")

    source_ids = _column_card_ids(connection, source_column_id)
    source_ids.remove(card_id)

    if source_column_id == target_column_id:
        if target_position > len(source_ids):
            raise ValueError("La posición está fuera del rango de la columna.")
        source_ids.insert(target_position, card_id)
        normalize_card_positions(connection, source_column_id, source_ids)
        return False

    target_ids = _column_card_ids(connection, target_column_id)
    if target_position > len(target_ids):
        raise ValueError("La posición está fuera del rango de la columna.")

    # Se coloca al final del destino (posición libre) y luego se normalizan ambas.
    connection.execute(
        "UPDATE cards SET column_id = ?, position = ? WHERE id = ?",
        (target_column_id, len(target_ids), card_id),
    )
    target_ids.insert(target_position, card_id)
    normalize_card_positions(connection, source_column_id, source_ids)
    normalize_card_positions(connection, target_column_id, target_ids)
    return True
