import asyncio
import json
import sqlite3
from collections.abc import Callable, Iterator
from contextlib import closing
from pathlib import Path

import httpx
import pytest
from fastapi.testclient import TestClient

from app import chat as chat_module
from app import main as main_module
from app import openrouter
from app.database import (
    DEMO_PASSWORD,
    DEMO_USERNAME,
    connect,
    initialize_database,
    update_card,
)
from app.main import SESSION_COOKIE, create_app
from app.security import hash_password, verify_password


@pytest.fixture
def database_path(tmp_path: Path) -> Path:
    return tmp_path / "kanban.sqlite3"


@pytest.fixture
def static_dir(tmp_path: Path) -> Path:
    directory = tmp_path / "static"
    directory.mkdir()
    (directory / "index.html").write_text("<h1>Tablero Kanban</h1>")
    return directory


@pytest.fixture
def client(database_path: Path, static_dir: Path) -> Iterator[TestClient]:
    app = create_app(database_path, static_dir)
    with TestClient(app) as test_client:
        yield test_client


def login(client: TestClient) -> None:
    response = client.post(
        "/api/auth/login",
        json={"username": DEMO_USERNAME, "password": DEMO_PASSWORD},
    )
    assert response.status_code == 200


def mock_openrouter(
    monkeypatch: pytest.MonkeyPatch,
    handler: Callable[[httpx.Request], httpx.Response],
) -> None:
    monkeypatch.setenv("OPENROUTER_API_KEY", "test-secret")
    monkeypatch.setattr(
        openrouter,
        "_create_http_client",
        lambda: httpx.AsyncClient(transport=httpx.MockTransport(handler)),
    )


def mock_chat_output(
    monkeypatch: pytest.MonkeyPatch,
    output: object,
    captured_request: dict[str, object] | None = None,
) -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        if captured_request is not None:
            captured_request.update(json.loads(request.content))
        return httpx.Response(
            200,
            json={
                "choices": [
                    {
                        "message": {
                            "content": json.dumps(output, ensure_ascii=False)
                        }
                    }
                ]
            },
        )

    mock_openrouter(monkeypatch, handler)


def test_health_and_static_html(client: TestClient) -> None:
    health = client.get("/api/health")
    page = client.get("/")

    assert health.status_code == 200
    assert health.json() == {"status": "ok"}
    assert page.status_code == 200
    assert "text/html" in page.headers["content-type"]
    assert "<h1>Tablero Kanban</h1>" in page.text


def test_ai_check_requires_authentication(client: TestClient) -> None:
    assert client.post("/api/ai/check").status_code == 401


