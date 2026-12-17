import logging
import secrets
import sqlite3
import time
from collections.abc import Iterator
from contextlib import asynccontextmanager, closing
from pathlib import Path
from typing import Annotated

from fastapi import Depends, FastAPI, HTTPException, Request, Response, status
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import ValidationError
from starlette.concurrency import run_in_threadpool

from app.chat import InvalidChatActions, apply_chat_actions
from app.database import (
    BoardData,
    connect,
    create_card,
    database_path_from_environment,
    initialize_database,
    normalize_card_positions,
    read_board,
    reorder_card,
    update_card,
    write_transaction,
)
from app.openrouter import (
    OpenRouterConfigurationError,
    OpenRouterConnectionError,
    OpenRouterInvalidResponseError,
    OpenRouterProviderError,
    check_arithmetic,
    complete_chat,
)
from app.schemas import (
    CardCreate,
    CardMove,
    CardUpdate,
    ChatCompletionOutput,
    ChatRequest,
    ColumnUpdate,
    LoginRequest,
)
from app.security import verify_password

STATIC_DIR = Path(__file__).parent.parent / "static"
SESSION_COOKIE = "pm_session"
SESSION_MAX_AGE = 60 * 60 * 12

logger = logging.getLogger(__name__)


def session_expired(created_at: float) -> bool:
    return time.monotonic() - created_at > SESSION_MAX_AGE


def get_board_id(connection: sqlite3.Connection, user_id: str) -> str:
    board = connection.execute(
        "SELECT id FROM boards WHERE user_id = ?", (user_id,)
    ).fetchone()
    if board is None:
        raise HTTPException(status_code=404, detail="No existe el tablero del usuario.")
    return board["id"]


def load_board(connection: sqlite3.Connection, user_id: str) -> BoardData:
    try:
        return read_board(connection, user_id)
    except LookupError as error:
        raise HTTPException(
            status_code=404, detail="No existe el tablero del usuario."
        ) from error


