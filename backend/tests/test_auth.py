from contextlib import closing
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app import sessions as sessions_module
from app.database import DEMO_PASSWORD, DEMO_USERNAME, connect
from app.sessions import SESSION_COOKIE
from tests.support import BOARD_URL, DEMO_USER, login, register


def test_board_requires_authentication_and_login_sets_http_only_cookie(
    client: TestClient,
) -> None:
    assert client.get(BOARD_URL).status_code == 401
    assert client.get("/api/auth/me").status_code == 401
    assert (
        client.patch(
            f"{BOARD_URL}/columns/col-backlog", json={"title": "No autorizado"}
        ).status_code
        == 401
    )
    assert (
        client.post(
            f"{BOARD_URL}/columns/col-backlog/cards", json={"title": "No autorizada"}
        ).status_code
        == 401
    )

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
    assert response.json() == DEMO_USER
    assert response.cookies[SESSION_COOKIE]
    assert "httponly" in response.headers["set-cookie"].lower()
    assert client.get("/api/auth/me").json() == DEMO_USER


def test_logout_invalidates_session(client: TestClient) -> None:
    login(client)

    response = client.post("/api/auth/logout")

    assert response.status_code == 204
    assert client.get(BOARD_URL).status_code == 401


def test_expired_sessions_are_rejected_and_purged(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    sessions = client.app.state.sessions
    login(client)
    first_session = client.cookies[SESSION_COOKIE]
    client.cookies.clear()
    login(client)
    assert client.get(BOARD_URL).status_code == 200
    assert len(sessions) == 2

    monkeypatch.setattr(sessions_module, "SESSION_MAX_AGE", -1)
    assert client.get(BOARD_URL).status_code == 401
    assert len(sessions) == 1

    login(client)
    assert first_session not in sessions
    assert len(sessions) == 1


def test_expired_session_already_removed_by_concurrent_request_returns_401(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    class ConcurrentlyPurgedSessions(dict):
        # Simula que otra petición borra la sesión justo después de leerla.
        def get(self, key, default=None):
            value = super().get(key, default)
            self.pop(key, None)
            return value

    login(client)
    client.app.state.sessions = ConcurrentlyPurgedSessions(client.app.state.sessions)
    monkeypatch.setattr(sessions_module, "SESSION_MAX_AGE", -1)

    response = client.get(BOARD_URL)

    assert response.status_code == 401
    assert client.app.state.sessions == {}


def test_login_with_corrupted_password_hash_returns_401(
    client: TestClient, database_path: Path
) -> None:
    with closing(connect(database_path)) as connection, connection:
        connection.execute("UPDATE users SET password_hash = 'corrupto'")

    response = client.post(
        "/api/auth/login",
        json={"username": DEMO_USERNAME, "password": DEMO_PASSWORD},
    )

    assert response.status_code == 401


def test_register_creates_account_with_first_board_and_session(
    client: TestClient,
) -> None:
    response = client.post(
        "/api/auth/register", json={"username": "  Ana ", "password": "clave-segura"}
    )

    assert response.status_code == 201
    user = response.json()
    assert (user["username"], user["is_admin"]) == ("ana", False)
    assert client.get("/api/auth/me").json() == user
    boards = client.get("/api/boards").json()
    assert [board["name"] for board in boards] == ["Mi tablero"]
    board = client.get(f"/api/boards/{boards[0]['id']}").json()
    assert (len(board["columns"]), board["cards"]) == (5, {})

    client.cookies.clear()
    login(client, "ANA", "clave-segura")
    duplicate = client.post(
        "/api/auth/register", json={"username": "ANA", "password": "otra-clave"}
    )
    assert duplicate.status_code == 409


@pytest.mark.parametrize(
    "payload",
    [
        {"username": "an", "password": "clave-segura"},
        {"username": "ana lopez", "password": "clave-segura"},
        {"username": "ana", "password": "corta"},
        {"username": "ana", "password": "clave-segura", "is_admin": True},
    ],
)
def test_register_rejects_invalid_data(
    client: TestClient, payload: dict[str, object]
) -> None:
    assert client.post("/api/auth/register", json=payload).status_code == 422


def test_change_password_closes_other_sessions(client: TestClient) -> None:
    register(client, "ana")
    other_session = client.cookies[SESSION_COOKIE]
    client.cookies.clear()
    login(client, "ana", "clave-segura")

    wrong = client.put(
        "/api/auth/password",
        json={"current_password": "incorrecta", "new_password": "clave-nueva"},
    )
    assert wrong.status_code == 422
    assert wrong.json() == {"detail": "La contraseña actual no es correcta."}
    assert other_session in client.app.state.sessions

    changed = client.put(
        "/api/auth/password",
        json={"current_password": "clave-segura", "new_password": "clave-nueva"},
    )
    assert changed.status_code == 204
    assert client.get("/api/auth/me").status_code == 200
    assert other_session not in client.app.state.sessions

    old_password = client.post(
        "/api/auth/login", json={"username": "ana", "password": "clave-segura"}
    )
    assert old_password.status_code == 401
    login(client, "ana", "clave-nueva")
