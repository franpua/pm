from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.main import create_app
from tests.support import login, register


@pytest.fixture
def database_path(tmp_path: Path) -> Path:
    return tmp_path / "kanban.sqlite3"


@pytest.fixture
def static_dir(tmp_path: Path) -> Path:
    directory = tmp_path / "static"
    directory.mkdir()
    (directory / "index.html").write_text("<h1>Tablero Kanban</h1>")
    return directory


@pytest.fixture
def client(database_path: Path, static_dir: Path) -> Iterator[TestClient]:
    app = create_app(database_path, static_dir)
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture
def ana(client: TestClient) -> Iterator[TestClient]:
    """Navegador de ``ana``; ``client`` queda con la sesión del propietario."""
    browser = TestClient(client.app)
    register(browser, "ana")
    login(client)
    yield browser
    browser.close()
