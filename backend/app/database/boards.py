import sqlite3
from typing import TypedDict


class CardData(TypedDict):
    id: str
    title: str
    details: str


class ColumnData(TypedDict):
    id: str
    title: str
    cardIds: list[str]


class BoardData(TypedDict):
    """Formato del tablero que consume el frontend."""

    columns: list[ColumnData]
    cards: dict[str, CardData]


def find_board_id(connection: sqlite3.Connection, user_id: str) -> str:
    board = connection.execute(
        "SELECT id FROM boards WHERE user_id = ?", (user_id,)
    ).fetchone()
    if board is None:
        raise LookupError("El usuario no tiene un tablero.")
    return board["id"]


def read_board(connection: sqlite3.Connection, board_id: str) -> BoardData:
    columns = connection.execute(
        "SELECT id, title FROM columns WHERE board_id = ? ORDER BY position",
        (board_id,),
    ).fetchall()
    cards = connection.execute(
        """
        SELECT cards.id, cards.title, cards.details, cards.column_id
        FROM cards
        JOIN columns ON columns.id = cards.column_id
        WHERE columns.board_id = ?
        ORDER BY columns.position, cards.position
        """,
        (board_id,),
    ).fetchall()
    card_ids_by_column: dict[str, list[str]] = {column["id"]: [] for column in columns}
    card_data: dict[str, CardData] = {}
    for card in cards:
        card_ids_by_column[card["column_id"]].append(card["id"])
        card_data[card["id"]] = {
            "id": card["id"],
            "title": card["title"],
            "details": card["details"],
        }

    return {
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


def rename_column(
    connection: sqlite3.Connection, board_id: str, column_id: str, title: str
) -> bool:
    result = connection.execute(
        "UPDATE columns SET title = ? WHERE id = ? AND board_id = ?",
        (title, column_id, board_id),
    )
    return result.rowcount > 0
