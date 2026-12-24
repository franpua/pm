import json
import os
from collections.abc import Sequence
from datetime import date

import httpx

from app.ai.prompts import ARITHMETIC_CHECK_PROMPT, CHAT_SYSTEM_PROMPT
from app.database import BoardData
from app.schemas import ChatMessage

OPENROUTER_API_URL = "https://openrouter.ai/api/v1/chat/completions"
OPENROUTER_MODEL = "openrouter/free"
INVALID_RESPONSE_MESSAGE = "OpenRouter devolvió una respuesta no válida."


class OpenRouterError(Exception):
    pass


class OpenRouterConfigurationError(OpenRouterError):
    pass


class OpenRouterConnectionError(OpenRouterError):
    pass


class OpenRouterProviderError(OpenRouterError):
    pass


class OpenRouterInvalidResponseError(OpenRouterError):
    pass


def _create_http_client() -> httpx.AsyncClient:
    # Las pruebas sustituyen esta función por un cliente con MockTransport.
    return httpx.AsyncClient(timeout=30.0)


async def _request_completion(
    messages: list[dict[str, str]],
    response_format: dict[str, str] | None = None,
) -> str:
    api_key = os.environ.get("OPENROUTER_API_KEY", "").strip()
    if not api_key:
        raise OpenRouterConfigurationError("OPENROUTER_API_KEY no está configurada.")

    body: dict[str, object] = {"model": OPENROUTER_MODEL, "messages": messages}
    if response_format is not None:
        body["response_format"] = response_format
    try:
        async with _create_http_client() as client:
            response = await client.post(
                OPENROUTER_API_URL,
                headers={"Authorization": f"Bearer {api_key}"},
                json=body,
            )
    except httpx.HTTPError as error:
        raise OpenRouterConnectionError(
            "No se pudo conectar con OpenRouter."
        ) from error

    if not response.is_success:
        raise OpenRouterProviderError(
            f"OpenRouter respondió con HTTP {response.status_code}."
        )
    return _completion_content(response)


def _completion_content(response: httpx.Response) -> str:
    """Extrae ``choices[0].message.content`` o falla con un error genérico."""
    try:
        content = response.json()["choices"][0]["message"]["content"]
    except (ValueError, TypeError, LookupError) as error:
        raise OpenRouterInvalidResponseError(INVALID_RESPONSE_MESSAGE) from error
    if not isinstance(content, str) or not content.strip():
        raise OpenRouterInvalidResponseError(INVALID_RESPONSE_MESSAGE)
    return content.strip()


async def check_arithmetic() -> str:
    return await _request_completion(
        [{"role": "user", "content": ARITHMETIC_CHECK_PROMPT}]
    )


async def complete_chat(
    message: str,
    history: Sequence[ChatMessage],
    board: BoardData,
) -> object:
    messages = [{"role": "system", "content": CHAT_SYSTEM_PROMPT}]
    messages.extend({"role": item.role, "content": item.content} for item in history)
    messages.append(
        {
            "role": "user",
            "content": json.dumps(
                {
                    "message": message,
                    "today": date.today().isoformat(),
                    "board": board,
                },
                ensure_ascii=False,
                separators=(",", ":"),
            ),
        }
    )
    content = await _request_completion(
        messages, response_format={"type": "json_object"}
    )
    try:
        return json.loads(content)
    except ValueError as error:
        raise OpenRouterInvalidResponseError(INVALID_RESPONSE_MESSAGE) from error
