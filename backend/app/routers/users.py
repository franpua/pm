"""Gestión de usuarios, solo para administradores."""

from fastapi import APIRouter, HTTPException, Request, status

from app.database import (
    LastAdminError,
    UsernameTakenError,
    UserSummary,
    create_user,
    delete_user,
    find_user,
    list_users,
    set_admin,
    set_password_hash,
    write_transaction,
)
from app.routers.auth import USERNAME_TAKEN
from app.routers.dependencies import CurrentAdmin, DbConnection
from app.schemas import UserCreate, UserUpdate
from app.security import hash_password
from app.sessions import end_user_sessions

router = APIRouter(prefix="/api/users", tags=["users"])

USER_NOT_FOUND = "No existe el usuario."
LAST_ADMIN = "Debe quedar al menos un administrador."


@router.get("")
def get_users(admin: CurrentAdmin, connection: DbConnection) -> list[UserSummary]:
    return list_users(connection)


@router.post("", status_code=status.HTTP_201_CREATED)
def add_user(
    payload: UserCreate, admin: CurrentAdmin, connection: DbConnection
) -> list[UserSummary]:
    password_hash = hash_password(payload.password)
    try:
        with write_transaction(connection):
            create_user(connection, payload.username, password_hash, payload.is_admin)
    except UsernameTakenError as error:
        raise HTTPException(status_code=409, detail=USERNAME_TAKEN) from error
    return list_users(connection)


@router.patch("/{user_id}")
def edit_user(
    user_id: str,
    payload: UserUpdate,
    request: Request,
    admin: CurrentAdmin,
    connection: DbConnection,
) -> list[UserSummary]:
    if user_id == admin["id"]:
        raise HTTPException(
            status_code=409,
            detail="No puedes cambiar tu propia cuenta desde la gestión de usuarios.",
        )
    password_hash = hash_password(payload.password) if payload.password else None
    try:
        with write_transaction(connection):
            if find_user(connection, user_id) is None:
                raise HTTPException(status_code=404, detail=USER_NOT_FOUND)
            if password_hash is not None:
                set_password_hash(connection, user_id, password_hash)
            if payload.is_admin is not None:
                set_admin(connection, user_id, payload.is_admin)
    except LastAdminError as error:
        raise HTTPException(status_code=409, detail=LAST_ADMIN) from error
    if password_hash is not None:
        end_user_sessions(request.app.state.sessions, user_id)
    return list_users(connection)


@router.delete("/{user_id}")
def remove_user(
    user_id: str, request: Request, admin: CurrentAdmin, connection: DbConnection
) -> list[UserSummary]:
    if user_id == admin["id"]:
        raise HTTPException(
            status_code=409, detail="No puedes eliminar tu propia cuenta."
        )
    try:
        with write_transaction(connection):
            deleted = delete_user(connection, user_id)
    except LastAdminError as error:
        raise HTTPException(status_code=409, detail=LAST_ADMIN) from error
    if not deleted:
        raise HTTPException(status_code=404, detail=USER_NOT_FOUND)
    end_user_sessions(request.app.state.sessions, user_id)
    return list_users(connection)
