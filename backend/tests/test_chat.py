import asyncio
import json
from collections.abc import Callable
from contextlib import closing
from datetime import date

import httpx
import pytest
from fastapi.testclient import TestClient

from app.ai import actions as actions_module
from app.ai import openrouter
from app.database import connect
from app.routers import chat as chat_router
from app.routers import dependencies as dependencies_module
from tests.support import BOARD_URL, CHAT_URL, login, mock_chat_output, mock_openrouter


def test_chat_requires_authentication(client: TestClient) -> None:
    assert client.post(CHAT_URL, json={"message": "Crea una tarea"}).status_code == 401


def test_chat_sends_history_and_current_board_and_persists_actions(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    login(client)
    original_board = client.get(BOARD_URL).json()
    request_payload: dict[str, object] = {}
    mock_chat_output(
        monkeypatch,
        {
            "reply": "He actualizado y organizado las tareas.",
            "actions": [
                {
                    "type": "edit_card",
                    "card_id": "card-1",
                    "title": "Objetivos actualizados",
                    "details": "Ajustados para el trimestre.",
                },
                {
                    "type": "move_card",
                    "card_id": "card-2",
                    "column_id": "col-progress",
                    "position": 0,
                },
                {
                    "type": "create_card",
                    "column_id": "col-backlog",
                    "title": "Nueva tarea",
                    "details": "Creada desde el chat.",
                },
            ],
        },
        request_payload,
    )

    response = client.post(
        CHAT_URL,
        json={
            "message": "Actualiza los objetivos y mueve opiniones a En curso.",
            "history": [
                {"role": "user", "content": "Estamos planificando el trimestre."},
                {"role": "assistant", "content": "Entendido."},
            ],
        },
    )

    assert response.status_code == 200
    result = response.json()
    assert result["reply"] == "He actualizado y organizado las tareas."
    assert result["board"]["cards"]["card-1"] == {
        "id": "card-1",
        "title": "Objetivos actualizados",
        "details": "Ajustados para el trimestre.",
        "priority": "medium",
        "due_date": None,
        "assignee_id": None,
        "labels": [],
        "comment_count": 0,
        "subtasks": [],
    }
    assert result["board"]["columns"][0]["cardIds"][-1] not in original_board["cards"]
    columns = {column["id"]: column for column in result["board"]["columns"]}
    assert columns["col-backlog"]["cardIds"][0] == "card-1"
    assert columns["col-progress"]["cardIds"] == ["card-2", "card-4", "card-5"]
    assert len(result["board"]["cards"]) == len(original_board["cards"]) + 1
    assert client.get(BOARD_URL).json() == result["board"]

    messages = request_payload["messages"]
    assert request_payload["model"] == openrouter.OPENROUTER_MODEL
    assert request_payload["response_format"] == {"type": "json_object"}
    assert messages[0]["role"] == "system"
    assert messages[1:] == [
        {
            "role": "user",
            "content": "Estamos planificando el trimestre.",
        },
        {"role": "assistant", "content": "Entendido."},
        {
            "role": "user",
            "content": json.dumps(
                {
                    "message": "Actualiza los objetivos y mueve opiniones a En curso.",
                    "today": date.today().isoformat(),
                    "board": original_board,
                },
                ensure_ascii=False,
                separators=(",", ":"),
            ),
        },
    ]


def test_chat_without_actions_returns_unchanged_board(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    login(client)
    board = client.get(BOARD_URL).json()
    mock_chat_output(monkeypatch, {"reply": "No hace falta cambiar el tablero."})

    response = client.post(CHAT_URL, json={"message": "¿Qué tareas hay?"})

    assert response.status_code == 200
    assert response.json() == {
        "reply": "No hace falta cambiar el tablero.",
        "board": board,
    }
    assert client.get(BOARD_URL).json() == board


def test_chat_accepts_longest_reply_in_next_history(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    login(client)
    long_reply = "a" * 4000
    mock_chat_output(monkeypatch, {"reply": long_reply})
    first = client.post(CHAT_URL, json={"message": "Resume el tablero."})
    assert first.status_code == 200

    second = client.post(
        CHAT_URL,
        json={
            "message": "Gracias.",
            "history": [
                {"role": "user", "content": "Resume el tablero."},
                {"role": "assistant", "content": first.json()["reply"]},
            ],
        },
    )

    assert second.status_code == 200


@pytest.mark.parametrize(
    "invalid_action",
    [
        {"type": "edit_card", "card_id": "missing-card", "title": "Cambio"},
        {
            "type": "create_card",
            "column_id": "missing-column",
            "title": "Nueva tarjeta",
        },
        {
            "type": "move_card",
            "card_id": "card-1",
            "column_id": "col-done",
            "position": 99,
        },
        {"type": "delete_card", "card_id": "card-1"},
    ],
)
def test_chat_rejects_invalid_actions_without_partial_changes(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
    invalid_action: dict[str, object],
) -> None:
    login(client)
    original_board = client.get(BOARD_URL).json()
    mock_chat_output(
        monkeypatch,
        {
            "reply": "Intenté modificar el tablero.",
            "actions": [
                {
                    "type": "create_card",
                    "column_id": "col-backlog",
                    "title": "No debe guardarse",
                },
                invalid_action,
            ],
        },
    )

    response = client.post(CHAT_URL, json={"message": "Cambia el tablero."})

    assert response.status_code == 502
    assert client.get(BOARD_URL).json() == original_board


def test_chat_rejects_malformed_model_output(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    login(client)
    original_board = client.get(BOARD_URL).json()
    mock_chat_output(
        monkeypatch,
        {
            "reply": "Cambio no permitido.",
            "actions": [
                {
                    "type": "edit_card",
                    "card_id": "card-1",
                    "title": "Cambio",
                    "execute": "acción arbitraria",
                }
            ],
        },
    )

    response = client.post(CHAT_URL, json={"message": "Actualiza una tarjeta."})

    assert response.status_code == 502
    assert client.get(BOARD_URL).json() == original_board


def test_chat_reports_missing_key_and_provider_errors(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    login(client)
    monkeypatch.delenv("OPENROUTER_API_KEY", raising=False)

    missing_key = client.post(CHAT_URL, json={"message": "Hola"})
    assert missing_key.status_code == 503

    def provider_error(request: httpx.Request) -> httpx.Response:
        return httpx.Response(429, json={"error": {"message": "private provider info"}})

    mock_openrouter(monkeypatch, provider_error)
    provider_response = client.post(CHAT_URL, json={"message": "Hola"})

    assert provider_response.status_code == 502
    assert "private provider info" not in provider_response.text


def test_chat_rejects_invalid_json_from_model(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200, json={"choices": [{"message": {"content": "no es JSON"}}]}
        )

    mock_openrouter(monkeypatch, handler)
    login(client)

    response = client.post(CHAT_URL, json={"message": "Hola"})

    assert response.status_code == 502


def test_chat_reports_connection_error(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("network unavailable", request=request)

    mock_openrouter(monkeypatch, handler)
    login(client)

    response = client.post(CHAT_URL, json={"message": "Hola"})

    assert response.status_code == 502
    assert response.json() == {
        "detail": "La IA devolvió una respuesta no válida o no disponible."
    }


def test_chat_move_that_fails_on_apply_returns_502_without_changes(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    login(client)
    board = client.get(BOARD_URL).json()
    mock_chat_output(
        monkeypatch,
        {
            "reply": "Hecho.",
            "actions": [
                {
                    "type": "create_card",
                    "column_id": "col-backlog",
                    "title": "No debe guardarse",
                },
                {"type": "move_card", "card_id": "card-1", "column_id": "col-done"},
            ],
        },
    )

    def fail(*args: object) -> None:
        raise ValueError("La posición está fuera del rango de la columna.")

    monkeypatch.setattr(actions_module, "reorder_card", fail)
    response = client.post(CHAT_URL, json={"message": "Mueve la tarjeta"})

    assert response.status_code == 502
    assert response.json() == {
        "detail": "La IA propuso un movimiento que no se puede aplicar."
    }
    assert client.get(BOARD_URL).json() == board


def test_chat_runs_database_calls_outside_the_event_loop(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    login(client)
    mock_chat_output(monkeypatch, {"reply": "Sin cambios.", "actions": []})
    calls_in_event_loop: dict[str, bool] = {}

    def record(name: str, function: Callable[..., object]) -> Callable[..., object]:
        def wrapper(*args: object) -> object:
            try:
                asyncio.get_running_loop()
                calls_in_event_loop[name] = True
            except RuntimeError:
                calls_in_event_loop[name] = False
            return function(*args)

        return wrapper

    for module, name in [
        (dependencies_module, "board_role"),
        (chat_router, "read_board"),
        (chat_router, "apply_chat_actions"),
    ]:
        monkeypatch.setattr(module, name, record(name, getattr(module, name)))

    response = client.post(CHAT_URL, json={"message": "Hola"})

    assert response.status_code == 200
    assert calls_in_event_loop == {
        "board_role": False,
        "read_board": False,
        "apply_chat_actions": False,
    }


def test_chat_actions_are_validated_in_sequence(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    # La segunda acción solo es válida si se tiene en cuenta la tarjeta creada en la
    # primera: col-review pasa de 1 a 2 tarjetas y la posición 2 queda al final.
    login(client)
    mock_chat_output(
        monkeypatch,
        {
            "reply": "Hecho.",
            "actions": [
                {"type": "create_card", "column_id": "col-review", "title": "Nueva"},
                {
                    "type": "move_card",
                    "card_id": "card-1",
                    "column_id": "col-review",
                    "position": 2,
                },
            ],
        },
    )

    response = client.post(CHAT_URL, json={"message": "Organiza la revisión"})

    assert response.status_code == 200
    board = response.json()["board"]
    review = next(column for column in board["columns"] if column["id"] == "col-review")
    assert review["cardIds"][0] == "card-6"
    assert board["cards"][review["cardIds"][1]]["title"] == "Nueva"
    assert review["cardIds"][2] == "card-1"


def test_chat_sets_priority_and_due_date_and_ignores_null_fields(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    login(client)
    mock_chat_output(
        monkeypatch,
        {
            "reply": "Hecho.",
            "actions": [
                {
                    "type": "create_card",
                    "column_id": "col-review",
                    "title": "Con fecha",
                    "priority": "high",
                    "due_date": "2027-03-01",
                },
                {
                    "type": "edit_card",
                    "card_id": "card-1",
                    "title": None,
                    "priority": "low",
                    "due_date": "2027-04-01",
                },
            ],
        },
    )
    response = client.post(CHAT_URL, json={"message": "Planifica"})

    assert response.status_code == 200
    board = response.json()["board"]
    created = board["cards"][board["columns"][3]["cardIds"][-1]]
    assert (created["priority"], created["due_date"]) == ("high", "2027-03-01")
    edited = board["cards"]["card-1"]
    assert edited["title"] == "Definir los objetivos de la hoja de ruta"
    assert (edited["priority"], edited["due_date"]) == ("low", "2027-04-01")

    mock_chat_output(
        monkeypatch,
        {
            "reply": "Nada.",
            "actions": [{"type": "edit_card", "card_id": "card-1", "due_date": None}],
        },
    )
    assert client.post(CHAT_URL, json={"message": "Nada"}).status_code == 502


@pytest.mark.parametrize(
    "actions",
    [[], [{"type": "move_card", "card_id": "card-1", "column_id": "col-done"}]],
)
def test_chat_returns_404_when_board_is_deleted_while_waiting(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
    actions: list[dict[str, str]],
) -> None:
    login(client)

    async def delete_board_and_reply(*args: object) -> object:
        with closing(connect(client.app.state.database_path)) as connection, connection:
            connection.execute("DELETE FROM boards")
        return {"reply": "Hecho.", "actions": actions}

    monkeypatch.setattr(chat_router, "complete_chat", delete_board_and_reply)
    response = client.post(CHAT_URL, json={"message": "Hola"})

    assert response.status_code == 404
    assert response.json() == {"detail": "No existe el tablero."}


def test_chat_assigns_only_people_with_access(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    login(client)
    create = {"type": "create_card", "column_id": "col-backlog", "title": "Nueva"}
    edit = {"type": "edit_card", "card_id": "card-1"}
    for action in (create, edit):
        mock_chat_output(
            monkeypatch,
            {"reply": "Hecho.", "actions": [{**action, "assignee_id": "desconocido"}]},
        )
        assert client.post(CHAT_URL, json={"message": "Asigna"}).status_code == 502

    mock_chat_output(
        monkeypatch,
        {
            "reply": "Hecho.",
            "actions": [
                {**action, "assignee_id": "demo-user"} for action in (create, edit)
            ],
        },
    )
    board = client.post(CHAT_URL, json={"message": "Asigna"}).json()["board"]
    new_id = board["columns"][0]["cardIds"][-1]
    assert board["cards"][new_id]["assignee_id"] == "demo-user"
    assert board["cards"]["card-1"]["assignee_id"] == "demo-user"


@pytest.mark.parametrize(
    "statement",
    ["DELETE FROM board_members", "DELETE FROM users WHERE username = 'ana'"],
)
@pytest.mark.parametrize(
    "actions",
    [[], [{"type": "move_card", "card_id": "card-1", "column_id": "col-done"}]],
)
def test_chat_stops_when_access_is_lost_while_waiting(
    client: TestClient,
    ana: TestClient,
    monkeypatch: pytest.MonkeyPatch,
    actions: list[dict[str, str]],
    statement: str,
) -> None:
    """Se retira el acceso o se elimina la cuenta mientras responde el modelo."""
    client.post(f"{BOARD_URL}/members", json={"username": "ana"})
    before = client.get(BOARD_URL).json()["columns"]

    async def remove_access_and_reply(*args: object) -> object:
        with closing(connect(client.app.state.database_path)) as connection, connection:
            connection.execute(statement)
        return {"reply": "Hecho.", "actions": actions}

    monkeypatch.setattr(chat_router, "complete_chat", remove_access_and_reply)
    response = ana.post(CHAT_URL, json={"message": "Hola"})

    assert response.status_code == 404
    assert response.json() == {"detail": "No existe el tablero."}
    assert client.get(BOARD_URL).json()["columns"] == before
