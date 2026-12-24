# Backend

El backend es una aplicación FastAPI gestionada con `uv`. Estructura de `app/`:

- `main.py`: fábrica `create_app`, manejador de errores de SQLite, registro de routers y montaje en `/` de la exportación estática de Next.js (`static/` dentro de la imagen).
- `routers/`: rutas por área (`auth.py`, `users.py`, `boards.py` con las columnas, `cards.py`, `chat.py`). `dependencies.py` define `DbConnection`, `CurrentUser` (401), `CurrentAdmin` (403) y `CurrentBoardId` (404 si el tablero de la ruta no existe o no se comparte con el usuario) y `OwnedBoardId` (403 si no es el propietario). La cuenta se lee de la base en cada petición: borrarla o cambiar su rol tiene efecto inmediato.
- `sessions.py`: sesiones en memoria y su caducidad.
- `database/`: SQLite. `connection.py` (conexión y `write_transaction`), `schema.py` (esquema, migraciones según `PRAGMA user_version` e inicialización idempotente), `seed.py` (datos de demostración, solo si no hay usuarios), `users.py`, `boards.py`, `columns.py` y `cards.py` (consultas y escrituras). Las funciones no abren transacciones; las rutas y el chat las agrupan. `__init__.py` reexporta la API pública: importar desde `app.database`.
- `ai/`: `openrouter.py` (cliente y errores), `prompts.py` y `actions.py` (valida las acciones del chat contra una simulación del tablero y las aplica en una sola transacción).
- `schemas.py`: modelos Pydantic de peticiones y de la respuesta de la IA. `security.py`: hashes de contraseña.

Rutas (todas las de tableros están bajo `/api/boards/{board_id}`):

- Cuenta: `POST /api/auth/register`, `/login` y `/logout`, `GET /api/auth/me` y `PUT /api/auth/password` (cierra las demás sesiones del usuario).
- Administración: `GET` y `POST /api/users`, `PATCH` y `DELETE /api/users/{user_id}`. Nadie puede cambiar ni eliminar su propia cuenta desde aquí y siempre queda un administrador. Restablecer una contraseña o eliminar una cuenta cierra sus sesiones.
- Tableros: `GET` y `POST /api/boards`; `GET`, `PATCH` y `DELETE` del tablero. `PATCH`, `DELETE` y compartir son solo del propietario.
- Acceso: `POST .../members` (por nombre de usuario) y `DELETE .../members/{user_id}`; un miembro solo puede retirarse a sí mismo. Al retirarlo, sus tarjetas quedan sin responsable.
- Columnas: `POST .../columns`, `PATCH` y `DELETE .../columns/{column_id}` (409 si tiene tarjetas o es la única) y `PUT .../columns/{column_id}/position`.
- Tarjetas: `POST .../columns/{column_id}/cards`, `PATCH` y `DELETE .../cards/{card_id}` y `PUT .../cards/{card_id}/position`. `priority` es `low`, `medium` o `high`; `due_date`, `AAAA-MM-DD` o `null`; `assignee_id`, una persona con acceso o `null`; `labels`, hasta 10 etiquetas de 30 caracteres sin comas, que se guardan en minúsculas y sin repetir (al editar sustituyen a las anteriores).
- Comentarios: `GET` y `POST .../cards/{card_id}/comments`; `DELETE .../comments/{comment_id}`, solo de su autor o del propietario del tablero (403). Las escrituras devuelven el tablero, que incluye `comment_count` por tarjeta.
- Subtareas: `POST .../cards/{card_id}/subtasks`, `PATCH` (solo `done`) y `DELETE .../subtasks/{subtask_id}`; hasta 50 por tarjeta (409). El tablero las incluye en cada tarjeta.
- Tareas: `GET /api/tasks`, tarjetas fuera de la última columna asignadas al usuario, más todas las de sus tableros sin compartir (donde no se eligen responsables), por fecha límite y prioridad.
- Actividad: `GET .../activity`, los últimos 100 cambios. Cada ruta que modifica un tablero, y cada acción del chat, llama a `record_activity` dentro de su transacción; reordenar dentro de una columna no se registra.

Los nombres de usuario se guardan en minúsculas. Las rutas protegidas incluyen `POST /api/ai/check`, un diagnóstico manual de la conexión con OpenRouter que la interfaz no usa (cada llamada consume cuota), y `POST .../chat`, que recibe el mensaje y hasta 20 mensajes previos y devuelve la respuesta junto con el tablero actualizado. El chat solo puede crear, editar o mover tarjetas y añadirles subtareas; valida las acciones y las persiste atómicamente. Las sesiones son en memoria, caducan a las 12 horas como la cookie (las caducadas se eliminan en cada login) y se invalidan al reiniciar el backend; los datos del tablero sí se guardan en la ruta indicada por `DATABASE_PATH`.

## Desarrollo y pruebas

Ejecutar desde `backend/`:

- `uv sync --group dev`: instalar dependencias y herramientas de prueba.
- `uv run uvicorn app.main:app --reload`: iniciar FastAPI localmente.
- `uv run pytest`: ejecutar pruebas del backend; con `--cov` se mide la cobertura (mínimo del 95 %, también en CI). Están divididas por área (`test_auth.py`, `test_users_api.py`, `test_boards_api.py`, `test_cards_api.py`, `test_sharing_api.py`, `test_collaboration_api.py` (etiquetas, comentarios y actividad), `test_subtasks_api.py`, `test_tasks_api.py`, `test_chat.py`, `test_ai_check.py`, `test_database.py`, `test_migrations.py`, `test_sessions.py`, `test_security.py`, `test_app.py`); las fixtures están en `conftest.py` y las utilidades (`login`, `register`, simuladores de OpenRouter) en `support.py`.
- `uv run ruff check`: lint (reglas en `pyproject.toml`).

`backend/.python-version` fija Python 3.13, la misma versión menor que la imagen (`ghcr.io/astral-sh/uv:python3.13-bookworm-slim` en el `Dockerfile`); si se cambia una, cambiar también la otra. `uv sync` descarga esa versión si no está instalada. `httpx2` está en el grupo `dev` solo para `TestClient`; la aplicación usa `httpx` para OpenRouter.

Docker y Docker Compose se configuran desde la raíz del repositorio. La imagen compila Next.js en una etapa Node y copia su exportación estática a la etapa FastAPI.
