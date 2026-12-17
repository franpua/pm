import sqlite3
from collections.abc import Iterator
from typing import Annotated

from fastapi import Depends, HTTPException, Request, status

from app.database import connect, find_board_id
from app.sessions import SESSION_COOKIE, session_user_id

BOARD_NOT_FOUND = "No existe el tablero del usuario."


def get_connection(request: Request) -> Iterator[sqlite3.Connection]:
    connection = connect(request.app.state.database_path)
    try:
        yield connection
    finally:
        connection.close()


def get_current_user_id(request: Request) -> str:
    user_id = session_user_id(
        request.app.state.sessions, request.cookies.get(SESSION_COOKIE)
    )
    if user_id is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Inicia sesión para continuar.",
        )
    return user_id


DbConnection = Annotated[sqlite3.Connection, Depends(get_connection)]
CurrentUserId = Annotated[str, Depends(get_current_user_id)]


def get_board_id(user_id: CurrentUserId, connection: DbConnection) -> str:
    # Dependencia síncrona: FastAPI la ejecuta en el pool de hilos, también en rutas async.
    try:
        return find_board_id(connection, user_id)
    except LookupError as error:
        raise HTTPException(status_code=404, detail=BOARD_NOT_FOUND) from error


CurrentBoardId = Annotated[str, Depends(get_board_id)]
