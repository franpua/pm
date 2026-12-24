"""Trabajo pendiente de una persona en todos sus tableros."""

import sqlite3
from typing import TypedDict


class TaskData(TypedDict):
    id: str
    title: str
    priority: str
    due_date: str | None
    board_id: str
    board_name: str
    column_title: str


def list_tasks(connection: sqlite3.Connection, user_id: str) -> list[TaskData]:
    """Tarjetas sin terminar que lleva el usuario, primero las que antes vencen.

    Son las que tiene asignadas y todas las de los tableros que no comparte, donde
    no se eligen responsables.
    """
    rows = connection.execute(
        """
        SELECT cards.id, cards.title, cards.priority, cards.due_date,
            boards.id AS board_id, boards.name AS board_name,
            columns.title AS column_title
        FROM cards
        JOIN columns ON columns.id = cards.column_id
        JOIN boards ON boards.id = columns.board_id
        WHERE columns.position < (
                SELECT MAX(position) FROM columns AS last
                WHERE last.board_id = boards.id
            )
            AND (
                cards.assignee_id = :user_id
                OR (
                    boards.user_id = :user_id
                    AND boards.id NOT IN (SELECT board_id FROM board_members)
                )
            )
        ORDER BY cards.due_date IS NULL, cards.due_date,
            CASE cards.priority WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END,
            boards.name COLLATE NOCASE, boards.id, columns.position, cards.position
        """,
        {"user_id": user_id},
    ).fetchall()
    return [TaskData(**row) for row in rows]
