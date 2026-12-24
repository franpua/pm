from contextlib import closing
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.database import connect
from tests.support import BOARD_URL, CHAT_URL, login, mock_chat_output


def test_create_edit_and_delete_card(client: TestClient) -> None:
    login(client)

    created = client.post(
        f"{BOARD_URL}/columns/col-backlog/cards",
        json={"title": "  Nueva tarea  ", "details": "  Descripción  "},
    )
    assert created.status_code == 201
    board = created.json()
    card_id = board["columns"][0]["cardIds"][-1]
    assert board["cards"][card_id] == {
        "id": card_id,
        "title": "Nueva tarea",
        "details": "Descripción",
        "priority": "medium",
        "due_date": None,
        "assignee_id": None,
        "labels": [],
        "comment_count": 0,
        "subtasks": [],
    }
    assert (
        client.post(
            f"{BOARD_URL}/columns/unknown-column/cards", json={"title": "No existe"}
        ).status_code
        == 404
    )

    edited = client.patch(
        f"{BOARD_URL}/cards/{card_id}",
        json={"title": "Tarea editada", "details": "Notas actualizadas"},
    )
    assert edited.status_code == 200
    assert edited.json()["cards"][card_id]["title"] == "Tarea editada"
    assert edited.json()["cards"][card_id]["details"] == "Notas actualizadas"
    assert client.patch(f"{BOARD_URL}/cards/{card_id}", json={}).status_code == 422
    assert (
        client.patch(f"{BOARD_URL}/cards/{card_id}", json={"title": " "}).status_code
        == 422
    )
    assert (
        client.patch(f"{BOARD_URL}/cards/{card_id}", json={"title": None}).status_code
        == 422
    )
    assert (
        client.patch(
            f"{BOARD_URL}/cards/{card_id}", json={"unexpected": "field"}
        ).status_code
        == 422
    )

    deleted = client.delete(f"{BOARD_URL}/cards/{card_id}")
    assert deleted.status_code == 200
    assert card_id not in deleted.json()["cards"]
    assert deleted.json()["columns"][0]["cardIds"] == ["card-1", "card-2"]
    assert client.delete(f"{BOARD_URL}/cards/{card_id}").status_code == 404


def test_move_card_reorders_within_and_between_columns(client: TestClient) -> None:
    login(client)

    reordered = client.put(
        f"{BOARD_URL}/cards/card-1/position",
        json={"column_id": "col-backlog", "position": 1},
    )
    assert reordered.status_code == 200
    assert reordered.json()["columns"][0]["cardIds"] == ["card-2", "card-1"]

    moved = client.put(
        f"{BOARD_URL}/cards/card-1/position",
        json={"column_id": "col-review", "position": 1},
    )
    assert moved.status_code == 200
    columns = {column["id"]: column for column in moved.json()["columns"]}
    assert columns["col-backlog"]["cardIds"] == ["card-2"]
    assert columns["col-review"]["cardIds"] == ["card-6", "card-1"]

    invalid_position = client.put(
        f"{BOARD_URL}/cards/card-1/position",
        json={"column_id": "col-review", "position": 4},
    )
    assert invalid_position.status_code == 422
    assert (
        client.put(
            f"{BOARD_URL}/cards/card-1/position",
            json={"column_id": "unknown-column", "position": 0},
        ).status_code
        == 404
    )


def test_routes_return_404_when_board_does_not_exist(
    client: TestClient, database_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    login(client)
    with closing(connect(database_path)) as connection, connection:
        connection.execute("DELETE FROM boards")
    mock_chat_output(monkeypatch, {"reply": "Hola."})

    responses = [
        client.get(BOARD_URL),
        client.patch(f"{BOARD_URL}/columns/col-backlog", json={"title": "Pendiente"}),
        client.post(f"{BOARD_URL}/columns/col-backlog/cards", json={"title": "Nueva"}),
        client.patch(f"{BOARD_URL}/cards/card-1", json={"title": "Cambio"}),
        client.delete(f"{BOARD_URL}/cards/card-1"),
        client.put(
            f"{BOARD_URL}/cards/card-1/position",
            json={"column_id": "col-done", "position": 0},
        ),
        client.post(CHAT_URL, json={"message": "Hola"}),
    ]

    for response in responses:
        assert response.status_code == 404
        assert response.json() == {"detail": "No existe el tablero."}


def test_card_priority_and_due_date(client: TestClient) -> None:
    login(client)
    created = client.post(
        f"{BOARD_URL}/columns/col-backlog/cards",
        json={"title": "Urgente", "priority": "high", "due_date": "2027-01-31"},
    ).json()
    card_id = created["columns"][0]["cardIds"][-1]
    card_url = f"{BOARD_URL}/cards/{card_id}"
    assert created["cards"][card_id]["priority"] == "high"
    assert created["cards"][card_id]["due_date"] == "2027-01-31"

    edited = client.patch(card_url, json={"priority": "low"}).json()["cards"][card_id]
    assert (edited["priority"], edited["due_date"]) == ("low", "2027-01-31")

    # null quita la fecha; en el resto de campos no se admite.
    cleared = client.patch(card_url, json={"due_date": None}).json()["cards"][card_id]
    assert cleared["due_date"] is None
    assert client.patch(card_url, json={"priority": None}).status_code == 422
    assert client.patch(card_url, json={"priority": "urgente"}).status_code == 422
    assert client.patch(card_url, json={"due_date": "2027-02-30"}).status_code == 422
