# Backend

El backend es una aplicación FastAPI gestionada con `uv`. Estructura de `app/`:

- `main.py`: fábrica `create_app`, manejador de errores de SQLite, registro de routers y montaje en `/` de la exportación estática de Next.js (`static/` dentro de la imagen).
- `routers/`: rutas por área (`auth.py`, `board.py`, `chat.py`). `dependencies.py` define las dependencias `DbConnection`, `CurrentUserId` y `CurrentBoardId` (esta responde 404 si el usuario no tiene tablero).
- `sessions.py`: sesiones en memoria y su caducidad.
- `database/`: SQLite. `connection.py` (conexión y `write_transaction`), `schema.py` (esquema e inicialización idempotente), `seed.py` (datos de demostración), `users.py`, `boards.py` y `cards.py` (consultas y escrituras). Las funciones no abren transacciones; las rutas y el chat las agrupan. `__init__.py` reexporta la API pública: importar desde `app.database`.
- `ai/`: `openrouter.py` (cliente y errores), `prompts.py` y `actions.py` (valida las acciones del chat contra una simulación del tablero y las aplica en una sola transacción).
- `schemas.py`: modelos Pydantic de peticiones y de la respuesta de la IA. `security.py`: hashes de contraseña.

Las rutas de autenticación son `POST /api/auth/login`, `POST /api/auth/logout` y `GET /api/auth/me`. Las rutas protegidas incluyen `POST /api/ai/check`, un diagnóstico manual de la conexión con OpenRouter que la interfaz no usa (cada llamada consume cuota), y `POST /api/chat`, que recibe el mensaje y hasta 20 mensajes previos y devuelve la respuesta junto con el tablero actualizado. El chat solo puede crear, editar o mover tarjetas; valida las acciones y las persiste atómicamente. Las rutas directas del tablero son `GET /api/board`, `PATCH /api/columns/{column_id}`, `POST /api/columns/{column_id}/cards`, `PATCH` y `DELETE /api/cards/{card_id}`, y `PUT /api/cards/{card_id}/position`. Las sesiones son en memoria, caducan a las 12 horas como la cookie (las caducadas se eliminan en cada login) y se invalidan al reiniciar el backend; los datos del tablero sí se guardan en la ruta indicada por `DATABASE_PATH`.

## Desarrollo y pruebas

Ejecutar desde `backend/`:

- `uv sync --group dev`: instalar dependencias y herramientas de prueba.
- `uv run uvicorn app.main:app --reload`: iniciar FastAPI localmente.
- `uv run pytest`: ejecutar pruebas del backend. Están divididas por área (`test_auth.py`, `test_board_api.py`, `test_chat.py`, `test_ai_check.py`, `test_database.py`, `test_sessions.py`, `test_security.py`, `test_app.py`); las fixtures están en `conftest.py` y las utilidades (`login`, simuladores de OpenRouter) en `support.py`.
- `uv run ruff check`: lint (reglas en `pyproject.toml`).

`backend/.python-version` fija Python 3.13, la misma versión menor que la imagen (`ghcr.io/astral-sh/uv:python3.13-bookworm-slim` en el `Dockerfile`); si se cambia una, cambiar también la otra. `uv sync` descarga esa versión si no está instalada. `httpx2` está en el grupo `dev` solo para `TestClient`; la aplicación usa `httpx` para OpenRouter.

Docker y Docker Compose se configuran desde la raíz del repositorio. La imagen compila Next.js en una etapa Node y copia su exportación estática a la etapa FastAPI.
