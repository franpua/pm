import sqlite3
import uuid
from typing import Literal, TypedDict

from app.database.seed import INITIAL_COLUMNS
from app.database.subtasks import SubtaskData, board_subtasks


class CardData(TypedDict):
    id: str
    title: str
    details: str
    priority: str
    due_date: str | None
    assignee_id: str | None
    labels: list[str]
    comment_count: int
    subtasks: list[SubtaskData]


class ColumnData(TypedDict):
    id: str
    title: str
    cardIds: list[str]


class MemberData(TypedDict):
    id: str
    username: str


class BoardData(TypedDict):
    """Formato del tablero que consume el frontend."""

    id: str
    name: str
    owner_id: str
    # El propietario va primero.
    members: list[MemberData]
    columns: list[ColumnData]
    cards: dict[str, CardData]


class BoardSummary(TypedDict):
    id: str
    name: str
    card_count: int
    done_count: int
    owner: str
    is_owner: bool


def board_role(
    connection: sqlite3.Connection, board_id: str, user_id: str
) -> Literal["owner", "member"] | None:
    """Acceso del usuario al tablero; None si no existe o no se comparte con él."""
    board = connection.execute(
        """
        SELECT boards.user_id FROM boards
        LEFT JOIN board_members AS members
            ON members.board_id = boards.id AND members.user_id = :user_id
        WHERE boards.id = :board_id
            AND (boards.user_id = :user_id OR members.user_id IS NOT NULL)
        """,
        {"board_id": board_id, "user_id": user_id},
    ).fetchone()
    if board is None:
        return None
    return "owner" if board["user_id"] == user_id else "member"


def list_boards(connection: sqlite3.Connection, user_id: str) -> list[BoardSummary]:
    """Tableros propios y compartidos; la última columna cuenta como trabajo terminado."""
    rows = connection.execute(
        """
        SELECT boards.id, boards.name, boards.user_id, owners.username AS owner,
            COUNT(cards.id) AS card_count,
            COUNT(cards.id) FILTER (
                WHERE columns.position = (
                    SELECT MAX(position) FROM columns AS last
                    WHERE last.board_id = boards.id
                )
            ) AS done_count
        FROM boards
        JOIN users AS owners ON owners.id = boards.user_id
        LEFT JOIN columns ON columns.board_id = boards.id
        LEFT JOIN cards ON cards.column_id = columns.id
        WHERE boards.user_id = :user_id OR boards.id IN (
            SELECT board_id FROM board_members WHERE user_id = :user_id
        )
        GROUP BY boards.id
        ORDER BY boards.name COLLATE NOCASE, boards.id
        """,
        {"user_id": user_id},
    ).fetchall()
    return [
        {
            "id": row["id"],
            "name": row["name"],
            "card_count": row["card_count"],
            "done_count": row["done_count"],
            "owner": row["owner"],
            "is_owner": row["user_id"] == user_id,
        }
        for row in rows
    ]


def create_board(connection: sqlite3.Connection, user_id: str, name: str) -> str:
    """Crea un tablero sin tarjetas con las columnas iniciales."""
    board_id = f"board-{uuid.uuid4().hex}"
    connection.execute(
        "INSERT INTO boards (id, user_id, name) VALUES (?, ?, ?)",
        (board_id, user_id, name),
    )
    connection.executemany(
        "INSERT INTO columns (id, board_id, title, position) VALUES (?, ?, ?, ?)",
        [
            (f"col-{uuid.uuid4().hex}", board_id, title, position)
            for position, (_, title) in enumerate(INITIAL_COLUMNS)
        ],
    )
    return board_id


def rename_board(connection: sqlite3.Connection, board_id: str, name: str) -> None:
    connection.execute("UPDATE boards SET name = ? WHERE id = ?", (name, board_id))


def delete_board(connection: sqlite3.Connection, board_id: str) -> None:
    connection.execute("DELETE FROM boards WHERE id = ?", (board_id,))


def read_board(connection: sqlite3.Connection, board_id: str) -> BoardData:
    board = connection.execute(
        "SELECT id, name, user_id FROM boards WHERE id = ?", (board_id,)
    ).fetchone()
    if board is None:
        raise LookupError("No existe el tablero.")
    members = connection.execute(
        """
        SELECT id, username FROM users
        WHERE id = :owner_id OR id IN (
            SELECT user_id FROM board_members WHERE board_id = :board_id
        )
        ORDER BY id != :owner_id, username
        """,
        {"owner_id": board["user_id"], "board_id": board_id},
    ).fetchall()
    columns = connection.execute(
        "SELECT id, title FROM columns WHERE board_id = ? ORDER BY position",
        (board_id,),
    ).fetchall()
    cards = connection.execute(
        """
        SELECT cards.id, cards.title, cards.details, cards.priority, cards.due_date,
            cards.assignee_id, cards.column_id,
            (SELECT COUNT(*) FROM comments WHERE card_id = cards.id) AS comment_count
        FROM cards
        JOIN columns ON columns.id = cards.column_id
        WHERE columns.board_id = ?
        ORDER BY columns.position, cards.position
        """,
        (board_id,),
    ).fetchall()
    labels = connection.execute(
        """
        SELECT card_labels.card_id, card_labels.label
        FROM card_labels
        JOIN cards ON cards.id = card_labels.card_id
        JOIN columns ON columns.id = cards.column_id
        WHERE columns.board_id = ?
        ORDER BY card_labels.label
        """,
        (board_id,),
    ).fetchall()
    subtasks = board_subtasks(connection, board_id)
    card_ids_by_column: dict[str, list[str]] = {column["id"]: [] for column in columns}
    card_data: dict[str, CardData] = {}
    for card in cards:
        card_ids_by_column[card["column_id"]].append(card["id"])
        card_data[card["id"]] = {
            "id": card["id"],
            "title": card["title"],
            "details": card["details"],
            "priority": card["priority"],
            "due_date": card["due_date"],
            "assignee_id": card["assignee_id"],
            "labels": [],
            "comment_count": card["comment_count"],
            "subtasks": subtasks.get(card["id"], []),
        }
    for label in labels:
        card_data[label["card_id"]]["labels"].append(label["label"])

    return {
        "id": board["id"],
        "name": board["name"],
        "owner_id": board["user_id"],
        "members": [
            {"id": member["id"], "username": member["username"]} for member in members
        ],
        "columns": [
            {
                "id": column["id"],
                "title": column["title"],
                "cardIds": card_ids_by_column[column["id"]],
            }
            for column in columns
        ],
        "cards": card_data,
    }


def add_member(connection: sqlite3.Connection, board_id: str, user_id: str) -> bool:
    """Comparte el tablero; False si el usuario ya tenía acceso."""
    if board_role(connection, board_id, user_id) is not None:
        return False
    connection.execute(
        "INSERT INTO board_members (board_id, user_id) VALUES (?, ?)",
        (board_id, user_id),
    )
    return True


def remove_member(connection: sqlite3.Connection, board_id: str, user_id: str) -> bool:
    """Retira el acceso y deja sin responsable las tarjetas que tuviera asignadas."""
    result = connection.execute(
        "DELETE FROM board_members WHERE board_id = ? AND user_id = ?",
        (board_id, user_id),
    )
    if result.rowcount == 0:
        return False
    connection.execute(
        """
        UPDATE cards SET assignee_id = NULL
        WHERE assignee_id = ?
            AND column_id IN (SELECT id FROM columns WHERE board_id = ?)
        """,
        (user_id, board_id),
    )
    return True
