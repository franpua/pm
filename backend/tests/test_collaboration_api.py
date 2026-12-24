"""Etiquetas, comentarios e historial de actividad."""

import re

import pytest
from fastapi.testclient import TestClient

from app.database import ACTIVITY_LIMIT, connect, record_activity
from tests.support import BOARD_URL, CHAT_URL, mock_chat_output

CARD_URL = f"{BOARD_URL}/cards/card-1"
COMMENTS_URL = f"{CARD_URL}/comments"
CARD_TITLE = "Definir los objetivos de la hoja de ruta"


@pytest.fixture
def shared(client: TestClient, ana: TestClient) -> TestClient:
    """``ana`` con acceso al tablero de demostración."""
    response = client.post(f"{BOARD_URL}/members", json={"username": "ana"})
    assert response.status_code == 201
    return ana


def activity(client: TestClient) -> list[tuple[str | None, str]]:
    """Historial como (autor, descripción), el más reciente primero."""
    response = client.get(f"{BOARD_URL}/activity")
    assert response.status_code == 200
    return [(entry["author"], entry["description"]) for entry in response.json()]


def test_labels_are_normalized_replaced_and_cleared(
    client: TestClient, ana: TestClient
) -> None:
    created = client.post(
        f"{BOARD_URL}/columns/col-backlog/cards",
        json={"title": "Nueva", "labels": [" Web ", "API", "web"]},
    ).json()
    new_id = created["columns"][0]["cardIds"][-1]
    assert created["cards"][new_id]["labels"] == ["api", "web"]
    assert created["cards"]["card-1"]["labels"] == []

    url = f"{BOARD_URL}/cards/{new_id}"
    kept = client.patch(url, json={"title": "Otra"}).json()["cards"][new_id]
    assert (kept["title"], kept["labels"]) == ("Otra", ["api", "web"])
    replaced = client.patch(url, json={"labels": ["diseño"]}).json()
    assert replaced["cards"][new_id]["labels"] == ["diseño"]
    cleared = client.patch(url, json={"labels": []}).json()
    assert cleared["cards"][new_id]["labels"] == []


@pytest.mark.parametrize(
    "labels", [None, [""], ["a,b"], ["x" * 31], [f"e{n}" for n in range(11)]]
)
def test_invalid_labels_are_rejected(
    client: TestClient, ana: TestClient, labels: object
) -> None:
    response = client.patch(CARD_URL, json={"labels": labels})

    assert response.status_code == 422
    assert client.get(BOARD_URL).json()["cards"]["card-1"]["labels"] == []


def test_labels_cannot_be_changed_from_another_board(
    client: TestClient, ana: TestClient
) -> None:
    own_board = ana.get("/api/boards").json()[0]["id"]

    response = ana.patch(
        f"/api/boards/{own_board}/cards/card-1", json={"labels": ["ajena"]}
    )

    assert response.status_code == 404
    assert client.get(BOARD_URL).json()["cards"]["card-1"]["labels"] == []


