# Backend

El backend es una aplicación FastAPI gestionada con `uv`. `app/main.py` define la API y sirve en `/` la exportación estática generada por Next.js, montada en `static/` dentro de la imagen. La ruta `/api/health` comprueba que la API está disponible.

## Desarrollo y pruebas

Ejecutar desde `backend/`:

- `uv sync --group dev`: instalar dependencias y herramientas de prueba.
- `uv run uvicorn app.main:app --reload`: iniciar FastAPI localmente.
- `uv run pytest`: ejecutar pruebas del backend.

Docker y Docker Compose se configuran desde la raíz del repositorio. La imagen compila Next.js en una etapa Node y copia su exportación estática a la etapa FastAPI.