def test_ai_check_sends_arithmetic_prompt_and_returns_answer(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    request_payload: dict[str, object] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        assert str(request.url) == openrouter.OPENROUTER_API_URL
        assert request.headers["Authorization"] == "Bearer test-secret"
        request_payload.update(json.loads(request.content))
        return httpx.Response(
            200, json={"choices": [{"message": {"content": "4"}}]}
        )

    mock_openrouter(monkeypatch, handler)
    login(client)

    response = client.post("/api/ai/check")

    assert response.status_code == 200
    assert response.json() == {"answer": "4"}
    assert request_payload["model"] == openrouter.OPENROUTER_MODEL
    assert request_payload["messages"] == [
        {
            "role": "user",
            "content": "¿Cuánto es 2 + 2? Responde solo con el resultado.",
        }
    ]
    assert "test-secret" not in response.text


def test_ai_check_reports_missing_configuration(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.delenv("OPENROUTER_API_KEY", raising=False)
    login(client)

    response = client.post("/api/ai/check")

    assert response.status_code == 503
    assert response.json() == {"detail": "OPENROUTER_API_KEY no está configurada."}


def test_ai_check_reports_connection_error(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("network unavailable", request=request)

    mock_openrouter(monkeypatch, handler)
    login(client)

    response = client.post("/api/ai/check")

    assert response.status_code == 502
    assert response.json() == {"detail": "No se pudo conectar con OpenRouter."}
    assert "test-secret" not in response.text


def test_ai_check_reports_provider_error(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(429, json={"error": {"message": "test-secret"}})

    mock_openrouter(monkeypatch, handler)
    login(client)

    response = client.post("/api/ai/check")

    assert response.status_code == 502
    assert response.json() == {"detail": "OpenRouter respondió con HTTP 429."}
    assert "test-secret" not in response.text


def test_ai_check_rejects_invalid_provider_response(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"choices": []})

    mock_openrouter(monkeypatch, handler)
    login(client)

    response = client.post("/api/ai/check")

    assert response.status_code == 502
    assert response.json() == {
        "detail": "OpenRouter devolvió una respuesta no válida."
    }


def test_chat_requires_authentication(client: TestClient) -> None:
    assert client.post("/api/chat", json={"message": "Crea una tarea"}).status_code == 401


def test_chat_sends_history_and_current_board_and_persists_actions(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    login(client)
    original_board = client.get("/api/board").json()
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
        "/api/chat",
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
    }
    assert result["board"]["columns"][0]["cardIds"][-1] not in original_board[
        "cards"
    ]
    columns = {column["id"]: column for column in result["board"]["columns"]}
    assert columns["col-backlog"]["cardIds"][0] == "card-1"
    assert columns["col-progress"]["cardIds"] == ["card-2", "card-4", "card-5"]
    assert len(result["board"]["cards"]) == len(original_board["cards"]) + 1
    assert client.get("/api/board").json() == result["board"]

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
    board = client.get("/api/board").json()
    mock_chat_output(monkeypatch, {"reply": "No hace falta cambiar el tablero."})

    response = client.post("/api/chat", json={"message": "¿Qué tareas hay?"})

    assert response.status_code == 200
    assert response.json() == {
        "reply": "No hace falta cambiar el tablero.",
        "board": board,
    }
    assert client.get("/api/board").json() == board


def test_chat_accepts_longest_reply_in_next_history(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    login(client)
    long_reply = "a" * 4000
    mock_chat_output(monkeypatch, {"reply": long_reply})
    first = client.post("/api/chat", json={"message": "Resume el tablero."})
    assert first.status_code == 200

    second = client.post(
        "/api/chat",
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
    original_board = client.get("/api/board").json()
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

    response = client.post("/api/chat", json={"message": "Cambia el tablero."})

    assert response.status_code == 502
    assert client.get("/api/board").json() == original_board


def test_chat_rejects_malformed_model_output(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    login(client)
    original_board = client.get("/api/board").json()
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

    response = client.post("/api/chat", json={"message": "Actualiza una tarjeta."})

    assert response.status_code == 502
    assert client.get("/api/board").json() == original_board


def test_chat_reports_missing_key_and_provider_errors(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    login(client)
    monkeypatch.delenv("OPENROUTER_API_KEY", raising=False)

    missing_key = client.post("/api/chat", json={"message": "Hola"})
    assert missing_key.status_code == 503

    def provider_error(request: httpx.Request) -> httpx.Response:
        return httpx.Response(429, json={"error": {"message": "private provider info"}})

    mock_openrouter(monkeypatch, provider_error)
    provider_response = client.post("/api/chat", json={"message": "Hola"})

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

    response = client.post("/api/chat", json={"message": "Hola"})

    assert response.status_code == 502


def test_chat_reports_connection_error(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("network unavailable", request=request)

    mock_openrouter(monkeypatch, handler)
    login(client)

    response = client.post("/api/chat", json={"message": "Hola"})

    assert response.status_code == 502
    assert response.json() == {
        "detail": "La IA devolvió una respuesta no válida o no disponible."
    }


def test_board_requires_authentication_and_login_sets_http_only_cookie(
    client: TestClient,
) -> None:
    assert client.get("/api/board").status_code == 401
    assert client.get("/api/auth/me").status_code == 401
    assert client.patch(
        "/api/columns/col-backlog", json={"title": "No autorizado"}
    ).status_code == 401
    assert client.post(
        "/api/columns/col-backlog/cards", json={"title": "No autorizada"}
    ).status_code == 401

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
    assert response.json() == {"username": DEMO_USERNAME}
    assert response.cookies[SESSION_COOKIE]
    assert "httponly" in response.headers["set-cookie"].lower()
    assert client.get("/api/auth/me").json() == {"username": DEMO_USERNAME}


def test_logout_invalidates_session(client: TestClient) -> None:
    login(client)

    response = client.post("/api/auth/logout")

    assert response.status_code == 204
    assert client.get("/api/board").status_code == 401


def test_expired_sessions_are_rejected_and_purged(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    sessions = client.app.state.sessions
    login(client)
    first_session = client.cookies[SESSION_COOKIE]
    client.cookies.clear()
    login(client)
    assert client.get("/api/board").status_code == 200
    assert len(sessions) == 2

    monkeypatch.setattr(main_module, "SESSION_MAX_AGE", -1)
    assert client.get("/api/board").status_code == 401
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
    monkeypatch.setattr(main_module, "SESSION_MAX_AGE", -1)

    response = client.get("/api/board")

    assert response.status_code == 401
    assert client.app.state.sessions == {}


def test_new_database_is_seeded_and_reinitialization_preserves_changes(
    client: TestClient, database_path: Path, static_dir: Path
) -> None:
    login(client)
    board = client.get("/api/board").json()

    assert len(board["columns"]) == 5
    assert len(board["cards"]) == 8
    assert [column["title"] for column in board["columns"]] == [
        "Pendiente",
        "Análisis",
        "En curso",
        "Revisión",
        "Hecho",
    ]

    client.patch("/api/columns/col-backlog", json={"title": "Prioridades"})
    client.post(
        "/api/columns/col-backlog/cards",
        json={"title": "Persistir tras reiniciar", "details": "Prueba"},
    )
    app = create_app(database_path, static_dir)
    with TestClient(app) as restarted_client:
        assert restarted_client.get("/api/board").status_code == 401
        login(restarted_client)
        persisted_board = restarted_client.get("/api/board").json()

    assert persisted_board["columns"][0]["title"] == "Prioridades"
    assert len(persisted_board["cards"]) == 9
    assert any(
        card["title"] == "Persistir tras reiniciar"
        for card in persisted_board["cards"].values()
    )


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

    monkeypatch.setattr(main_module, "read_board", fail)
    response = client.get("/api/board")

    assert response.status_code == expected_status
    assert set(response.json()) == {"detail"}
    assert "database" not in response.json()["detail"]


def test_chat_move_that_fails_on_apply_returns_502_without_changes(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    login(client)
    board = client.get("/api/board").json()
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

    monkeypatch.setattr(chat_module, "reorder_card", fail)
    response = client.post("/api/chat", json={"message": "Mueve la tarjeta"})

    assert response.status_code == 502
    assert response.json() == {
        "detail": "La IA propuso un movimiento que no se puede aplicar."
    }
    assert client.get("/api/board").json() == board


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

    monkeypatch.setattr(
        main_module, "load_board", record("load_board", main_module.load_board)
    )
    monkeypatch.setattr(
        main_module,
        "apply_chat_actions",
        record("apply_chat_actions", main_module.apply_chat_actions),
    )

    response = client.post("/api/chat", json={"message": "Hola"})

    assert response.status_code == 200
    assert calls_in_event_loop == {"load_board": False, "apply_chat_actions": False}


def test_update_card_only_accepts_known_fields(database_path: Path) -> None:
    initialize_database(database_path)
    with closing(connect(database_path)) as connection:
        board_id = connection.execute("SELECT id FROM boards").fetchone()["id"]
        with pytest.raises(ValueError, match="Campos no editables: column_id"):
            update_card(
                connection, board_id, "card-1", {"title": "X", "column_id": "col-done"}
            )
        with pytest.raises(ValueError, match="Indica algún campo"):
            update_card(connection, board_id, "card-1", {})
        assert update_card(connection, board_id, "card-1", {"details": "Nuevo"})
        details = connection.execute(
            "SELECT details FROM cards WHERE id = 'card-1'"
        ).fetchone()["details"]
        assert details == "Nuevo"


def test_database_constraints_and_foreign_keys(database_path: Path) -> None:
    initialize_database(database_path)
    with closing(connect(database_path)) as connection:
        with pytest.raises(sqlite3.IntegrityError):
            connection.execute(
                "INSERT INTO boards (id, user_id) VALUES (?, ?)",
                ("second-board", "demo-user"),
            )
        with pytest.raises(sqlite3.IntegrityError):
            connection.execute(
                "INSERT INTO cards (id, column_id, title, details, position) "
                "VALUES (?, ?, ?, ?, ?)",
                ("invalid-card", "missing-column", "Tarea", "", 0),
            )


def test_passwords_are_stored_as_scrypt_hashes() -> None:
    password_hash = hash_password(DEMO_PASSWORD)

    assert password_hash.startswith("scrypt$")
    assert password_hash != DEMO_PASSWORD
    assert verify_password(DEMO_PASSWORD, password_hash)
    assert not verify_password("incorrecta", password_hash)


@pytest.mark.parametrize(
    "password_hash",
    ["", "scrypt", "scrypt$abc", "scrypt$zz$00", "scrypt$00$zz", "scrypt$00$"],
)
def test_malformed_password_hash_is_rejected_without_error(password_hash: str) -> None:
    assert not verify_password(DEMO_PASSWORD, password_hash)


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
