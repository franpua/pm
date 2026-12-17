import os
import sqlite3
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path

# app/database/connection.py -> raíz del repositorio.
ROOT_DIR = Path(__file__).resolve().parents[3]
DEFAULT_DATABASE_PATH = ROOT_DIR / "data" / "kanban.sqlite3"


def database_path_from_environment() -> Path:
    return Path(os.environ.get("DATABASE_PATH", DEFAULT_DATABASE_PATH))


def connect(database_path: Path) -> sqlite3.Connection:
    # Las rutas síncronas de FastAPI y run_in_threadpool pueden usar la conexión
    # desde hilos distintos, nunca a la vez.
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
