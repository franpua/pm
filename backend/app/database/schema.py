import sqlite3
from contextlib import closing
from pathlib import Path

from app.database.connection import connect, write_transaction
from app.database.seed import DEMO_BOARD_NAME, DEMO_USER_ID, seed_demo_data

SCHEMA_VERSION = 4

SCHEMA = """
CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    is_admin INTEGER NOT NULL DEFAULT 0 CHECK (is_admin IN (0, 1))
);
CREATE TABLE IF NOT EXISTS boards (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS boards_user_id ON boards (user_id);
-- Personas con acceso además del propietario (boards.user_id).
CREATE TABLE IF NOT EXISTS board_members (
    board_id TEXT NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    PRIMARY KEY (board_id, user_id)
);
CREATE TABLE IF NOT EXISTS columns (
    id TEXT PRIMARY KEY,
    board_id TEXT NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    position INTEGER NOT NULL CHECK (position >= 0),
    UNIQUE (board_id, position)
);
CREATE TABLE IF NOT EXISTS cards (
    id TEXT PRIMARY KEY,
    column_id TEXT NOT NULL REFERENCES columns(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    details TEXT NOT NULL DEFAULT '',
    position INTEGER NOT NULL CHECK (position >= 0),
    priority TEXT NOT NULL DEFAULT 'medium'
        CHECK (priority IN ('low', 'medium', 'high')),
    due_date TEXT,
    assignee_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    UNIQUE (column_id, position)
);
CREATE TABLE IF NOT EXISTS card_labels (
    card_id TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
    label TEXT NOT NULL,
    PRIMARY KEY (card_id, label)
);
CREATE TABLE IF NOT EXISTS subtasks (
    id TEXT PRIMARY KEY,
    card_id TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    done INTEGER NOT NULL DEFAULT 0 CHECK (done IN (0, 1))
);
CREATE INDEX IF NOT EXISTS subtasks_card_id ON subtasks (card_id);
CREATE TABLE IF NOT EXISTS comments (
    id TEXT PRIMARY KEY,
    card_id TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
    user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    body TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
CREATE INDEX IF NOT EXISTS comments_card_id ON comments (card_id);
CREATE TABLE IF NOT EXISTS activity (
    id INTEGER PRIMARY KEY,
    board_id TEXT NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
    user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    description TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
CREATE INDEX IF NOT EXISTS activity_board_id ON activity (board_id);
"""


def _migrate_mvp_schema(connection: sqlite3.Connection) -> None:
    """Versión 0 (MVP) a 1: administradores, varios tableros y datos de tarjeta."""
    # SQLite no permite quitar UNIQUE(user_id): se reconstruye ``boards``. Con las
    # claves foráneas activas, DROP TABLE borraría en cascada columnas y tarjetas.
    connection.execute("PRAGMA foreign_keys = OFF")
    with write_transaction(connection):
        connection.execute(
            "ALTER TABLE users ADD COLUMN is_admin INTEGER NOT NULL DEFAULT 0 "
            "CHECK (is_admin IN (0, 1))"
        )
        connection.execute(
            "UPDATE users SET is_admin = 1 WHERE id = ?", (DEMO_USER_ID,)
        )
        connection.execute(
            """
            CREATE TABLE boards_new (
                id TEXT PRIMARY KEY,
                user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                name TEXT NOT NULL
            )
            """
        )
        connection.execute(
            "INSERT INTO boards_new (id, user_id, name) SELECT id, user_id, ? FROM boards",
            (DEMO_BOARD_NAME,),
        )
        connection.execute("DROP TABLE boards")
        connection.execute("ALTER TABLE boards_new RENAME TO boards")
        connection.execute(
            "ALTER TABLE cards ADD COLUMN priority TEXT NOT NULL DEFAULT 'medium' "
            "CHECK (priority IN ('low', 'medium', 'high'))"
        )
        connection.execute("ALTER TABLE cards ADD COLUMN due_date TEXT")
        connection.execute("PRAGMA user_version = 1")
    connection.execute("PRAGMA foreign_keys = ON")


def _migrate_to_shared_boards(connection: sqlite3.Connection) -> None:
    """Versión 1 a 2: responsables; SCHEMA crea la tabla nueva ``board_members``."""
    with write_transaction(connection):
        connection.execute(
            "ALTER TABLE cards ADD COLUMN assignee_id TEXT "
            "REFERENCES users(id) ON DELETE SET NULL"
        )
        connection.execute("PRAGMA user_version = 2")


def initialize_database(database_path: Path) -> None:
    """Crea o migra el esquema y siembra una base vacía; es idempotente."""
    database_path.parent.mkdir(parents=True, exist_ok=True)
    with closing(connect(database_path)) as connection:
        version = connection.execute("PRAGMA user_version").fetchone()[0]
        has_tables = connection.execute(
            "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'users'"
        ).fetchone()
        if has_tables and version < 1:
            _migrate_mvp_schema(connection)
        if has_tables and version < 2:
            _migrate_to_shared_boards(connection)
        # Las versiones 3 (etiquetas, comentarios y actividad) y 4 (subtareas)
        # solo añaden tablas, que crea SCHEMA.
        connection.executescript(SCHEMA)
        connection.execute(f"PRAGMA user_version = {SCHEMA_VERSION}")
        with write_transaction(connection):
            seed_demo_data(connection)
