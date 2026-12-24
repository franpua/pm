from collections.abc import Iterator
from contextlib import closing
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.database import (
    DEMO_USER_ID,
    LastAdminError,
    connect,
    delete_user,
    set_admin,
    write_transaction,
)
from tests.support import login, register


@pytest.fixture
def ana(client: TestClient) -> Iterator[TestClient]:
    """Segundo navegador contra la misma aplicación, con la cuenta ``ana``."""
    browser = TestClient(client.app)
    register(browser, "ana")
    yield browser
    browser.close()


def user_ids(client: TestClient) -> dict[str, str]:
    return {user["username"]: user["id"] for user in client.get("/api/users").json()}


def test_only_admins_can_manage_users(client: TestClient, ana: TestClient) -> None:
    assert client.get("/api/users").status_code == 401
    responses = [
        ana.get("/api/users"),
        ana.post("/api/users", json={"username": "eva", "password": "clave-segura"}),
        ana.patch(f"/api/users/{DEMO_USER_ID}", json={"is_admin": False}),
        ana.delete(f"/api/users/{DEMO_USER_ID}"),
    ]
    assert [response.status_code for response in responses] == [403] * 4

    login(client)
    assert [
        (user["username"], user["is_admin"], user["board_count"])
        for user in client.get("/api/users").json()
    ] == [("ana", False, 1), ("usuario", True, 1)]


def test_admin_creates_users(client: TestClient) -> None:
    login(client)
    payload = {"username": "eva", "password": "clave-segura", "is_admin": True}

    created = client.post("/api/users", json=payload)

    assert created.status_code == 201
    assert created.json()[0]["username"] == "eva"
    assert created.json()[0]["is_admin"] is True
    assert client.post("/api/users", json=payload).status_code == 409
    # Crear una cuenta no cambia la sesión del administrador.
    assert client.get("/api/auth/me").json()["username"] == "usuario"
    login(client, "eva", "clave-segura")
    assert len(client.get("/api/users").json()) == 2


def test_role_changes_apply_to_open_sessions(
    client: TestClient, ana: TestClient
) -> None:
    login(client)
    ana_url = f"/api/users/{user_ids(client)['ana']}"

    assert client.patch(ana_url, json={"is_admin": True}).status_code == 200
    assert ana.get("/api/users").status_code == 200
    assert client.patch(ana_url, json={"is_admin": False}).status_code == 200
    assert ana.get("/api/users").status_code == 403


def test_password_reset_closes_sessions(client: TestClient, ana: TestClient) -> None:
    login(client)
    ana_url = f"/api/users/{user_ids(client)['ana']}"

    assert client.patch(ana_url, json={"password": "restablecida"}).status_code == 200

    assert ana.get("/api/auth/me").status_code == 401
    login(ana, "ana", "restablecida")
    assert client.patch(ana_url, json={}).status_code == 422
    assert (
        client.patch("/api/users/desconocido", json={"is_admin": True}).status_code
        == 404
    )


def test_delete_user_removes_boards_and_sessions(
    client: TestClient, ana: TestClient, database_path: Path
) -> None:
    login(client)
    ana_id = user_ids(client)["ana"]

    remaining = client.delete(f"/api/users/{ana_id}")

    assert [user["username"] for user in remaining.json()] == ["usuario"]
    assert ana.get("/api/boards").status_code == 401
    with closing(connect(database_path)) as connection:
        for table, expected in (("boards", 1), ("columns", 5), ("cards", 8)):
            count = connection.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0]  # noqa: S608
            assert count == expected
    assert client.delete(f"/api/users/{ana_id}").status_code == 404


def test_admin_cannot_change_or_delete_own_account(client: TestClient) -> None:
    login(client)
    own_url = f"/api/users/{DEMO_USER_ID}"

    assert client.patch(own_url, json={"is_admin": False}).status_code == 409
    assert client.delete(own_url).status_code == 409
    assert client.get("/api/auth/me").json()["is_admin"] is True


def test_last_admin_is_kept_even_with_concurrent_requests(
    client: TestClient, database_path: Path
) -> None:
    # Dos administradores que se quitan el rol a la vez superan la comprobación de
    # la ruta; la transacción debe impedir que no quede ninguno.
    with closing(connect(database_path)) as connection:
        with pytest.raises(LastAdminError), write_transaction(connection):
            set_admin(connection, DEMO_USER_ID, False)
        with pytest.raises(LastAdminError), write_transaction(connection):
            delete_user(connection, DEMO_USER_ID)
    login(client)
    assert client.get("/api/users").status_code == 200


def test_last_admin_error_is_reported_as_conflict(
    client: TestClient, ana: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    def fail(*args: object) -> None:
        raise LastAdminError

    login(client)
    ana_url = f"/api/users/{user_ids(client)['ana']}"
    monkeypatch.setattr("app.routers.users.set_admin", fail)
    monkeypatch.setattr("app.routers.users.delete_user", fail)

    assert client.patch(ana_url, json={"is_admin": False}).status_code == 409
    assert client.delete(ana_url).status_code == 409
