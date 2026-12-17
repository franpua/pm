"""Persistencia en SQLite.

- ``connection``: apertura de conexiones y transacciones de escritura.
- ``schema``: esquema e inicialización idempotente.
- ``seed``: usuario y tablero de demostración.
- ``users``, ``boards``, ``cards``: consultas y escrituras por entidad.
"""

from app.database.boards import (
    BoardData,
    CardData,
    ColumnData,
    find_board_id,
    read_board,
    rename_column,
)
from app.database.cards import (
    EDITABLE_CARD_FIELDS,
    create_card,
    delete_card,
    normalize_card_positions,
    reorder_card,
    update_card,
)
from app.database.connection import (
    DEFAULT_DATABASE_PATH,
    connect,
    database_path_from_environment,
    write_transaction,
)
from app.database.schema import SCHEMA, initialize_database
from app.database.seed import (
    DEMO_BOARD_ID,
    DEMO_PASSWORD,
    DEMO_USER_ID,
    DEMO_USERNAME,
    INITIAL_CARDS,
    INITIAL_COLUMNS,
)
from app.database.users import find_user_by_username, find_username

__all__ = [
    "DEFAULT_DATABASE_PATH",
    "DEMO_BOARD_ID",
    "DEMO_PASSWORD",
    "DEMO_USERNAME",
    "DEMO_USER_ID",
    "EDITABLE_CARD_FIELDS",
    "INITIAL_CARDS",
    "INITIAL_COLUMNS",
    "SCHEMA",
    "BoardData",
    "CardData",
    "ColumnData",
    "connect",
    "create_card",
    "database_path_from_environment",
    "delete_card",
    "find_board_id",
    "find_user_by_username",
    "find_username",
    "initialize_database",
    "normalize_card_positions",
    "read_board",
    "rename_column",
    "reorder_card",
    "update_card",
    "write_transaction",
]
