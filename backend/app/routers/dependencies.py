import sqlite3
from collections.abc import Iterator
from typing import Annotated

from fastapi import Depends, HTTPException, Request, status

from app.database import User, board_role, connect, find_user
from app.sessions import SESSION_COOKIE, session_user_id

BOARD_NOT_FOUND = "No existe el tablero."


def get_connection(request: Request) -> Iterator[sqlite3.Connection]:
    connection = connect(request.app.state.database_path)
    try:
        yield connection
    finally:
        connection.close()


DbConnection = Annotated[sqlite3.Connection, Depends(get_connection)]


# Dependencias síncronas: FastAPI las ejecuta en el pool de hilos, también en rutas async.
def get_current_user(request: Request, connection: DbConnection) -> User:
    user_id = session_user_id(
        request.app.state.sessions, request.cookies.get(SESSION_COOKIE)
    )
    # Se consulta en cada petición: la cuenta puede haberse eliminado o cambiado de rol.
    user = None if user_id is None else find_user(connection, user_id)
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Inicia sesión para continuar.",
        )
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]


def get_admin(user: CurrentUser) -> User:
    if not user["is_admin"]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Solo un administrador puede gestionar usuarios.",
        )
    return user


CurrentAdmin = Annotated[User, Depends(get_admin)]


def get_board_id(board_id: str, user: CurrentUser, connection: DbConnection) -> str:
    """Exige acceso al tablero de la ruta, propio o compartido; si no, 404."""
    if board_role(connection, board_id, user["id"]) is None:
        raise HTTPException(status_code=404, detail=BOARD_NOT_FOUND)
    return board_id


CurrentBoardId = Annotated[str, Depends(get_board_id)]


def get_owned_board_id(
    board_id: CurrentBoardId, user: CurrentUser, connection: DbConnection
) -> str:
    if board_role(connection, board_id, user["id"]) != "owner":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Solo el propietario del tablero puede hacer este cambio.",
        )
    return board_id


OwnedBoardId = Annotated[str, Depends(get_owned_board_id)]


def required_text(value: str, message: str) -> str:
    stripped = value.strip()
    if not stripped:
        raise HTTPException(status_code=422, detail=message)
    return stripped
