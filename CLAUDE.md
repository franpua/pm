# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Leer primero `AGENTS.md` (requisitos, limitaciones, paleta de colores y estándares de codificación) y `docs/PLAN.md`. Cada subdirectorio tiene su propio `AGENTS.md` con detalle adicional: `backend/AGENTS.md`, `frontend/AGENTS.md`, `scripts/AGENTS.md`. La documentación del proyecto está en español; mantener ese idioma. Nunca usar emojis.

## Comandos

Aplicación completa (Docker Compose, sirve en `http://localhost:8000`):

- `scripts/start.sh` / `scripts/stop.sh` (Windows: `scripts\start.bat` / `scripts\stop.bat`). Ejecutan `docker compose up --build -d --wait`; no duplicar configuración del contenedor en los scripts.

Backend (desde `backend/`):

- `uv sync --group dev`
- `uv run uvicorn app.main:app --reload`
- `uv run pytest` (con `--cov`, cobertura mínima del 95 %) — una sola prueba: `uv run pytest tests/test_boards_api.py::nombre_de_prueba` (pruebas divididas por área; `tests/support.py` tiene `login` y los simuladores de OpenRouter)
- `uv run ruff check` (configuración en `pyproject.toml`)

Frontend (desde `frontend/`):

- `npm run lint`, `npm run build`
- `npm run test:unit` (`npm run test:coverage` exige los umbrales de `vitest.config.mts`) — una sola prueba: `npx vitest run src/lib/kanban.test.ts -t "nombre"`
- `npm run test:e2e` — requiere Docker. `tests/global-setup.ts` levanta un proyecto Compose aislado (`pm-e2e`, `compose.yaml` + `compose.e2e.yaml`, puerto 8001, base efímera sin volumen y sin clave de OpenRouter) y lo elimina al terminar; nunca toca `data/kanban.sqlite3`. Antes de cada prueba, `tests/e2e-compose.ts` borra y vuelve a sembrar la base efímera del contenedor (`docker compose exec`), así que todas parten del tablero inicial y no dependen del orden; por eso Playwright usa un solo worker. Con `PLAYWRIGHT_BASE_URL` se usa un servidor existente: no se reinicia, las pruebas comparten estado en orden y se modifica su base.

## Arquitectura

- **Un solo contenedor.** El `Dockerfile` compila Next.js (`output: "export"`) en una etapa Node y copia `frontend/out` a `backend/static`; FastAPI sirve esos archivos en `/` y la API bajo `/api`. No hay servidor Node en producción, así que el frontend no puede usar funciones de servidor de Next.js.
- **El servidor es la fuente de verdad.** El frontend (`src/lib/api.ts`) hace peticiones de mismo origen con la cookie de sesión `HttpOnly` `pm_session`; no guarda estado en `localStorage`. `src/components/ProjectApp.tsx` coordina la sesión, la vista activa (tablero, mis tareas, tableros, usuarios, cuenta) y la cola de cambios (`src/lib/useMutations.ts`); `KanbanBoard.tsx` se monta uno por tablero (`key`) y coordina arrastrar y soltar (`@dnd-kit`), filtros y columnas. Un tablero compartido se vuelve a pedir cada 10 segundos a través de la misma cola (`queueRead`), y las ediciones envían solo los campos cambiados para no pisar los de otra persona.
- **Backend** (`backend/app/`): `main.py` solo contiene la fábrica `create_app(database_path, static_dir)` (las pruebas la usan con una SQLite temporal y un directorio estático falso), que registra los routers de `routers/` (`auth.py`, `users.py`, `boards.py`, `cards.py`, `tasks.py`, `chat.py`; dependencias comunes de conexión, usuario, administrador y tablero en `routers/dependencies.py`). Todo lo de un tablero cuelga de `/api/boards/{board_id}` y `CurrentBoardId` responde 404 si el usuario no es propietario ni miembro; `OwnedBoardId` responde 403 a los miembros (renombrar, eliminar, compartir). `main.py` monta además la exportación estática. Las sesiones (`sessions.py`) viven en memoria, caducan a las 12 horas (como la cookie) y se pierden al reiniciar; los datos persisten en SQLite (`DATABASE_PATH`, en Docker `data/kanban.sqlite3` montado como volumen).
- **Base de datos** (paquete `database/`, que reexporta su API en `__init__.py`: `connection.py`, `schema.py`, `seed.py`, `users.py`, `boards.py`, `columns.py`, `cards.py`, `comments.py`, `subtasks.py`, `activity.py`, `tasks.py`; las funciones no abren transacciones, lo hace quien llama): tablas `users`, `boards`, `board_members`, `columns`, `cards`, `card_labels`, `comments`, `subtasks`, `activity`; versión del esquema en `PRAGMA user_version`: `schema.py` migra las bases anteriores, y todo cambio de esquema necesita su migración y su prueba en `test_migrations.py`. Si no hay usuarios, se siembra la cuenta administradora de demostración (`usuario` / `contraseña`, con hash en `security.py`), su tablero, cinco columnas y tarjetas de ejemplo con ids estables. El orden se guarda en `position` y se normaliza dentro de transacciones (`write_transaction`). `read_board` devuelve el formato que consume el frontend: columnas con `cardIds` y tarjetas indexadas por id. Todo cambio de un tablero registra su frase con `record_activity` en la misma transacción. Diseño en `docs/base-de-datos.md`.
- **Chat con IA**: `POST /api/boards/{board_id}/chat` envía mensaje, historial (máx. 20) y el tablero a OpenRouter (paquete `ai/`: `openrouter.py`, prompts en `prompts.py`; modelo `openrouter/free`, clave `OPENROUTER_API_KEY` desde `.env`). La respuesta se valida contra `ChatCompletionOutput` (`schemas.py`: `reply` + acciones `create`/`edit`/`move`/`add_subtasks`); `ai/actions.py` valida todas las acciones contra el tablero actual y las aplica de forma atómica, devolviendo el tablero actualizado. Respuestas inválidas producen 502; sin clave, 503 y el resto de la app sigue funcionando.
- **Pruebas de IA sin red**: las pruebas del backend simulan OpenRouter (sustituyendo el cliente HTTP en `app.ai.openrouter`) y las de Playwright interceptan la ruta del chat con `page.route`. No depender de llamadas reales en pruebas.
