import sqlite3
import uuid
from typing import TypedDict

from app.database.boards import create_board

FIRST_BOARD_NAME = "Mi tablero"


class User(TypedDict):
    id: str
    username: str
    is_admin: bool


class UserSummary(User):
    board_count: int


class UsernameTakenError(Exception):
    pass


class LastAdminError(Exception):
    pass


def find_user_by_username(
    connection: sqlite3.Connection, username: str
) -> sqlite3.Row | None:
    return connection.execute(
        "SELECT id, password_hash FROM users WHERE username = ?", (username,)
    ).fetchone()


def find_user(connection: sqlite3.Connection, user_id: str) -> User | None:
    user = connection.execute(
        "SELECT id, username, is_admin FROM users WHERE id = ?", (user_id,)
    ).fetchone()
    if user is None:
        return None
    return {
        "id": user["id"],
        "username": user["username"],
        "is_admin": bool(user["is_admin"]),
    }


def list_users(connection: sqlite3.Connection) -> list[UserSummary]:
    rows = connection.execute(
        """
        SELECT users.id, users.username, users.is_admin, COUNT(boards.id) AS board_count
        FROM users
        LEFT JOIN boards ON boards.user_id = users.id
        GROUP BY users.id
        ORDER BY users.username
        """
    ).fetchall()
    return [
        {
            "id": row["id"],
            "username": row["username"],
            "is_admin": bool(row["is_admin"]),
            "board_count": row["board_count"],
        }
        for row in rows
    ]


def create_user(
    connection: sqlite3.Connection,
    username: str,
    password_hash: str,
    is_admin: bool = False,
) -> str:
    """Crea la cuenta con un primer tablero vacío y devuelve su id."""
    if find_user_by_username(connection, username) is not None:
        raise UsernameTakenError
    user_id = f"user-{uuid.uuid4().hex}"
    connection.execute(
        "INSERT INTO users (id, username, password_hash, is_admin) VALUES (?, ?, ?, ?)",
        (user_id, username, password_hash, is_admin),
    )
    create_board(connection, user_id, FIRST_BOARD_NAME)
    return user_id


def set_password_hash(
    connection: sqlite3.Connection, user_id: str, password_hash: str
) -> None:
    connection.execute(
        "UPDATE users SET password_hash = ? WHERE id = ?", (password_hash, user_id)
    )


def _require_admin_left(connection: sqlite3.Connection) -> None:
    if connection.execute("SELECT 1 FROM users WHERE is_admin = 1").fetchone() is None:
        raise LastAdminError


def set_admin(connection: sqlite3.Connection, user_id: str, is_admin: bool) -> None:
    """Cambia el rol; si no quedan administradores falla y hay que deshacer."""
    connection.execute(
        "UPDATE users SET is_admin = ? WHERE id = ?", (is_admin, user_id)
    )
    _require_admin_left(connection)


def delete_user(connection: sqlite3.Connection, user_id: str) -> bool:
    """Borra la cuenta y sus tableros; mismo requisito que ``set_admin``."""
    result = connection.execute("DELETE FROM users WHERE id = ?", (user_id,))
    _require_admin_left(connection)
    return result.rowcount > 0
