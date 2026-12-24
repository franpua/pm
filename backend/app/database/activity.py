"""Historial de cambios de un tablero.

Cada entrada guarda la frase ya redactada, sin el nombre de quien hizo el cambio:
así sigue siendo legible cuando se renombra o elimina aquello a lo que se refiere.
Se registra en la misma transacción que el cambio.
"""

import sqlite3
from collections.abc import Collection
from typing import TypedDict

ACTIVITY_LIMIT = 100

CARD_FIELD_NAMES = {
    "title": "el título",
    "details": "los detalles",
    "priority": "la prioridad",
    "due_date": "la fecha límite",
    "assignee_id": "el responsable",
    "labels": "las etiquetas",
}


class ActivityData(TypedDict):
    id: int
    # null si se eliminó la cuenta.
    author: str | None
    description: str
    created_at: str


def list_activity(connection: sqlite3.Connection, board_id: str) -> list[ActivityData]:
    """Los últimos cambios, el más reciente primero."""
    rows = connection.execute(
        """
        SELECT activity.id, users.username AS author, activity.description,
            activity.created_at
        FROM activity
        LEFT JOIN users ON users.id = activity.user_id
        WHERE activity.board_id = ?
        ORDER BY activity.id DESC
        LIMIT ?
        """,
        (board_id, ACTIVITY_LIMIT),
    ).fetchall()
    return [ActivityData(**row) for row in rows]


def record_activity(
    connection: sqlite3.Connection, board_id: str, user_id: str, description: str
) -> None:
    connection.execute(
        "INSERT INTO activity (board_id, user_id, description) VALUES (?, ?, ?)",
        (board_id, user_id, description),
    )


def _card_names(connection: sqlite3.Connection, card_id: str) -> tuple[str, str]:
    """Título de la tarjeta y nombre de su columna."""
    row = connection.execute(
        """
        SELECT cards.title, columns.title FROM cards
        JOIN columns ON columns.id = cards.column_id
        WHERE cards.id = ?
        """,
        (card_id,),
    ).fetchone()
    return row[0], row[1]


def describe_created_card(connection: sqlite3.Connection, card_id: str) -> str:
    title, column = _card_names(connection, card_id)
    return f"creó la tarjeta «{title}» en «{column}»"


def describe_edited_card(
    connection: sqlite3.Connection, card_id: str, fields: Collection[str]
) -> str:
    title, _ = _card_names(connection, card_id)
    names = [name for field, name in CARD_FIELD_NAMES.items() if field in fields]
    changed = " y ".join(filter(None, [", ".join(names[:-1]), names[-1]]))
    return f"cambió {changed} de «{title}»"


def describe_moved_card(connection: sqlite3.Connection, card_id: str) -> str:
    title, column = _card_names(connection, card_id)
    return f"movió «{title}» a «{column}»"


def describe_deleted_card(connection: sqlite3.Connection, card_id: str) -> str:
    """Debe llamarse antes de eliminarla."""
    title, _ = _card_names(connection, card_id)
    return f"eliminó la tarjeta «{title}»"


def describe_subtask(
    connection: sqlite3.Connection, card_id: str, action: str, title: str
) -> str:
    """``action`` es el verbo: añadió, completó, reabrió o eliminó."""
    card_title, _ = _card_names(connection, card_id)
    return f"{action} la subtarea «{title}» de «{card_title}»"


def describe_added_subtasks(
    connection: sqlite3.Connection, card_id: str, count: int
) -> str:
    title, _ = _card_names(connection, card_id)
    return f"añadió {count} {'subtarea' if count == 1 else 'subtareas'} a «{title}»"


def describe_comment(
    connection: sqlite3.Connection, card_id: str, *, deleted: bool = False
) -> str:
    title, _ = _card_names(connection, card_id)
    return f"{'eliminó un comentario' if deleted else 'comentó'} en «{title}»"