def test_people_with_access_comment_on_a_card(
    client: TestClient, shared: TestClient
) -> None:
    assert client.get(COMMENTS_URL).json() == []

    client.post(COMMENTS_URL, json={"body": "  Primera nota  "})
    board = shared.post(COMMENTS_URL, json={"body": "Respuesta"}).json()

    assert board["cards"]["card-1"]["comment_count"] == 2
    assert board["cards"]["card-2"]["comment_count"] == 0
    comments = client.get(COMMENTS_URL).json()
    assert [(comment["author"], comment["body"]) for comment in comments] == [
        ("usuario", "Primera nota"),
        ("ana", "Respuesta"),
    ]
    assert re.fullmatch(r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ", comments[0]["created_at"])


def test_comments_are_validated_and_isolated(
    client: TestClient, ana: TestClient
) -> None:
    client.post(COMMENTS_URL, json={"body": "Privado"})
    comment_id = client.get(COMMENTS_URL).json()[0]["id"]
    own_board = ana.get("/api/boards").json()[0]["id"]

    for body in ("", "   ", "x" * 2001):
        assert client.post(COMMENTS_URL, json={"body": body}).status_code == 422
    # Ni por el tablero ajeno ni usando el propio con la tarjeta ajena.
    for board_url in (BOARD_URL, f"/api/boards/{own_board}"):
        url = f"{board_url}/cards/card-1/comments"
        assert ana.get(url).status_code == 404
        assert ana.post(url, json={"body": "Hola"}).status_code == 404
        assert ana.delete(f"{url}/{comment_id}").status_code == 404
    assert ana.get(f"{BOARD_URL}/activity").status_code == 404
    # El comentario debe ser de la tarjeta de la ruta.
    other_card = f"{BOARD_URL}/cards/card-2/comments/{comment_id}"
    assert client.delete(other_card).status_code == 404
    assert len(client.get(COMMENTS_URL).json()) == 1


def test_author_or_board_owner_deletes_comments(
    client: TestClient, shared: TestClient
) -> None:
    for browser, body in ((client, "De usuario"), (shared, "Uno"), (shared, "Dos")):
        browser.post(COMMENTS_URL, json={"body": body})
    ids = [comment["id"] for comment in client.get(COMMENTS_URL).json()]

    assert shared.delete(f"{COMMENTS_URL}/{ids[0]}").status_code == 403
    assert shared.delete(f"{COMMENTS_URL}/{ids[1]}").status_code == 200
    board = client.delete(f"{COMMENTS_URL}/{ids[2]}").json()

    assert board["cards"]["card-1"]["comment_count"] == 1
    assert [comment["id"] for comment in client.get(COMMENTS_URL).json()] == [ids[0]]


def test_comments_and_activity_survive_their_author(
    client: TestClient, shared: TestClient
) -> None:
    shared.post(COMMENTS_URL, json={"body": "Me voy"})
    ana_id = shared.get("/api/auth/me").json()["id"]

    assert client.delete(f"/api/users/{ana_id}").status_code == 200

    comment = client.get(COMMENTS_URL).json()[0]
    assert (comment["author_id"], comment["author"]) == (None, None)
    assert comment["body"] == "Me voy"
    assert activity(client)[0] == (None, f"comentó en «{CARD_TITLE}»")


def test_deleting_a_card_deletes_its_labels_and_comments(
    client: TestClient, ana: TestClient
) -> None:
    client.patch(CARD_URL, json={"labels": ["web"]})
    client.post(COMMENTS_URL, json={"body": "Nota"})

    client.delete(CARD_URL)

    connection = connect(client.app.state.database_path)
    for table in ("card_labels", "comments"):
        query = f"SELECT COUNT(*) FROM {table}"  # noqa: S608 - nombres fijos
        assert connection.execute(query).fetchone()[0] == 0
    connection.close()


def test_activity_records_who_changed_what(
    client: TestClient, shared: TestClient
) -> None:
    created = shared.post(
        f"{BOARD_URL}/columns/col-review/cards", json={"title": "Tarea {0}"}
    ).json()
    card_url = f"{BOARD_URL}/cards/{created['columns'][3]['cardIds'][-1]}"
    shared.patch(card_url, json={"title": "Tarea"})
    shared.patch(card_url, json={"labels": ["x"], "details": "D", "priority": "low"})
    shared.put(f"{card_url}/position", json={"column_id": "col-done", "position": 0})
    # Reordenar dentro de la columna no es un cambio que contar.
    shared.put(f"{card_url}/position", json={"column_id": "col-done", "position": 1})
    shared.post(f"{card_url}/comments", json={"body": "Nota"})
    comment_id = shared.get(f"{card_url}/comments").json()[0]["id"]
    client.delete(f"{card_url}/comments/{comment_id}")
    client.delete(card_url)

    assert activity(client) == [
        ("usuario", "eliminó la tarjeta «Tarea»"),
        ("usuario", "eliminó un comentario en «Tarea»"),
        ("ana", "comentó en «Tarea»"),
        ("ana", "movió «Tarea» a «Hecho»"),
        ("ana", "cambió los detalles, la prioridad y las etiquetas de «Tarea»"),
        ("ana", "cambió el título de «Tarea»"),
        ("ana", "creó la tarjeta «Tarea {0}» en «Revisión»"),
        ("usuario", "compartió el tablero con ana"),
    ]
    assert activity(shared) == activity(client)


def test_activity_records_board_and_column_changes(
    client: TestClient, shared: TestClient
) -> None:
    columns_url = f"{BOARD_URL}/columns"
    client.patch(BOARD_URL, json={"name": "Web"})
    column = client.post(columns_url, json={"title": "QA"}).json()["columns"][-1]
    column_url = f"{columns_url}/{column['id']}"
    client.patch(column_url, json={"title": "Pruebas"})
    client.put(f"{column_url}/position", json={"position": 0})
    client.delete(column_url)
    ana_id = shared.get("/api/auth/me").json()["id"]
    shared.delete(f"{BOARD_URL}/members/{ana_id}")
    client.post(f"{BOARD_URL}/members", json={"username": "ANA"})
    client.delete(f"{BOARD_URL}/members/{ana_id}")

    assert activity(client) == [
        ("usuario", "retiró el acceso a ana"),
        ("usuario", "compartió el tablero con ana"),
        ("ana", "abandonó el tablero"),
        ("usuario", "eliminó la columna «Pruebas»"),
        ("usuario", "movió la columna «Pruebas»"),
        ("usuario", "cambió el nombre de la columna «QA» a «Pruebas»"),
        ("usuario", "añadió la columna «QA»"),
        ("usuario", "cambió el nombre del tablero a «Web»"),
        ("usuario", "compartió el tablero con ana"),
    ]


def test_failed_changes_are_not_recorded(client: TestClient, ana: TestClient) -> None:
    responses = [
        client.patch(f"{BOARD_URL}/cards/nada", json={"title": "X"}),
        client.patch(CARD_URL, json={"assignee_id": "nadie"}),
        client.delete(f"{BOARD_URL}/cards/nada"),
        client.put(
            f"{CARD_URL}/position", json={"column_id": "col-done", "position": 9}
        ),
        client.delete(f"{BOARD_URL}/columns/col-backlog"),
    ]

    assert [response.status_code for response in responses] == [404, 422, 404, 422, 409]
    assert activity(client) == []


def test_new_board_starts_its_own_activity(client: TestClient, ana: TestClient) -> None:
    board_id = ana.post("/api/boards", json={"name": "Otro"}).json()["id"]

    entries = ana.get(f"/api/boards/{board_id}/activity").json()

    assert [(entry["author"], entry["description"]) for entry in entries] == [
        ("ana", "creó el tablero")
    ]


def test_activity_returns_only_the_latest_entries(
    client: TestClient, ana: TestClient
) -> None:
    connection = connect(client.app.state.database_path)
    with connection:
        for number in range(ACTIVITY_LIMIT + 5):
            record_activity(connection, "board-demo", "demo-user", f"cambio {number}")
    connection.close()

    entries = activity(client)

    assert len(entries) == ACTIVITY_LIMIT
    assert entries[0] == ("usuario", f"cambio {ACTIVITY_LIMIT + 4}")


def test_chat_changes_labels_and_is_recorded(
    client: TestClient, shared: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    client.patch(CARD_URL, json={"labels": ["web"]})
    client.post(COMMENTS_URL, json={"body": "Texto reservado"})
    captured: dict[str, object] = {}
    mock_chat_output(
        monkeypatch,
        {
            "reply": "Hecho.",
            "actions": [
                {
                    "type": "create_card",
                    "column_id": "col-review",
                    "title": "Nueva",
                    "labels": ["API"],
                },
                # [] es "sin cambios", como null.
                {
                    "type": "edit_card",
                    "card_id": "card-1",
                    "priority": "high",
                    "labels": [],
                },
                {"type": "edit_card", "card_id": "card-2", "labels": ["Datos"]},
                {"type": "move_card", "card_id": "card-2", "column_id": "col-done"},
                {
                    "type": "move_card",
                    "card_id": "card-2",
                    "column_id": "col-done",
                    "position": 0,
                },
            ],
        },
        captured,
    )

    response = shared.post(CHAT_URL, json={"message": "Organiza"})

    assert response.status_code == 200
    board = response.json()["board"]
    new_id = board["columns"][3]["cardIds"][-1]
    assert board["cards"][new_id]["labels"] == ["api"]
    assert board["cards"]["card-1"]["labels"] == ["web"]
    assert board["cards"]["card-2"]["labels"] == ["datos"]
    assert activity(client)[:4] == [
        (
            "ana",
            "movió «Recopilar opiniones de clientes» a «Hecho» con el asistente",
        ),
        (
            "ana",
            "cambió las etiquetas de «Recopilar opiniones de clientes» "
            "con el asistente",
        ),
        ("ana", f"cambió la prioridad de «{CARD_TITLE}» con el asistente"),
        ("ana", "creó la tarjeta «Nueva» en «Revisión» con el asistente"),
    ]
    # El texto de los comentarios no sale hacia OpenRouter.
    assert "Texto reservado" not in str(captured)


def test_rejected_chat_actions_leave_no_activity(
    client: TestClient, ana: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    mock_chat_output(
        monkeypatch,
        {
            "reply": "Hecho.",
            "actions": [
                {"type": "edit_card", "card_id": "card-1", "title": "Cambiada"},
                {"type": "move_card", "card_id": "nada", "column_id": "col-done"},
            ],
        },
    )

    assert client.post(CHAT_URL, json={"message": "Hazlo"}).status_code == 502
    assert activity(client) == []
