from fastapi import APIRouter, HTTPException, Request, Response, status

from app.database import (
    User,
    UsernameTakenError,
    create_user,
    find_user,
    find_user_by_username,
    set_password_hash,
    write_transaction,
)
from app.routers.dependencies import CurrentUser, DbConnection
from app.schemas import LoginRequest, PasswordChange, RegisterRequest
from app.security import hash_password, verify_password
from app.sessions import (
    SESSION_COOKIE,
    SESSION_MAX_AGE,
    create_session,
    end_session,
    end_user_sessions,
)

router = APIRouter(prefix="/api/auth", tags=["auth"])

USERNAME_TAKEN = "Ya existe un usuario con ese nombre."

# secure=False porque la aplicación se sirve por HTTP en localhost (ver README).
COOKIE_OPTIONS = {"httponly": True, "samesite": "lax", "secure": False, "path": "/"}


def _start_session(request: Request, response: Response, user_id: str) -> None:
    response.set_cookie(
        key=SESSION_COOKIE,
        value=create_session(request.app.state.sessions, user_id),
        max_age=SESSION_MAX_AGE,
        **COOKIE_OPTIONS,
    )


@router.post("/register", status_code=status.HTTP_201_CREATED)
def register(
    payload: RegisterRequest,
    request: Request,
    response: Response,
    connection: DbConnection,
) -> User:
    password_hash = hash_password(payload.password)
    try:
        with write_transaction(connection):
            user_id = create_user(connection, payload.username, password_hash)
    except UsernameTakenError as error:
        raise HTTPException(status_code=409, detail=USERNAME_TAKEN) from error
    _start_session(request, response, user_id)
    return {"id": user_id, "username": payload.username, "is_admin": False}


@router.post("/login")
def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    connection: DbConnection,
) -> User:
    credentials = find_user_by_username(connection, payload.username)
    user = None
    if credentials and verify_password(payload.password, credentials["password_hash"]):
        user = find_user(connection, credentials["id"])
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="El usuario o la contraseña no son correctos.",
        )
    _start_session(request, response, user["id"])
    return user


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(request: Request, response: Response) -> Response:
    end_session(request.app.state.sessions, request.cookies.get(SESSION_COOKIE))
    response.delete_cookie(key=SESSION_COOKIE, **COOKIE_OPTIONS)
    response.status_code = status.HTTP_204_NO_CONTENT
    return response


@router.get("/me")
def current_user(user: CurrentUser) -> User:
    return user


@router.put("/password", status_code=status.HTTP_204_NO_CONTENT)
def change_password(
    payload: PasswordChange,
    request: Request,
    user: CurrentUser,
    connection: DbConnection,
) -> None:
    credentials = find_user_by_username(connection, user["username"])
    if credentials is None or not verify_password(
        payload.current_password, credentials["password_hash"]
    ):
        # 422 y no 401: la sesión sigue siendo válida.
        raise HTTPException(
            status_code=422, detail="La contraseña actual no es correcta."
        )
    password_hash = hash_password(payload.new_password)
    with write_transaction(connection):
        set_password_hash(connection, user["id"], password_hash)
    end_user_sessions(
        request.app.state.sessions,
        user["id"],
        keep_session_id=request.cookies.get(SESSION_COOKIE),
    )
