# Backend

El backend es una aplicación FastAPI gestionada con `uv`. `app/main.py` define la API y sirve en `/` la exportación estática generada por Next.js, montada en `static/` dentro de la imagen. `app/database.py` crea e inicializa SQLite de forma idempotente y `app/security.py` genera y verifica hashes de contraseña. El tablero está protegido por una cookie de sesión `HttpOnly`; la ruta `/api/health` comprueba que la API está disponible.

Las rutas de autenticación son `POST /api/auth/login`, `POST /api/auth/logout` y `GET /api/auth/me`. Las rutas protegidas del tablero son `GET /api/board`, `PATCH /api/columns/{column_id}`, `POST /api/columns/{column_id}/cards`, `PATCH` y `DELETE /api/cards/{card_id}`, y `PUT /api/cards/{card_id}/position`. Las sesiones son en memoria y se invalidan al reiniciar el backend; los datos del tablero sí se guardan en la ruta indicada por `DATABASE_PATH`.

## Desarrollo y pruebas

Ejecutar desde `backend/`:

- `uv sync --group dev`: instalar dependencias y herramientas de prueba.
- `uv run uvicorn app.main:app --reload`: iniciar FastAPI localmente.
- `uv run pytest`: ejecutar pruebas del backend.

Docker y Docker Compose se configuran desde la raíz del repositorio. La imagen compila Next.js en una etapa Node y copia su exportación estática a la etapa FastAPI.
