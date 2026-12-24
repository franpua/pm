import pytest
from fastapi.testclient import TestClient

from app.database import MAX_SUBTASKS
from tests.support import BOARD_URL, CHAT_URL, login, mock_chat_output

SUBTASKS_URL = f"{BOARD_URL}/cards/card-1/subtasks"
CARD_TITLE = "Definir los objetivos de la hoja de ruta"


def subtasks(client: TestClient, card_id: str = "card-1") -> list[dict[str, object]]:
    return client.get(BOARD_URL).json()["cards"][card_id]["subtasks"]


def add(client: TestClient, title: str) -> str:
    response = client.post(SUBTASKS_URL, json={"title": title})
    assert response.status_code == 201
    return response.json()["cards"]["card-1"]["subtasks"][-1]["id"]


def activity(client: TestClient) -> list[str]:
    entries = client.get(f"{BOARD_URL}/activity").json()
    return [entry["description"] for entry in entries]


def test_member_adds_completes_reopens_and_deletes_subtasks(
    client: TestClient, ana: TestClient
) -> None:
    client.post(f"{BOARD_URL}/members", json={"username": "ana"})
    first = add(client, "  Reunir datos ")
    second = add(ana, "Redactar")

    done = ana.patch(f"{SUBTASKS_URL}/{first}", json={"done": True})
    assert done.status_code == 200
    assert done.json()["cards"]["card-1"]["subtasks"] == [
        {"id": first, "title": "Reunir datos", "done": True},
        {"id": second, "title": "Redactar", "done": False},
    ]
    client.patch(f"{SUBTASKS_URL}/{first}", json={"done": False})
    assert client.delete(f"{SUBTASKS_URL}/{second}").status_code == 200

    assert subtasks(client) == [{"id": first, "title": "Reunir datos", "done": False}]
    assert subtasks(client, "card-2") == []
    assert activity(client)[:5] == [
        f"eliminó la subtarea «Redactar» de «{CARD_TITLE}»",
        f"reabrió la subtarea «Reunir datos» de «{CARD_TITLE}»",
        f"completó la subtarea «Reunir datos» de «{CARD_TITLE}»",
        f"añadió la subtarea «Redactar» de «{CARD_TITLE}»",
        f"añadió la subtarea «Reunir datos» de «{CARD_TITLE}»",
    ]


def test_subtasks_are_validated_and_isolated(
    client: TestClient, ana: TestClient
) -> None:
    subtask_id = add(client, "Privada")
    own_board = ana.get("/api/boards").json()[0]["id"]

    for title in ("", "  ", "x" * 201):
        assert client.post(SUBTASKS_URL, json={"title": title}).status_code == 422
    assert client.patch(f"{SUBTASKS_URL}/{subtask_id}", json={}).status_code == 422
    # Ni por el tablero ajeno, ni por el propio, ni desde otra tarjeta.
    attempts = [
        (ana, SUBTASKS_URL),
        (ana, f"/api/boards/{own_board}/cards/card-1/subtasks"),
        (client, f"{BOARD_URL}/cards/card-2/subtasks"),
    ]
    for browser, url in attempts:
        item = f"{url}/{subtask_id}"
        assert browser.patch(item, json={"done": True}).status_code == 404
        assert browser.delete(item).status_code == 404
    assert ana.post(SUBTASKS_URL, json={"title": "Ajena"}).status_code == 404
    assert subtasks(client) == [{"id": subtask_id, "title": "Privada", "done": False}]


def test_subtask_limit_also_applies_to_the_chat(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    login(client)
    for number in range(MAX_SUBTASKS - 1):
        add(client, f"Paso {number}")
    action = {"type": "add_subtasks", "card_id": "card-1", "titles": ["A", "B"]}
    mock_chat_output(monkeypatch, {"reply": "Hecho.", "actions": [action]})

    # No cabe entera: no se aplica nada.
    assert client.post(CHAT_URL, json={"message": "Divide"}).status_code == 502
    assert len(subtasks(client)) == MAX_SUBTASKS - 1
    add(client, "Última")
    response = client.post(SUBTASKS_URL, json={"title": "Otra"})
    assert response.status_code == 409
    assert "50 subtareas" in response.json()["detail"]


def test_chat_adds_subtasks(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    login(client)
    actions = [
        {"type": "add_subtasks", "card_id": "card-1", "titles": [" Uno ", "Dos"]},
        {"type": "add_subtasks", "card_id": "card-2", "titles": ["Tres"]},
    ]
    mock_chat_output(monkeypatch, {"reply": "Hecho.", "actions": actions})

    response = client.post(CHAT_URL, json={"message": "Divide la tarea"})

    assert response.status_code == 200
    card = response.json()["board"]["cards"]["card-1"]
    assert [subtask["title"] for subtask in card["subtasks"]] == ["Uno", "Dos"]
    assert activity(client) == [
        "añadió 1 subtarea a «Recopilar opiniones de clientes» con el asistente",
        f"añadió 2 subtareas a «{CARD_TITLE}» con el asistente",
    ]


@pytest.mark.parametrize(
    "changes", [{"card_id": "nada"}, {"titles": []}, {"titles": ["  "]}]
)
def test_chat_rejects_invalid_subtasks(
    client: TestClient, monkeypatch: pytest.MonkeyPatch, changes: dict[str, object]
) -> None:
    login(client)
    action = {"type": "add_subtasks", "card_id": "card-1", "titles": ["A"], **changes}
    mock_chat_output(monkeypatch, {"reply": "Hecho.", "actions": [action]})

    assert client.post(CHAT_URL, json={"message": "Divide"}).status_code == 502
    assert subtasks(client) == []
    assert activity(client) == []


def test_deleting_the_card_deletes_its_subtasks(client: TestClient) -> None:
    login(client)
    subtask_id = add(client, "Paso")
    client.delete(f"{BOARD_URL}/cards/card-1")

    item = f"{SUBTASKS_URL}/{subtask_id}"
    assert client.patch(item, json={"done": True}).status_code == 404
