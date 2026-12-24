import sqlite3

import pytest
from fastapi.testclient import TestClient

from app.routers import boards as board_router
from tests.support import BOARD_URL, login


def test_health_and_static_html(client: TestClient) -> None:
    health = client.get("/api/health")
    page = client.get("/")

    assert health.status_code == 200
    assert health.json() == {"status": "ok"}
    assert page.status_code == 200
    assert "text/html" in page.headers["content-type"]
    assert "<h1>Tablero Kanban</h1>" in page.text


@pytest.mark.parametrize(
    ("error", "expected_status"),
    [
        (sqlite3.OperationalError("database is locked"), 503),
        (sqlite3.IntegrityError("constraint failed"), 500),
    ],
)
def test_database_errors_return_explicit_json(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
    error: sqlite3.Error,
    expected_status: int,
) -> None:
    login(client)

    def fail(*args: object) -> None:
        raise error

    monkeypatch.setattr(board_router, "read_board", fail)
    response = client.get(BOARD_URL)

    assert response.status_code == expected_status
    assert set(response.json()) == {"detail"}
    assert "database" not in response.json()["detail"]
