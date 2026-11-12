import os

import httpx

OPENROUTER_API_URL = "https://openrouter.ai/api/v1/chat/completions"
OPENROUTER_MODEL = "openai/gpt-oss-120b:free"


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
    return httpx.AsyncClient(timeout=30.0)


async def check_arithmetic() -> str:
    api_key = os.environ.get("OPENROUTER_API_KEY", "").strip()
    if not api_key:
        raise OpenRouterConfigurationError(
            "OPENROUTER_API_KEY no está configurada."
        )

    try:
        async with _create_http_client() as client:
            response = await client.post(
                OPENROUTER_API_URL,
                headers={"Authorization": f"Bearer {api_key}"},
                json={
                    "model": OPENROUTER_MODEL,
                    "messages": [
                        {
                            "role": "user",
                            "content": "¿Cuánto es 2 + 2? Responde solo con el resultado.",
                        }
                    ],
                },
            )
    except httpx.HTTPError as error:
        raise OpenRouterConnectionError(
            "No se pudo conectar con OpenRouter."
        ) from error

    if not response.is_success:
        raise OpenRouterProviderError(
            f"OpenRouter respondió con HTTP {response.status_code}."
        )

    try:
        result = response.json()
    except ValueError as error:
        raise OpenRouterInvalidResponseError(
            "OpenRouter devolvió una respuesta no válida."
        ) from error

    if not isinstance(result, dict):
        raise OpenRouterInvalidResponseError(
            "OpenRouter devolvió una respuesta no válida."
        )
    choices = result.get("choices")
    if (
        not isinstance(choices, list)
        or not choices
        or not isinstance(choices[0], dict)
    ):
        raise OpenRouterInvalidResponseError(
            "OpenRouter devolvió una respuesta no válida."
        )
    message = choices[0].get("message")
    if not isinstance(message, dict):
        raise OpenRouterInvalidResponseError(
            "OpenRouter devolvió una respuesta no válida."
        )
    content = message.get("content")
    if not isinstance(content, str) or not content.strip():
        raise OpenRouterInvalidResponseError(
            "OpenRouter devolvió una respuesta no válida."
        )

    return content.strip()
