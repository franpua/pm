from contextlib import closing
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.database import connect
from tests.support import login, mock_chat_output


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


def test_routes_return_404_when_user_has_no_board(
    client: TestClient, database_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    login(client)
    with closing(connect(database_path)) as connection, connection:
        connection.execute("DELETE FROM boards")
    mock_chat_output(monkeypatch, {"reply": "Hola."})

    responses = [
        client.get("/api/board"),
        client.patch("/api/columns/col-backlog", json={"title": "Pendiente"}),
        client.post("/api/columns/col-backlog/cards", json={"title": "Nueva"}),
        client.patch("/api/cards/card-1", json={"title": "Cambio"}),
        client.delete("/api/cards/card-1"),
        client.put(
            "/api/cards/card-1/position",
            json={"column_id": "col-done", "position": 0},
        ),
        client.post("/api/chat", json={"message": "Hola"}),
    ]

    for response in responses:
        assert response.status_code == 404
        assert response.json() == {"detail": "No existe el tablero del usuario."}

