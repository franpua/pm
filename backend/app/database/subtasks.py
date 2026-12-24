"""Subtareas de las tarjetas; quien llama abre la transacción."""

import sqlite3
import uuid
from typing import TypedDict

MAX_SUBTASKS = 50


class SubtaskLimitError(Exception):
    pass


class SubtaskData(TypedDict):
    id: str
    title: str
    done: bool


def board_subtasks(
    connection: sqlite3.Connection, board_id: str
) -> dict[str, list[SubtaskData]]:
    """Subtareas del tablero por tarjeta, en orden de creación."""
    rows = connection.execute(
        """
        SELECT subtasks.card_id, subtasks.id, subtasks.title, subtasks.done
        FROM subtasks
        JOIN cards ON cards.id = subtasks.card_id
        JOIN columns ON columns.id = cards.column_id
        WHERE columns.board_id = ?
        ORDER BY subtasks.rowid
        """,
        (board_id,),
    ).fetchall()
    subtasks: dict[str, list[SubtaskData]] = {}
    for row in rows:
        subtasks.setdefault(row["card_id"], []).append(
            {"id": row["id"], "title": row["title"], "done": bool(row["done"])}
        )
    return subtasks


def subtask_title(
    connection: sqlite3.Connection, card_id: str, subtask_id: str
) -> str | None:
    row = connection.execute(
        "SELECT title FROM subtasks WHERE id = ? AND card_id = ?",
        (subtask_id, card_id),
    ).fetchone()
    return None if row is None else row["title"]


def create_subtask(connection: sqlite3.Connection, card_id: str, title: str) -> str:
    count = connection.execute(
        "SELECT COUNT(*) FROM subtasks WHERE card_id = ?", (card_id,)
    ).fetchone()[0]
    if count >= MAX_SUBTASKS:
        raise SubtaskLimitError(
            f"Una tarjeta admite como máximo {MAX_SUBTASKS} subtareas."
        )
    subtask_id = f"subtask-{uuid.uuid4().hex}"
    connection.execute(
        "INSERT INTO subtasks (id, card_id, title) VALUES (?, ?, ?)",
        (subtask_id, card_id, title),
    )
    return subtask_id


def set_subtask_done(
    connection: sqlite3.Connection, subtask_id: str, done: bool
) -> None:
    connection.execute("UPDATE subtasks SET done = ? WHERE id = ?", (done, subtask_id))


def delete_subtask(connection: sqlite3.Connection, subtask_id: str) -> None:
    connection.execute("DELETE FROM subtasks WHERE id = ?", (subtask_id,))