def create_app(
    database_path: Path | None = None, static_dir: Path = STATIC_DIR
) -> FastAPI:
    resolved_database_path = database_path or database_path_from_environment()

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        app.state.database_path = resolved_database_path
        # session_id -> (user_id, hora de creación); caducan igual que la cookie.
        app.state.sessions = {}
        initialize_database(resolved_database_path)
        yield
        app.state.sessions.clear()

    app = FastAPI(title="Project Manager API", lifespan=lifespan)

    @app.exception_handler(sqlite3.Error)
    async def handle_database_error(
        request: Request, error: sqlite3.Error
    ) -> JSONResponse:
        logger.exception("Error de base de datos en %s %s", request.method, request.url.path)
        # Bloqueos y fallos de disco son transitorios; el resto indica un fallo interno.
        if isinstance(error, sqlite3.OperationalError):
            return JSONResponse(
                status_code=503,
                content={"detail": "La base de datos no está disponible. Inténtalo de nuevo."},
            )
        return JSONResponse(
            status_code=500,
            content={"detail": "Se produjo un error al guardar o leer los datos."},
        )

    def get_connection(request: Request) -> Iterator[sqlite3.Connection]:
        connection = connect(request.app.state.database_path)
        try:
            yield connection
        finally:
            connection.close()

    def get_current_user_id(request: Request) -> str:
        session_id = request.cookies.get(SESSION_COOKIE)
        session = request.app.state.sessions.get(session_id)
        if session is not None and session_expired(session[1]):
            # pop tolera que otra petición concurrente ya la haya borrado.
            request.app.state.sessions.pop(session_id, None)
            session = None
        if session is None:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Inicia sesión para continuar.",
            )
        return session[0]

    @app.get("/api/health")
    def health_check() -> dict[str, str]:
        return {"status": "ok"}

    @app.post("/api/ai/check")
    async def check_ai_connection(
        user_id: Annotated[str, Depends(get_current_user_id)],
    ) -> dict[str, str]:
        try:
            answer = await check_arithmetic()
        except OpenRouterConfigurationError as error:
            raise HTTPException(status_code=503, detail=str(error)) from error
        except (
            OpenRouterConnectionError,
            OpenRouterProviderError,
            OpenRouterInvalidResponseError,
        ) as error:
            raise HTTPException(status_code=502, detail=str(error)) from error
        return {"answer": answer}

    @app.post("/api/chat")
    async def chat(
        payload: ChatRequest,
        user_id: Annotated[str, Depends(get_current_user_id)],
        connection: Annotated[sqlite3.Connection, Depends(get_connection)],
    ) -> dict[str, object]:
        # La ruta es async para esperar a OpenRouter; las llamadas a SQLite son
        # bloqueantes (BEGIN IMMEDIATE puede esperar un bloqueo) y van al pool de hilos.
        board = await run_in_threadpool(load_board, connection, user_id)
        try:
            raw_output = await complete_chat(
                payload.message, payload.history, board
            )
            output = ChatCompletionOutput.model_validate(raw_output)
        except OpenRouterConfigurationError as error:
            raise HTTPException(status_code=503, detail=str(error)) from error
        except (
            OpenRouterConnectionError,
            OpenRouterProviderError,
            OpenRouterInvalidResponseError,
            ValidationError,
        ) as error:
            raise HTTPException(
                status_code=502,
                detail="La IA devolvió una respuesta no válida o no disponible.",
            ) from error

        try:
            updated_board = await run_in_threadpool(
                apply_chat_actions, connection, user_id, output.actions
            )
        except InvalidChatActions as error:
            raise HTTPException(status_code=502, detail=str(error)) from error
        return {"reply": output.reply, "board": updated_board}

    @app.post("/api/auth/login")
    def login(
        payload: LoginRequest, request: Request, response: Response
    ) -> dict[str, str]:
        with closing(connect(request.app.state.database_path)) as connection:
            user = connection.execute(
                "SELECT id, username, password_hash FROM users WHERE username = ?",
                (payload.username,),
            ).fetchone()
        if user is None or not verify_password(payload.password, user["password_hash"]):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="El usuario o la contraseña no son correctos.",
            )

        sessions = request.app.state.sessions
        # Se recorre una copia: otras peticiones pueden modificar el diccionario a la vez.
        for expired_id, (_, created_at) in list(sessions.items()):
            if session_expired(created_at):
                sessions.pop(expired_id, None)
        session_id = secrets.token_urlsafe(32)
        sessions[session_id] = (user["id"], time.monotonic())
        response.set_cookie(
            key=SESSION_COOKIE,
            value=session_id,
            max_age=SESSION_MAX_AGE,
            httponly=True,
            samesite="lax",
            secure=False,
            path="/",
        )
        return {"username": user["username"]}

    @app.post("/api/auth/logout", status_code=status.HTTP_204_NO_CONTENT)
    def logout(request: Request, response: Response) -> Response:
        session_id = request.cookies.get(SESSION_COOKIE)
        if session_id is not None:
            request.app.state.sessions.pop(session_id, None)
        response.delete_cookie(
            key=SESSION_COOKIE,
            httponly=True,
            samesite="lax",
            secure=False,
            path="/",
        )
        response.status_code = status.HTTP_204_NO_CONTENT
        return response

    @app.get("/api/auth/me")
    def current_user(
        user_id: Annotated[str, Depends(get_current_user_id)],
        connection: Annotated[sqlite3.Connection, Depends(get_connection)],
    ) -> dict[str, str]:
        user = connection.execute(
            "SELECT username FROM users WHERE id = ?", (user_id,)
        ).fetchone()
        if user is None:
            raise HTTPException(status_code=401, detail="La sesión ya no es válida.")
        return {"username": user["username"]}

    @app.get("/api/board")
    def get_board(
        user_id: Annotated[str, Depends(get_current_user_id)],
        connection: Annotated[sqlite3.Connection, Depends(get_connection)],
    ) -> BoardData:
        return load_board(connection, user_id)

    @app.patch("/api/columns/{column_id}")
    def rename_column(
        column_id: str,
        payload: ColumnUpdate,
        user_id: Annotated[str, Depends(get_current_user_id)],
        connection: Annotated[sqlite3.Connection, Depends(get_connection)],
    ) -> dict[str, object]:
        title = payload.title.strip()
        if not title:
            raise HTTPException(status_code=422, detail="El nombre no puede estar vacío.")
        board_id = get_board_id(connection, user_id)
        with write_transaction(connection):
            result = connection.execute(
                "UPDATE columns SET title = ? WHERE id = ? AND board_id = ?",
                (title, column_id, board_id),
            )
        if result.rowcount == 0:
            raise HTTPException(status_code=404, detail="No existe la columna.")
        return load_board(connection, user_id)

    @app.post("/api/columns/{column_id}/cards", status_code=status.HTTP_201_CREATED)
    def add_card(
        column_id: str,
        payload: CardCreate,
        user_id: Annotated[str, Depends(get_current_user_id)],
        connection: Annotated[sqlite3.Connection, Depends(get_connection)],
    ) -> dict[str, object]:
        title = payload.title.strip()
        if not title:
            raise HTTPException(
                status_code=422, detail="El título de la tarjeta no puede estar vacío."
            )
        board_id = get_board_id(connection, user_id)
        try:
            with write_transaction(connection):
                create_card(
                    connection,
                    board_id,
                    column_id,
                    title,
                    payload.details.strip(),
                )
        except LookupError as error:
            raise HTTPException(status_code=404, detail=str(error)) from error
        return load_board(connection, user_id)

    @app.patch("/api/cards/{card_id}")
    def edit_card(
        card_id: str,
        payload: CardUpdate,
        user_id: Annotated[str, Depends(get_current_user_id)],
        connection: Annotated[sqlite3.Connection, Depends(get_connection)],
    ) -> dict[str, object]:
        changes = payload.model_dump(exclude_unset=True)
        if not changes:
            raise HTTPException(status_code=422, detail="Indica algún campo para editar.")
        if any(value is None for value in changes.values()):
            raise HTTPException(
                status_code=422, detail="Los campos no pueden ser nulos."
            )
        if "title" in changes:
            changes["title"] = changes["title"].strip()
            if not changes["title"]:
                raise HTTPException(
                    status_code=422, detail="El título no puede estar vacío."
                )
        if "details" in changes and changes["details"] is not None:
            changes["details"] = changes["details"].strip()
        board_id = get_board_id(connection, user_id)
        with write_transaction(connection):
            updated = update_card(connection, board_id, card_id, changes)
        if not updated:
            raise HTTPException(status_code=404, detail="No existe la tarjeta.")
        return load_board(connection, user_id)

    @app.delete("/api/cards/{card_id}")
    def delete_card(
        card_id: str,
        user_id: Annotated[str, Depends(get_current_user_id)],
        connection: Annotated[sqlite3.Connection, Depends(get_connection)],
    ) -> dict[str, object]:
        board_id = get_board_id(connection, user_id)
        with write_transaction(connection):
            card = connection.execute(
                """
                SELECT cards.column_id
                FROM cards
                JOIN columns ON columns.id = cards.column_id
                WHERE cards.id = ? AND columns.board_id = ?
                """,
                (card_id, board_id),
            ).fetchone()
            if card is None:
                raise HTTPException(status_code=404, detail="No existe la tarjeta.")
            card_ids = [
                row["id"]
                for row in connection.execute(
                    """
                    SELECT id FROM cards
                    WHERE column_id = ? AND id != ?
                    ORDER BY position
                    """,
                    (card["column_id"], card_id),
                ).fetchall()
            ]
            connection.execute("DELETE FROM cards WHERE id = ?", (card_id,))
            normalize_card_positions(connection, card["column_id"], card_ids)
        return load_board(connection, user_id)

    @app.put("/api/cards/{card_id}/position")
    def move_card(
        card_id: str,
        payload: CardMove,
        user_id: Annotated[str, Depends(get_current_user_id)],
        connection: Annotated[sqlite3.Connection, Depends(get_connection)],
    ) -> dict[str, object]:
        board_id = get_board_id(connection, user_id)
        try:
            with write_transaction(connection):
                reorder_card(
                    connection,
                    board_id,
                    card_id,
                    payload.column_id,
                    payload.position,
                )
        except LookupError as error:
            raise HTTPException(status_code=404, detail=str(error)) from error
        except ValueError as error:
            raise HTTPException(status_code=422, detail=str(error)) from error
        return load_board(connection, user_id)

    app.mount(
        "/",
        StaticFiles(directory=static_dir, html=True, check_dir=False),
        name="frontend",
    )
    return app


app = create_app()
