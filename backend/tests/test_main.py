import sqlite3
from collections.abc import Iterator
from contextlib import closing
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.database import DEMO_PASSWORD, DEMO_USERNAME, connect, initialize_database
from app.main import SESSION_COOKIE, create_app
from app.security import hash_password, verify_password


@pytest.fixture
def database_path(tmp_path: Path) -> Path:
    return tmp_path / "kanban.sqlite3"


@pytest.fixture
def static_dir(tmp_path: Path) -> Path:
    directory = tmp_path / "static"
    directory.mkdir()
    (directory / "index.html").write_text("<h1>Tablero Kanban</h1>")
    return directory


@pytest.fixture
def client(database_path: Path, static_dir: Path) -> Iterator[TestClient]:
    app = create_app(database_path, static_dir)
    with TestClient(app) as test_client:
        yield test_client


def login(client: TestClient) -> None:
    response = client.post(
        "/api/auth/login",
        json={"username": DEMO_USERNAME, "password": DEMO_PASSWORD},
    )
    assert response.status_code == 200


def test_health_and_static_html(client: TestClient) -> None:
    health = client.get("/api/health")
    page = client.get("/")

    assert health.status_code == 200
    assert health.json() == {"status": "ok"}
    assert page.status_code == 200
    assert "text/html" in page.headers["content-type"]
    assert "<h1>Tablero Kanban</h1>" in page.text


def test_board_requires_authentication_and_login_sets_http_only_cookie(
    client: TestClient,
) -> None:
    assert client.get("/api/board").status_code == 401
    assert client.get("/api/auth/me").status_code == 401
    assert client.patch(
        "/api/columns/col-backlog", json={"title": "No autorizado"}
    ).status_code == 401
    assert client.post(
        "/api/columns/col-backlog/cards", json={"title": "No autorizada"}
    ).status_code == 401

    invalid_login = client.post(
        "/api/auth/login",
        json={"username": DEMO_USERNAME, "password": "incorrecta"},
    )
    assert invalid_login.status_code == 401
    assert SESSION_COOKIE not in client.cookies

    response = client.post(
        "/api/auth/login",
        json={"username": DEMO_USERNAME, "password": DEMO_PASSWORD},
    )

    assert response.status_code == 200
    assert response.json() == {"username": DEMO_USERNAME}
    assert response.cookies[SESSION_COOKIE]
    assert "httponly" in response.headers["set-cookie"].lower()
    assert client.get("/api/auth/me").json() == {"username": DEMO_USERNAME}


def test_logout_invalidates_session(client: TestClient) -> None:
    login(client)

    response = client.post("/api/auth/logout")

    assert response.status_code == 204
    assert client.get("/api/board").status_code == 401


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


def test_rename_column_validates_name_and_ownership(client: TestClient) -> None:
    login(client)

    updated = client.patch(
        "/api/columns/col-backlog", json={"title": "  Prioridades  "}
    )

    assert updated.status_code == 200
    assert updated.json()["columns"][0]["title"] == "Prioridades"
    assert client.patch(
        "/api/columns/col-backlog", json={"title": "   "}
    ).status_code == 422
    assert client.patch(
        "/api/columns/unknown-column", json={"title": "No existe"}
    ).status_code == 404


def test_create_edit_and_delete_card(client: TestClient) -> None:
    login(client)

    created = client.post(
        "/api/columns/col-backlog/cards",
        json={"title": "  Nueva tarea  ", "details": "  Descripción  "},
    )
    assert created.status_code == 201
    board = created.json()
    card_id = board["columns"][0]["cardIds"][-1]
    assert board["cards"][card_id] == {
        "id": card_id,
        "title": "Nueva tarea",
        "details": "Descripción",
    }
    assert client.post(
        "/api/columns/unknown-column/cards", json={"title": "No existe"}
    ).status_code == 404

    edited = client.patch(
        f"/api/cards/{card_id}",
        json={"title": "Tarea editada", "details": "Notas actualizadas"},
    )
    assert edited.status_code == 200
    assert edited.json()["cards"][card_id]["title"] == "Tarea editada"
    assert edited.json()["cards"][card_id]["details"] == "Notas actualizadas"
    assert client.patch(f"/api/cards/{card_id}", json={}).status_code == 422
    assert (
        client.patch(f"/api/cards/{card_id}", json={"title": " "}).status_code
        == 422
    )
    assert client.patch(
        f"/api/cards/{card_id}", json={"title": None}
    ).status_code == 422
    assert client.patch(
        f"/api/cards/{card_id}", json={"unexpected": "field"}
    ).status_code == 422

    deleted = client.delete(f"/api/cards/{card_id}")
    assert deleted.status_code == 200
    assert card_id not in deleted.json()["cards"]
    assert deleted.json()["columns"][0]["cardIds"] == ["card-1", "card-2"]
    assert client.delete(f"/api/cards/{card_id}").status_code == 404


def test_move_card_reorders_within_and_between_columns(client: TestClient) -> None:
    login(client)

    reordered = client.put(
        "/api/cards/card-1/position",
        json={"column_id": "col-backlog", "position": 1},
    )
    assert reordered.status_code == 200
    assert reordered.json()["columns"][0]["cardIds"] == ["card-2", "card-1"]

    moved = client.put(
        "/api/cards/card-1/position",
        json={"column_id": "col-review", "position": 1},
    )
    assert moved.status_code == 200
    columns = {column["id"]: column for column in moved.json()["columns"]}
    assert columns["col-backlog"]["cardIds"] == ["card-2"]
    assert columns["col-review"]["cardIds"] == ["card-6", "card-1"]

    invalid_position = client.put(
        "/api/cards/card-1/position",
        json={"column_id": "col-review", "position": 4},
    )
    assert invalid_position.status_code == 422
    assert client.put(
        "/api/cards/card-1/position",
        json={"column_id": "unknown-column", "position": 0},
    ).status_code == 404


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


def test_passwords_are_stored_as_scrypt_hashes() -> None:
    password_hash = hash_password(DEMO_PASSWORD)

    assert password_hash.startswith("scrypt$")
    assert password_hash != DEMO_PASSWORD
    assert verify_password(DEMO_PASSWORD, password_hash)
    assert not verify_password("incorrecta", password_hash)
