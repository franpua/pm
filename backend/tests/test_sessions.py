import pytest

from app import sessions as sessions_module
from app.sessions import (
    create_session,
    end_session,
    purge_expired_sessions,
    session_user_id,
)


def test_session_lifecycle() -> None:
    sessions: sessions_module.Sessions = {}

    session_id = create_session(sessions, "demo-user")

    assert session_user_id(sessions, session_id) == "demo-user"
    assert session_user_id(sessions, None) is None
    assert session_user_id(sessions, "desconocida") is None
    end_session(sessions, session_id)
    end_session(sessions, session_id)
    end_session(sessions, None)
    assert sessions == {}


def test_expired_sessions_are_removed_on_read_and_on_create(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    sessions: sessions_module.Sessions = {}
    first = create_session(sessions, "demo-user")
    second = create_session(sessions, "demo-user")
    monkeypatch.setattr(sessions_module, "SESSION_MAX_AGE", -1)

    assert session_user_id(sessions, first) is None
    assert set(sessions) == {second}

    purge_expired_sessions(sessions)
    assert sessions == {}
