"""Utilidades compartidas por las pruebas (las fixtures están en conftest.py)."""

import json
from collections.abc import Callable

import httpx
import pytest
from fastapi.testclient import TestClient

from app.ai import openrouter
from app.database import DEMO_BOARD_ID, DEMO_PASSWORD, DEMO_USERNAME

BOARD_URL = f"/api/boards/{DEMO_BOARD_ID}"
CHAT_URL = f"{BOARD_URL}/chat"
DEMO_USER = {"id": "demo-user", "username": DEMO_USERNAME, "is_admin": True}


def login(
    client: TestClient, username: str = DEMO_USERNAME, password: str = DEMO_PASSWORD
) -> None:
    response = client.post(
        "/api/auth/login",
        json={"username": username, "password": password},
    )
    assert response.status_code == 200


def register(client: TestClient, username: str, password: str = "clave-segura") -> str:
    """Crea una cuenta, deja su sesión iniciada en ``client`` y devuelve su id."""
    response = client.post(
        "/api/auth/register", json={"username": username, "password": password}
    )
    assert response.status_code == 201
    return response.json()["id"]


def mock_openrouter(
    monkeypatch: pytest.MonkeyPatch,
    handler: Callable[[httpx.Request], httpx.Response],
) -> None:
    """Sustituye el cliente HTTP de OpenRouter: las pruebas nunca usan la red."""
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
    """Hace que el modelo responda ``output`` como contenido JSON."""

    def handler(request: httpx.Request) -> httpx.Response:
        if captured_request is not None:
            captured_request.update(json.loads(request.content))
        return httpx.Response(
            200,
            json={
                "choices": [
                    {"message": {"content": json.dumps(output, ensure_ascii=False)}}
                ]
            },
        )

    mock_openrouter(monkeypatch, handler)
