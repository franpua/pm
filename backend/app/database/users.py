import sqlite3


def find_user_by_username(
    connection: sqlite3.Connection, username: str
) -> sqlite3.Row | None:
    return connection.execute(
        "SELECT id, username, password_hash FROM users WHERE username = ?",
        (username,),
    ).fetchone()


def find_username(connection: sqlite3.Connection, user_id: str) -> str | None:
    user = connection.execute(
        "SELECT username FROM users WHERE id = ?", (user_id,)
    ).fetchone()
    return None if user is None else user["username"]
