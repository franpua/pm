import os
import sqlite3
import uuid
from collections.abc import Iterator
from contextlib import closing, contextmanager
from pathlib import Path
from typing import TypedDict

from app.security import hash_password

ROOT_DIR = Path(__file__).resolve().parents[2]
DEFAULT_DATABASE_PATH = ROOT_DIR / "data" / "kanban.sqlite3"
DEMO_USERNAME = "usuario"
DEMO_PASSWORD = "contraseña"  # noqa: S105 - credencial pública de demostración (AGENTS.md)
DEMO_USER_ID = "demo-user"
DEMO_BOARD_ID = "board-demo"

INITIAL_COLUMNS = [
    ("col-backlog", "Pendiente"),
    ("col-discovery", "Análisis"),
    ("col-progress", "En curso"),
    ("col-review", "Revisión"),
    ("col-done", "Hecho"),
]

INITIAL_CARDS = [
    (
        "card-1",
        "col-backlog",
        "Definir los objetivos de la hoja de ruta",
        "Proponer los objetivos trimestrales con indicadores de impacto.",
        0,
    ),
    (
        "card-2",
        "col-backlog",
        "Recopilar opiniones de clientes",
        "Revisar las consultas de soporte, las notas de ventas y las bajas.",
        1,
    ),
    (
        "card-3",
        "col-discovery",
        "Crear un prototipo de analítica",
        "Diseñar la vista inicial del panel y sus datos principales.",
        0,
    ),
    (
        "card-4",
        "col-progress",
        "Unificar los nombres de estado",
        "Mantener etiquetas claras y coherentes en todo el tablero.",
        0,
    ),
    (
        "card-5",
        "col-progress",
        "Diseñar las tarjetas",
        "Mejorar la jerarquía y el espaciado para leer las tareas de un vistazo.",
        1,
    ),
    (
        "card-6",
        "col-review",
        "Revisar las interacciones",
        "Comprobar los estados al pasar el cursor, enfocar y cargar.",
        0,
    ),
    (
        "card-7",
        "col-done",
        "Publicar la página de marketing",
        "Texto aprobado y recursos gráficos listos para publicar.",
        0,
    ),
    (
        "card-8",
        "col-done",
        "Cerrar el ciclo de incorporación",
        "Documentar los cambios y compartirlos con el equipo.",
        1,
    ),
]


class CardData(TypedDict):
    id: str
    title: str
    details: str


class ColumnData(TypedDict):
    id: str
    title: str
    cardIds: list[str]


class BoardData(TypedDict):
    columns: list[ColumnData]
    cards: dict[str, CardData]


SCHEMA = """
CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS boards (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE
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
    UNIQUE (column_id, position)
);
"""


def database_path_from_environment() -> Path:
    return Path(os.environ.get("DATABASE_PATH", DEFAULT_DATABASE_PATH))


def connect(database_path: Path) -> sqlite3.Connection:
    connection = sqlite3.connect(database_path, check_same_thread=False)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    return connection


@contextmanager
def write_transaction(connection: sqlite3.Connection) -> Iterator[None]:
    connection.execute("BEGIN IMMEDIATE")
    try:
        yield
    except Exception:
        connection.rollback()
        raise
    else:
        connection.commit()


def initialize_database(database_path: Path) -> None:
    database_path.parent.mkdir(parents=True, exist_ok=True)
    with closing(connect(database_path)) as connection:
        connection.executescript(SCHEMA)
        with connection:
            demo_user = connection.execute(
                "SELECT id FROM users WHERE id = ?", (DEMO_USER_ID,)
            ).fetchone()
            if demo_user is not None:
                return

            connection.execute(
                "INSERT INTO users (id, username, password_hash) VALUES (?, ?, ?)",
                (DEMO_USER_ID, DEMO_USERNAME, hash_password(DEMO_PASSWORD)),
            )
            connection.execute(
                "INSERT INTO boards (id, user_id) VALUES (?, ?)",
                (DEMO_BOARD_ID, DEMO_USER_ID),
            )
            connection.executemany(
                "INSERT INTO columns (id, board_id, title, position) "
                "VALUES (?, ?, ?, ?)",
                [
                    (column_id, DEMO_BOARD_ID, title, position)
                    for position, (column_id, title) in enumerate(INITIAL_COLUMNS)
                ],
            )
            connection.executemany(
                """
                INSERT INTO cards (id, column_id, title, details, position)
                VALUES (?, ?, ?, ?, ?)
                """,
                INITIAL_CARDS,
            )


