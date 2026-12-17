# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Leer primero `AGENTS.md` (requisitos, limitaciones, paleta de colores y estándares de codificación) y `docs/PLAN.md`. Cada subdirectorio tiene su propio `AGENTS.md` con detalle adicional: `backend/AGENTS.md`, `frontend/AGENTS.md`, `scripts/AGENTS.md`. La documentación del proyecto está en español; mantener ese idioma. Nunca usar emojis.

## Comandos

Aplicación completa (Docker Compose, sirve en `http://localhost:8000`):

- `scripts/start.sh` / `scripts/stop.sh` (Windows: `scripts\start.bat` / `scripts\stop.bat`). Ejecutan `docker compose up --build -d --wait`; no duplicar configuración del contenedor en los scripts.

Backend (desde `backend/`):

- `uv sync --group dev`
- `uv run uvicorn app.main:app --reload`
- `uv run pytest` — una sola prueba: `uv run pytest tests/test_main.py::nombre_de_prueba`
- `uv run ruff check` (configuración en `pyproject.toml`)

Frontend (desde `frontend/`):

- `npm run lint`, `npm run build`
- `npm run test:unit` — una sola prueba: `npx vitest run src/lib/kanban.test.ts -t "nombre"`
- `npm run test:e2e` — requiere Docker. `tests/global-setup.ts` levanta un proyecto Compose aislado (`pm-e2e`, `compose.yaml` + `compose.e2e.yaml`, puerto 8001, base efímera sin volumen y sin clave de OpenRouter) y lo elimina al terminar; nunca toca `data/kanban.sqlite3`. Antes de cada prueba, `tests/e2e-compose.ts` borra y vuelve a sembrar la base efímera del contenedor (`docker compose exec`), así que todas parten del tablero inicial y no dependen del orden; por eso Playwright usa un solo worker. Con `PLAYWRIGHT_BASE_URL` se usa un servidor existente: no se reinicia, las pruebas comparten estado en orden y se modifica su base.

## Arquitectura

- **Un solo contenedor.** El `Dockerfile` compila Next.js (`output: "export"`) en una etapa Node y copia `frontend/out` a `backend/static`; FastAPI sirve esos archivos en `/` y la API bajo `/api`. No hay servidor Node en producción, así que el frontend no puede usar funciones de servidor de Next.js.
- **El servidor es la fuente de verdad.** El frontend (`src/lib/api.ts`) hace peticiones de mismo origen con la cookie de sesión `HttpOnly` `pm_session`; no guarda estado en `localStorage`. `src/components/KanbanBoard.tsx` coordina sesión, tablero, arrastrar y soltar (`@dnd-kit`) y chat.
- **Backend** (`backend/app/`): `main.py` usa una fábrica `create_app(database_path, static_dir)` (las pruebas la usan con una SQLite temporal y un directorio estático falso). Las sesiones viven en memoria, caducan a las 12 horas (como la cookie) y se pierden al reiniciar; los datos persisten en SQLite (`DATABASE_PATH`, en Docker `data/kanban.sqlite3` montado como volumen).
- **Base de datos** (`database.py`): tablas `users`, `boards`, `columns`, `cards`; inicialización idempotente que siembra el usuario de demostración (`usuario` / `contraseña`, con hash en `security.py`), su tablero, cinco columnas fijas (renombrables, no se añaden ni eliminan) y tarjetas de ejemplo con ids estables. El orden se guarda en `position` y se normaliza dentro de transacciones (`write_transaction`). `read_board` devuelve el formato que consume el frontend: columnas con `cardIds` y tarjetas indexadas por id. Diseño en `docs/base-de-datos.md`.
- **Chat con IA**: `POST /api/chat` envía mensaje, historial (máx. 20) y el tablero a OpenRouter (`openrouter.py`, modelo `openrouter/free`, clave `OPENROUTER_API_KEY` desde `.env`). La respuesta se valida contra `ChatCompletionOutput` (`schemas.py`: `reply` + acciones `create`/`edit`/`move`); `chat.py` valida todas las acciones contra el tablero actual y las aplica de forma atómica, devolviendo el tablero actualizado. Respuestas inválidas producen 502; sin clave, 503 y el resto de la app sigue funcionando.
- **Pruebas de IA sin red**: las pruebas del backend simulan OpenRouter (sustituyendo el cliente HTTP en `app.openrouter`) y las de Playwright interceptan `/api/chat` con `page.route`. No depender de llamadas reales en pruebas.
