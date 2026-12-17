# Backend

El backend es una aplicación FastAPI gestionada con `uv`. `app/main.py` define la API y sirve en `/` la exportación estática generada por Next.js, montada en `static/` dentro de la imagen. `app/database.py` crea e inicializa SQLite de forma idempotente, `app/security.py` genera y verifica hashes de contraseña y `app/openrouter.py` contiene el cliente de OpenRouter.

Las rutas de autenticación son `POST /api/auth/login`, `POST /api/auth/logout` y `GET /api/auth/me`. Las rutas protegidas incluyen `POST /api/ai/check`, un diagnóstico manual de la conexión con OpenRouter que la interfaz no usa (cada llamada consume cuota), y `POST /api/chat`, que recibe el mensaje y hasta 20 mensajes previos y devuelve la respuesta junto con el tablero actualizado. El chat solo puede crear, editar o mover tarjetas; valida las acciones y las persiste atómicamente. Las rutas directas del tablero son `GET /api/board`, `PATCH /api/columns/{column_id}`, `POST /api/columns/{column_id}/cards`, `PATCH` y `DELETE /api/cards/{card_id}`, y `PUT /api/cards/{card_id}/position`. Las sesiones son en memoria, caducan a las 12 horas como la cookie (las caducadas se eliminan en cada login) y se invalidan al reiniciar el backend; los datos del tablero sí se guardan en la ruta indicada por `DATABASE_PATH`.

## Desarrollo y pruebas

Ejecutar desde `backend/`:

- `uv sync --group dev`: instalar dependencias y herramientas de prueba.
- `uv run uvicorn app.main:app --reload`: iniciar FastAPI localmente.
- `uv run pytest`: ejecutar pruebas del backend.
- `uv run ruff check`: lint (reglas en `pyproject.toml`).

`backend/.python-version` fija Python 3.13, la misma versión menor que la imagen (`ghcr.io/astral-sh/uv:python3.13-bookworm-slim` en el `Dockerfile`); si se cambia una, cambiar también la otra. `uv sync` descarga esa versión si no está instalada. `httpx2` está en el grupo `dev` solo para `TestClient`; la aplicación usa `httpx` para OpenRouter.

Docker y Docker Compose se configuran desde la raíz del repositorio. La imagen compila Next.js en una etapa Node y copia su exportación estática a la etapa FastAPI.
