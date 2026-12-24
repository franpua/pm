import pytest
from fastapi.testclient import TestClient

from tests.support import BOARD_URL, login, mock_chat_output, register


def column_ids(board: dict) -> list[str]:
    return [column["id"] for column in board["columns"]]


def test_create_rename_and_delete_boards(client: TestClient) -> None:
    login(client)
    assert client.get("/api/boards").json() == [
        {
            "id": "board-demo",
            "name": "Tablero Kanban",
            "card_count": 8,
            "done_count": 2,
            "owner": "usuario",
            "is_owner": True,
        }
    ]

    created = client.post("/api/boards", json={"name": "  Lanzamiento  "})
    assert created.status_code == 201
    board = created.json()
    assert board["name"] == "Lanzamiento"
    assert len(board["columns"]) == 5
    assert board["cards"] == {}
    board_url = f"/api/boards/{board['id']}"

    # Los cambios de un tablero no afectan al otro.
    client.post(
        f"{board_url}/columns/{board['columns'][-1]['id']}/cards",
        json={"title": "Terminada"},
    )
    summaries = client.get("/api/boards").json()
    assert [(b["name"], b["card_count"], b["done_count"]) for b in summaries] == [
        ("Lanzamiento", 1, 1),
        ("Tablero Kanban", 8, 2),
    ]

    assert (
        client.patch(board_url, json={"name": "Versión 2"}).json()["name"]
        == "Versión 2"
    )
    assert client.patch(board_url, json={"name": "  "}).status_code == 422
    assert client.post("/api/boards", json={"name": "  "}).status_code == 422

    assert client.delete(board_url).status_code == 204
    assert client.get(board_url).status_code == 404
    assert client.delete(BOARD_URL).status_code == 204
    assert client.get("/api/boards").json() == []


def test_boards_of_other_users_are_not_accessible(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    register(client, "ana")
    own_board = client.get("/api/boards").json()[0]["id"]
    own_url = f"/api/boards/{own_board}"
    own_column = client.get(own_url).json()["columns"][0]["id"]
    mock_chat_output(monkeypatch, {"reply": "Hola."})
    position = {"column_id": "col-done", "position": 0}

    responses = [
        client.get(BOARD_URL),
        client.patch(BOARD_URL, json={"name": "Mío"}),
        client.delete(BOARD_URL),
        client.post(f"{BOARD_URL}/columns", json={"title": "Nueva"}),
        client.patch(f"{BOARD_URL}/columns/col-done", json={"title": "Nueva"}),
        client.put(f"{BOARD_URL}/columns/col-done/position", json={"position": 0}),
        client.delete(f"{BOARD_URL}/columns/col-done"),
        client.post(f"{BOARD_URL}/columns/col-done/cards", json={"title": "Nueva"}),
        client.patch(f"{BOARD_URL}/cards/card-1", json={"title": "Nueva"}),
        client.put(f"{BOARD_URL}/cards/card-1/position", json=position),
        client.delete(f"{BOARD_URL}/cards/card-1"),
        client.post(f"{BOARD_URL}/chat", json={"message": "Hola"}),
        # Elementos ajenos a través del tablero propio.
        client.patch(f"{own_url}/columns/col-done", json={"title": "Nueva"}),
        client.delete(f"{own_url}/columns/col-done"),
        client.put(f"{own_url}/columns/col-done/position", json={"position": 0}),
        client.post(f"{own_url}/columns/col-done/cards", json={"title": "Nueva"}),
        client.patch(f"{own_url}/cards/card-1", json={"title": "Nueva"}),
        client.delete(f"{own_url}/cards/card-1"),
        client.put(
            f"{own_url}/cards/card-1/position",
            json={"column_id": own_column, "position": 0},
        ),
    ]
    assert [response.status_code for response in responses] == [404] * len(responses)

    login(client)
    board = client.get(BOARD_URL).json()
    assert (len(board["columns"]), len(board["cards"])) == (5, 8)
    assert client.get(own_url).status_code == 404


def test_rename_column_validates_name_and_ownership(client: TestClient) -> None:
    login(client)
    column_url = f"{BOARD_URL}/columns/col-backlog"

    updated = client.patch(column_url, json={"title": "  Prioridades  "})

    assert updated.status_code == 200
    assert updated.json()["columns"][0]["title"] == "Prioridades"
    assert client.patch(column_url, json={"title": "   "}).status_code == 422
    assert (
        client.patch(
            f"{BOARD_URL}/columns/unknown-column", json={"title": "No existe"}
        ).status_code
        == 404
    )


def test_add_move_and_delete_columns(client: TestClient) -> None:
    login(client)
    created = client.post(f"{BOARD_URL}/columns", json={"title": " Bloqueado "})
    assert created.status_code == 201
    assert created.json()["columns"][-1]["title"] == "Bloqueado"
    new_id = column_ids(created.json())[-1]
    new_url = f"{BOARD_URL}/columns/{new_id}"
    assert client.post(f"{BOARD_URL}/columns", json={"title": " "}).status_code == 422

    moved = client.put(f"{new_url}/position", json={"position": 1})
    assert column_ids(moved.json()) == [
        "col-backlog",
        new_id,
        "col-discovery",
        "col-progress",
        "col-review",
        "col-done",
    ]
    assert client.put(f"{new_url}/position", json={"position": 6}).status_code == 422
    assert (
        client.put(
            f"{BOARD_URL}/columns/unknown/position", json={"position": 0}
        ).status_code
        == 404
    )

    with_cards = client.delete(f"{BOARD_URL}/columns/col-backlog")
    assert with_cards.status_code == 409
    assert "tarjetas" in with_cards.json()["detail"]

    deleted = client.delete(new_url)
    assert new_id not in column_ids(deleted.json())
    assert client.delete(new_url).status_code == 404
    # Las posiciones quedan contiguas: se puede volver a añadir al final.
    assert (
        client.post(f"{BOARD_URL}/columns", json={"title": "Otra"}).status_code == 201
    )


def test_last_column_cannot_be_deleted(client: TestClient) -> None:
    login(client)
    board = client.post("/api/boards", json={"name": "Mínimo"}).json()
    board_url = f"/api/boards/{board['id']}"
    first, *others = column_ids(board)
    for column_id in others:
        assert client.delete(f"{board_url}/columns/{column_id}").status_code == 200

    response = client.delete(f"{board_url}/columns/{first}")

    assert response.status_code == 409
    assert (
        response.json()["detail"] == "El tablero debe conservar al menos una columna."
    )
