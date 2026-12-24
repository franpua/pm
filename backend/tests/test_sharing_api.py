"""Tableros compartidos y responsables de tarjetas."""

import pytest
from fastapi.testclient import TestClient

from tests.support import BOARD_URL, mock_chat_output, register

MEMBERS_URL = f"{BOARD_URL}/members"


def user_id(browser: TestClient) -> str:
    return browser.get("/api/auth/me").json()["id"]


def test_owner_shares_board_and_member_can_work_on_it(
    client: TestClient, ana: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    assert ana.get(BOARD_URL).status_code == 404

    shared = client.post(MEMBERS_URL, json={"username": " ANA "})

    assert shared.status_code == 201
    assert [member["username"] for member in shared.json()["members"]] == [
        "usuario",
        "ana",
    ]
    assert ana.get(BOARD_URL).json() == shared.json()
    summaries = {board["name"]: board for board in ana.get("/api/boards").json()}
    assert summaries["Tablero Kanban"]["owner"] == "usuario"
    assert summaries["Tablero Kanban"]["is_owner"] is False
    assert summaries["Tablero Kanban"]["card_count"] == 8
    assert summaries["Mi tablero"]["is_owner"] is True

    renamed = ana.patch(f"{BOARD_URL}/cards/card-1", json={"title": "De Ana"})
    assert renamed.status_code == 200
    assert ana.post(f"{BOARD_URL}/columns", json={"title": "QA"}).status_code == 201
    mock_chat_output(monkeypatch, {"reply": "Hola."})
    assert ana.post(f"{BOARD_URL}/chat", json={"message": "Hola"}).status_code == 200
    assert client.get(BOARD_URL).json()["cards"]["card-1"]["title"] == "De Ana"


def test_sharing_validates_the_user(client: TestClient, ana: TestClient) -> None:
    assert client.post(MEMBERS_URL, json={"username": "nadie"}).status_code == 404
    assert client.post(MEMBERS_URL, json={"username": "usuario"}).status_code == 409
    assert client.post(MEMBERS_URL, json={"username": "ana"}).status_code == 201
    assert client.post(MEMBERS_URL, json={"username": "ana"}).status_code == 409


def test_members_cannot_manage_the_board(client: TestClient, ana: TestClient) -> None:
    eva = TestClient(client.app)
    register(eva, "eva")
    for username in ("ana", "eva"):
        client.post(MEMBERS_URL, json={"username": username})

    responses = [
        ana.patch(BOARD_URL, json={"name": "De Ana"}),
        ana.delete(BOARD_URL),
        ana.post(MEMBERS_URL, json={"username": "eva"}),
        ana.delete(f"{MEMBERS_URL}/{user_id(eva)}"),
        ana.delete(f"{MEMBERS_URL}/demo-user"),
    ]

    assert [response.status_code for response in responses] == [403] * 5
    assert eva.get(BOARD_URL).status_code == 200
    # El propietario no se puede retirar a sí mismo.
    assert client.delete(f"{MEMBERS_URL}/demo-user").status_code == 404


@pytest.mark.parametrize("leaves", [True, False])
def test_removing_a_member_revokes_access_and_unassigns_cards(
    client: TestClient, ana: TestClient, leaves: bool
) -> None:
    client.post(MEMBERS_URL, json={"username": "ana"})
    ana_id = user_id(ana)
    client.patch(f"{BOARD_URL}/cards/card-1", json={"assignee_id": ana_id})
    client.patch(f"{BOARD_URL}/cards/card-2", json={"assignee_id": "demo-user"})

    response = (ana if leaves else client).delete(f"{MEMBERS_URL}/{ana_id}")

    assert response.status_code == 204
    assert ana.get(BOARD_URL).status_code == 404
    board = client.get(BOARD_URL).json()
    assert [member["username"] for member in board["members"]] == ["usuario"]
    assert board["cards"]["card-1"]["assignee_id"] is None
    assert board["cards"]["card-2"]["assignee_id"] == "demo-user"


def test_assignee_must_have_access_and_can_be_cleared(
    client: TestClient, ana: TestClient
) -> None:
    ana_id = user_id(ana)
    card_url = f"{BOARD_URL}/cards/card-1"
    cards_url = f"{BOARD_URL}/columns/col-backlog/cards"
    new_card = {"title": "Nueva", "assignee_id": ana_id}
    assert client.patch(card_url, json={"assignee_id": ana_id}).status_code == 422
    assert client.post(cards_url, json=new_card).status_code == 422
    assert len(client.get(BOARD_URL).json()["cards"]) == 8

    client.post(MEMBERS_URL, json={"username": "ana"})
    created = client.post(cards_url, json=new_card).json()
    new_id = created["columns"][0]["cardIds"][-1]
    assert created["cards"][new_id]["assignee_id"] == ana_id
    cleared = client.patch(
        f"{BOARD_URL}/cards/{new_id}", json={"assignee_id": None}
    ).json()
    assert cleared["cards"][new_id]["assignee_id"] is None


def test_deleting_a_member_account_keeps_the_board(
    client: TestClient, ana: TestClient
) -> None:
    client.post(MEMBERS_URL, json={"username": "ana"})
    ana_id = user_id(ana)
    client.patch(f"{BOARD_URL}/cards/card-1", json={"assignee_id": ana_id})

    assert client.delete(f"/api/users/{ana_id}").status_code == 200

    board = client.get(BOARD_URL).json()
    assert [member["username"] for member in board["members"]] == ["usuario"]
    assert board["cards"]["card-1"]["assignee_id"] is None
