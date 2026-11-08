from pathlib import Path

import pytest

from fastapi.testclient import TestClient

from app.main import app, static_files

client = TestClient(app)


def test_health_endpoint() -> None:
    response = client.get("/api/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_root_serves_static_html(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    (tmp_path / "index.html").write_text("<h1>Kanban Studio</h1>")
    monkeypatch.setattr(static_files, "all_directories", [str(tmp_path)])

    response = client.get("/")

    assert response.status_code == 200
    assert "text/html" in response.headers["content-type"]
    assert "<h1>Kanban Studio</h1>" in response.text