def read_board(connection: sqlite3.Connection, user_id: str) -> BoardData:
    board = connection.execute(
        "SELECT id FROM boards WHERE user_id = ?", (user_id,)
    ).fetchone()
    if board is None:
        raise LookupError("El usuario no tiene un tablero.")

    columns = connection.execute(
        "SELECT id, title FROM columns WHERE board_id = ? ORDER BY position",
        (board["id"],),
    ).fetchall()
    cards = connection.execute(
        """
        SELECT cards.id, cards.title, cards.details, cards.column_id
        FROM cards
        JOIN columns ON columns.id = cards.column_id
        WHERE columns.board_id = ?
        ORDER BY columns.position, cards.position
        """,
        (board["id"],),
    ).fetchall()
    card_ids_by_column: dict[str, list[str]] = {
        column["id"]: [] for column in columns
    }
    card_data: dict[str, dict[str, str]] = {}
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


def create_card(
    connection: sqlite3.Connection,
    board_id: str,
    column_id: str,
    title: str,
    details: str,
) -> str:
    column = connection.execute(
        "SELECT id FROM columns WHERE id = ? AND board_id = ?",
        (column_id, board_id),
    ).fetchone()
    if column is None:
        raise LookupError("No existe la columna.")
    position = connection.execute(
        "SELECT COUNT(*) FROM cards WHERE column_id = ?", (column_id,)
    ).fetchone()[0]
    card_id = f"card-{uuid.uuid4().hex}"
    connection.execute(
        """
        INSERT INTO cards (id, column_id, title, details, position)
        VALUES (?, ?, ?, ?, ?)
        """,
        (card_id, column_id, title, details, position),
    )
    return card_id


EDITABLE_CARD_FIELDS = frozenset({"title", "details"})


def update_card(
    connection: sqlite3.Connection,
    board_id: str,
    card_id: str,
    changes: dict[str, str],
) -> bool:
    # Los nombres de campo se interpolan en el SQL: solo se admiten los conocidos.
    if not changes:
        raise ValueError("Indica algún campo para editar.")
    unknown_fields = set(changes) - EDITABLE_CARD_FIELDS
    if unknown_fields:
        raise ValueError(f"Campos no editables: {', '.join(sorted(unknown_fields))}.")
    assignments = ", ".join(f"{field} = ?" for field in changes)
    query = (
        f"UPDATE cards SET {assignments} "  # noqa: S608 - campos validados arriba
        "WHERE id = ? AND column_id IN (SELECT id FROM columns WHERE board_id = ?)"
    )
    result = connection.execute(query, [*changes.values(), card_id, board_id])
    return result.rowcount > 0


def normalize_card_positions(
    connection: sqlite3.Connection, column_id: str, card_ids: list[str]
) -> None:
    if not card_ids:
        return
    max_position = connection.execute(
        "SELECT MAX(position) FROM cards WHERE column_id = ?", (column_id,)
    ).fetchone()[0]
    offset = max_position + len(card_ids) + 1
    connection.execute(
        "UPDATE cards SET position = position + ? WHERE column_id = ?",
        (offset, column_id),
    )
    connection.executemany(
        "UPDATE cards SET position = ? WHERE id = ?",
        [(position, card_id) for position, card_id in enumerate(card_ids)],
    )


def reorder_card(
    connection: sqlite3.Connection,
    board_id: str,
    card_id: str,
    target_column_id: str,
    target_position: int,
) -> None:
    card = connection.execute(
        """
        SELECT cards.column_id
        FROM cards
        JOIN columns ON columns.id = cards.column_id
        WHERE cards.id = ? AND columns.board_id = ?
        """,
        (card_id, board_id),
    ).fetchone()
    target_column = connection.execute(
        "SELECT id FROM columns WHERE id = ? AND board_id = ?",
        (target_column_id, board_id),
    ).fetchone()
    if card is None or target_column is None:
        raise LookupError("No existe la tarjeta o la columna.")

    source_column_id = card["column_id"]
    source_cards = connection.execute(
        "SELECT id FROM cards WHERE column_id = ? ORDER BY position",
        (source_column_id,),
    ).fetchall()
    source_ids = [row["id"] for row in source_cards]
    source_ids.remove(card_id)

    if source_column_id == target_column_id:
        if target_position > len(source_ids):
            raise ValueError("La posición está fuera del rango de la columna.")
        source_ids.insert(target_position, card_id)
        normalize_card_positions(connection, source_column_id, source_ids)
        return

    target_cards = connection.execute(
        "SELECT id FROM cards WHERE column_id = ? ORDER BY position",
        (target_column_id,),
    ).fetchall()
    target_ids = [row["id"] for row in target_cards]
    if target_position > len(target_ids):
        raise ValueError("La posición está fuera del rango de la columna.")

    connection.execute(
        "UPDATE cards SET column_id = ?, position = ? WHERE id = ?",
        (target_column_id, len(target_ids), card_id),
    )
    target_ids.insert(target_position, card_id)
    normalize_card_positions(connection, source_column_id, source_ids)
    normalize_card_positions(connection, target_column_id, target_ids)
