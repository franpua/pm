from fastapi import APIRouter, HTTPException, Request, Response, status

from app.database import find_user_by_username, find_username
from app.routers.dependencies import CurrentUserId, DbConnection
from app.schemas import LoginRequest
from app.security import verify_password
from app.sessions import SESSION_COOKIE, SESSION_MAX_AGE, create_session, end_session

router = APIRouter(prefix="/api/auth", tags=["auth"])

# secure=False porque la aplicación se sirve por HTTP en localhost (ver README).
COOKIE_OPTIONS = {"httponly": True, "samesite": "lax", "secure": False, "path": "/"}


@router.post("/login")
def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    connection: DbConnection,
) -> dict[str, str]:
    user = find_user_by_username(connection, payload.username)
    if user is None or not verify_password(payload.password, user["password_hash"]):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="El usuario o la contraseña no son correctos.",
        )

    session_id = create_session(request.app.state.sessions, user["id"])
    response.set_cookie(
        key=SESSION_COOKIE,
        value=session_id,
        max_age=SESSION_MAX_AGE,
        **COOKIE_OPTIONS,
    )
    return {"username": user["username"]}


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(request: Request, response: Response) -> Response:
    end_session(request.app.state.sessions, request.cookies.get(SESSION_COOKIE))
    response.delete_cookie(key=SESSION_COOKIE, **COOKIE_OPTIONS)
    response.status_code = status.HTTP_204_NO_CONTENT
    return response


@router.get("/me")
def current_user(user_id: CurrentUserId, connection: DbConnection) -> dict[str, str]:
    username = find_username(connection, user_id)
    if username is None:
        raise HTTPException(status_code=401, detail="La sesión ya no es válida.")
    return {"username": username}
