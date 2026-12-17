import json

import httpx
import pytest
from fastapi.testclient import TestClient

from app.ai import openrouter
from tests.support import login, mock_openrouter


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

