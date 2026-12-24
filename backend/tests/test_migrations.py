from contextlib import closing
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.database import (
    DEMO_PASSWORD,
    DEMO_USER_ID,
    DEMO_USERNAME,
    SCHEMA_VERSION,
    connect,
    create_user,
    delete_user,
    initialize_database,
)
from app.main import create_app
from app.security import hash_password
from tests.support import BOARD_URL, login

# Esquema del MVP, anterior a PRAGMA user_version.
MVP_SCHEMA = """
CREATE TABLE users (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL
);
CREATE TABLE boards (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE
);
CREATE TABLE columns (
    id TEXT PRIMARY KEY,
    board_id TEXT NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    position INTEGER NOT NULL CHECK (position >= 0),
    UNIQUE (board_id, position)
);
CREATE TABLE cards (
    id TEXT PRIMARY KEY,
    column_id TEXT NOT NULL REFERENCES columns(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    details TEXT NOT NULL DEFAULT '',
    position INTEGER NOT NULL CHECK (position >= 0),
    UNIQUE (column_id, position)
);
INSERT INTO boards (id, user_id) VALUES ('board-demo', 'demo-user');
INSERT INTO columns VALUES ('col-a', 'board-demo', 'Mi columna', 0);
INSERT INTO cards VALUES ('card-a', 'col-a', 'Mi tarea', 'Notas', 0);
"""


@pytest.fixture
def mvp_database(database_path: Path) -> Path:
    with closing(connect(database_path)) as connection:
        connection.execute("PRAGMA foreign_keys = OFF")
        connection.executescript(MVP_SCHEMA)
        with connection:
            connection.execute(
                "INSERT INTO users VALUES ('demo-user', ?, ?)",
                (DEMO_USERNAME, hash_password(DEMO_PASSWORD)),
            )
    return database_path


def schema_of(database_path: Path) -> dict[str, list[tuple]]:
    with closing(connect(database_path)) as connection:
        return {
            table: sorted(
                tuple(row)[1:]
                for row in connection.execute(f"PRAGMA table_info({table})")
            )
            for table in (
                "users",
                "boards",
                "columns",
                "cards",
                "board_members",
                "card_labels",
                "subtasks",
                "comments",
                "activity",
            )
        }


def test_mvp_database_is_migrated_without_losing_data(
    mvp_database: Path, static_dir: Path
) -> None:
    with TestClient(create_app(mvp_database, static_dir)) as client:
        login(client)
        assert client.get("/api/auth/me").json()["is_admin"] is True
        board = client.get(BOARD_URL).json()
        assert board == {
            "id": "board-demo",
            "name": "Tablero Kanban",
            "owner_id": "demo-user",
            "members": [{"id": "demo-user", "username": "usuario"}],
            "columns": [{"id": "col-a", "title": "Mi columna", "cardIds": ["card-a"]}],
            "cards": {
                "card-a": {
                    "id": "card-a",
                    "title": "Mi tarea",
                    "details": "Notas",
                    "priority": "medium",
                    "due_date": None,
                    "assignee_id": None,
                    "labels": [],
                    "comment_count": 0,
                    "subtasks": [],
                }
            },
        }
        # Sin UNIQUE(user_id), la misma cuenta admite otro tablero.
        assert client.post("/api/boards", json={"name": "Otro"}).status_code == 201


def test_migrated_schema_matches_a_new_database(
    mvp_database: Path, tmp_path: Path
) -> None:
    new_database = tmp_path / "nueva.sqlite3"
    initialize_database(new_database)
    initialize_database(mvp_database)
    initialize_database(mvp_database)

    assert schema_of(mvp_database) == schema_of(new_database)
    with closing(connect(mvp_database)) as connection:
        assert connection.execute("PRAGMA user_version").fetchone()[0] == SCHEMA_VERSION
        assert connection.execute("PRAGMA foreign_key_check").fetchall() == []
        # Las claves foráneas apuntan a la tabla reconstruida.
        with connection:
            connection.execute("DELETE FROM boards")
        assert connection.execute("SELECT COUNT(*) FROM cards").fetchone()[0] == 0


def test_deleted_demo_account_is_not_seeded_again(database_path: Path) -> None:
    initialize_database(database_path)
    with closing(connect(database_path)) as connection, connection:
        create_user(connection, "ana", "hash", is_admin=True)
        delete_user(connection, DEMO_USER_ID)

    initialize_database(database_path)

    with closing(connect(database_path)) as connection:
        users = connection.execute("SELECT username FROM users").fetchall()
        assert [user["username"] for user in users] == ["ana"]


def test_version_1_database_gets_assignees(database_path: Path) -> None:
    initialize_database(database_path)
    with closing(connect(database_path)) as connection, connection:
        connection.execute("ALTER TABLE cards DROP COLUMN assignee_id")
        connection.execute("DROP TABLE board_members")
        connection.execute("PRAGMA user_version = 1")

    initialize_database(database_path)

    with closing(connect(database_path)) as connection:
        cards = connection.execute("SELECT assignee_id FROM cards").fetchall()
        assert [card["assignee_id"] for card in cards] == [None] * 8
        assert connection.execute("SELECT * FROM board_members").fetchall() == []


def test_version_2_database_gets_labels_comments_and_activity(
    database_path: Path, static_dir: Path
) -> None:
    initialize_database(database_path)
    with closing(connect(database_path)) as connection, connection:
        for table in ("card_labels", "comments", "activity", "subtasks"):
            connection.execute(f"DROP TABLE {table}")
        connection.execute("PRAGMA user_version = 2")

    with TestClient(create_app(database_path, static_dir)) as client:
        login(client)
        assert len(client.get(BOARD_URL).json()["cards"]) == 8
        assert client.get(f"{BOARD_URL}/activity").json() == []
        labels = {"labels": ["diseño"]}
        edited = client.patch(f"{BOARD_URL}/cards/card-1", json=labels).json()
        assert edited["cards"]["card-1"]["labels"] == ["diseño"]


def test_version_3_database_gets_subtasks(
    database_path: Path, static_dir: Path
) -> None:
    initialize_database(database_path)
    with closing(connect(database_path)) as connection, connection:
        connection.execute("DROP TABLE subtasks")
        connection.execute("INSERT INTO card_labels VALUES ('card-1', 'web')")
        connection.execute("PRAGMA user_version = 3")

    with TestClient(create_app(database_path, static_dir)) as client:
        login(client)
        url = f"{BOARD_URL}/cards/card-1/subtasks"
        card = client.post(url, json={"title": "Paso"}).json()["cards"]["card-1"]
        assert card["labels"] == ["web"]
        assert [subtask["title"] for subtask in card["subtasks"]] == ["Paso"]
