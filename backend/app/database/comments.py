"""Comentarios de las tarjetas; quien llama abre la transacción."""

import sqlite3
import uuid
from typing import TypedDict


class CommentData(TypedDict):
    id: str
    # Ambos son null si se eliminó la cuenta de quien lo escribió.
    author_id: str | None
    author: str | None
    body: str
    created_at: str


def list_comments(connection: sqlite3.Connection, card_id: str) -> list[CommentData]:
    rows = connection.execute(
        """
        SELECT comments.id, comments.user_id AS author_id, users.username AS author,
            comments.body, comments.created_at
        FROM comments
        LEFT JOIN users ON users.id = comments.user_id
        WHERE comments.card_id = ?
        ORDER BY comments.created_at, comments.rowid
        """,
        (card_id,),
    ).fetchall()
    return [CommentData(**row) for row in rows]


def create_comment(
    connection: sqlite3.Connection, card_id: str, user_id: str, body: str
) -> str:
    comment_id = f"comment-{uuid.uuid4().hex}"
    connection.execute(
        "INSERT INTO comments (id, card_id, user_id, body) VALUES (?, ?, ?, ?)",
        (comment_id, card_id, user_id, body),
    )
    return comment_id


def delete_comment(connection: sqlite3.Connection, comment_id: str) -> None:
    connection.execute("DELETE FROM comments WHERE id = ?", (comment_id,))
