"""Sesiones en memoria: se pierden al reiniciar y caducan como la cookie.

El almacén es un diccionario ``session_id -> (user_id, hora de creación)`` guardado
en ``app.state.sessions``. Varias peticiones lo usan a la vez desde el pool de
hilos, así que se usa ``pop(..., None)`` y se recorren copias.
"""

import secrets
import time

SESSION_COOKIE = "pm_session"
SESSION_MAX_AGE = 60 * 60 * 12

Sessions = dict[str, tuple[str, float]]


def session_expired(created_at: float) -> bool:
    return time.monotonic() - created_at > SESSION_MAX_AGE


def purge_expired_sessions(sessions: Sessions) -> None:
    for session_id, (_, created_at) in list(sessions.items()):
        if session_expired(created_at):
            sessions.pop(session_id, None)


def create_session(sessions: Sessions, user_id: str) -> str:
    purge_expired_sessions(sessions)
    session_id = secrets.token_urlsafe(32)
    sessions[session_id] = (user_id, time.monotonic())
    return session_id


def session_user_id(sessions: Sessions, session_id: str | None) -> str | None:
    """Devuelve el usuario de una sesión vigente; borra la sesión si ha caducado."""
    if session_id is None:
        return None
    session = sessions.get(session_id)
    if session is None:
        return None
    user_id, created_at = session
    if session_expired(created_at):
        # Otra petición concurrente puede haberla borrado ya.
        sessions.pop(session_id, None)
        return None
    return user_id


def end_session(sessions: Sessions, session_id: str | None) -> None:
    if session_id is not None:
        sessions.pop(session_id, None)


def end_user_sessions(
    sessions: Sessions, user_id: str, keep_session_id: str | None = None
) -> None:
    """Cierra las sesiones de un usuario, salvo la indicada."""
    for session_id, (session_user, _) in list(sessions.items()):
        if session_user == user_id and session_id != keep_session_id:
            sessions.pop(session_id, None)
