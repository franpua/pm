import sqlite3
from contextlib import closing
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.database import (
    DEMO_BOARD_ID,
    DEMO_USER_ID,
    connect,
    delete_card,
    find_board_id,
    initialize_database,
    read_board,
    reorder_card,
    update_card,
)
from app.main import create_app
from tests.support import login


def test_new_database_is_seeded_and_reinitialization_preserves_changes(
    client: TestClient, database_path: Path, static_dir: Path
) -> None:
    login(client)
    board = client.get("/api/board").json()

    assert len(board["columns"]) == 5
    assert len(board["cards"]) == 8
    assert [column["title"] for column in board["columns"]] == [
        "Pendiente",
        "Análisis",
        "En curso",
        "Revisión",
        "Hecho",
    ]

    client.patch("/api/columns/col-backlog", json={"title": "Prioridades"})
    client.post(
        "/api/columns/col-backlog/cards",
        json={"title": "Persistir tras reiniciar", "details": "Prueba"},
    )
    app = create_app(database_path, static_dir)
    with TestClient(app) as restarted_client:
        assert restarted_client.get("/api/board").status_code == 401
        login(restarted_client)
        persisted_board = restarted_client.get("/api/board").json()

    assert persisted_board["columns"][0]["title"] == "Prioridades"
    assert len(persisted_board["cards"]) == 9
    assert any(
        card["title"] == "Persistir tras reiniciar"
        for card in persisted_board["cards"].values()
    )


def test_update_card_only_accepts_known_fields(database_path: Path) -> None:
    initialize_database(database_path)
    with closing(connect(database_path)) as connection:
        board_id = connection.execute("SELECT id FROM boards").fetchone()["id"]
        with pytest.raises(ValueError, match="Campos no editables: column_id"):
            update_card(
                connection, board_id, "card-1", {"title": "X", "column_id": "col-done"}
            )
        with pytest.raises(ValueError, match="Indica algún campo"):
            update_card(connection, board_id, "card-1", {})
        assert update_card(connection, board_id, "card-1", {"details": "Nuevo"})
        details = connection.execute(
            "SELECT details FROM cards WHERE id = 'card-1'"
        ).fetchone()["details"]
        assert details == "Nuevo"


def test_database_constraints_and_foreign_keys(database_path: Path) -> None:
    initialize_database(database_path)
    with closing(connect(database_path)) as connection:
        with pytest.raises(sqlite3.IntegrityError):
            connection.execute(
                "INSERT INTO boards (id, user_id) VALUES (?, ?)",
                ("second-board", "demo-user"),
            )
        with pytest.raises(sqlite3.IntegrityError):
            connection.execute(
                "INSERT INTO cards (id, column_id, title, details, position) "
                "VALUES (?, ?, ?, ?, ?)",
                ("invalid-card", "missing-column", "Tarea", "", 0),
            )




def board_columns(connection: sqlite3.Connection) -> dict[str, list[str]]:
    board = read_board(connection, find_board_id(connection, DEMO_USER_ID))
    return {column["id"]: column["cardIds"] for column in board["columns"]}


def card_positions(connection: sqlite3.Connection, column_id: str) -> list[int]:
    rows = connection.execute(
        "SELECT position FROM cards WHERE column_id = ? ORDER BY position",
        (column_id,),
    ).fetchall()
    return [row["position"] for row in rows]


def test_find_board_id_requires_existing_board(database_path: Path) -> None:
    initialize_database(database_path)
    with closing(connect(database_path)) as connection:
        assert find_board_id(connection, DEMO_USER_ID) == DEMO_BOARD_ID
        with pytest.raises(LookupError):
            find_board_id(connection, "otro-usuario")


def test_delete_card_compacts_positions(database_path: Path) -> None:
    initialize_database(database_path)
    with closing(connect(database_path)) as connection:
        assert delete_card(connection, DEMO_BOARD_ID, "card-1")
        assert not delete_card(connection, DEMO_BOARD_ID, "card-1")
        assert not delete_card(connection, "otro-tablero", "card-2")

        assert board_columns(connection)["col-backlog"] == ["card-2"]
        assert card_positions(connection, "col-backlog") == [0]


def test_reorder_card_keeps_positions_contiguous(database_path: Path) -> None:
    initialize_database(database_path)
    with closing(connect(database_path)) as connection:
        reorder_card(connection, DEMO_BOARD_ID, "card-1", "col-progress", 1)
        reorder_card(connection, DEMO_BOARD_ID, "card-5", "col-progress", 0)

        columns = board_columns(connection)
        assert columns["col-backlog"] == ["card-2"]
        assert columns["col-progress"] == ["card-5", "card-4", "card-1"]
        assert card_positions(connection, "col-progress") == [0, 1, 2]
        with pytest.raises(ValueError, match="fuera del rango"):
            reorder_card(connection, DEMO_BOARD_ID, "card-2", "col-done", 3)
        with pytest.raises(LookupError):
            reorder_card(connection, DEMO_BOARD_ID, "card-2", "col-inexistente", 0)
