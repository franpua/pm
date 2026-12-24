import logging
import sqlite3
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles

from app.database import database_path_from_environment, initialize_database
from app.routers import auth, boards, cards, chat, tasks, users

STATIC_DIR = Path(__file__).parent.parent / "static"

logger = logging.getLogger(__name__)


async def handle_database_error(request: Request, error: sqlite3.Error) -> JSONResponse:
    logger.exception(
        "Error de base de datos en %s %s", request.method, request.url.path
    )
    # Bloqueos y fallos de disco son transitorios; el resto indica un fallo interno.
    if isinstance(error, sqlite3.OperationalError):
        return JSONResponse(
            status_code=503,
            content={
                "detail": "La base de datos no está disponible. Inténtalo de nuevo."
            },
        )
    return JSONResponse(
        status_code=500,
        content={"detail": "Se produjo un error al guardar o leer los datos."},
    )


def create_app(
    database_path: Path | None = None, static_dir: Path = STATIC_DIR
) -> FastAPI:
    resolved_database_path = database_path or database_path_from_environment()

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        app.state.database_path = resolved_database_path
        app.state.sessions = {}  # ver app.sessions
        initialize_database(resolved_database_path)
        yield
        app.state.sessions.clear()

    app = FastAPI(title="Project Manager API", lifespan=lifespan)
    app.add_exception_handler(sqlite3.Error, handle_database_error)

    @app.get("/api/health")
    def health_check() -> dict[str, str]:
        return {"status": "ok"}

    app.include_router(auth.router)
    app.include_router(tasks.router)
    app.include_router(users.router)
    app.include_router(boards.router)
    app.include_router(cards.router)
    app.include_router(chat.router)

    # Se monta al final: captura todo lo que no sea /api y sirve la exportación de Next.js.
    app.mount(
        "/",
        StaticFiles(directory=static_dir, html=True, check_dir=False),
        name="frontend",
    )
    return app


app = create_app()
