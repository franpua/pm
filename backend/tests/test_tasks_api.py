from fastapi.testclient import TestClient

from tests.support import BOARD_URL, login


def task_ids(client: TestClient) -> list[str]:
    response = client.get("/api/tasks")
    assert response.status_code == 200
    return [task["id"] for task in response.json()]


def create_board(client: TestClient, name: str) -> tuple[str, list[str]]:
    board = client.post("/api/boards", json={"name": name}).json()
    return f"/api/boards/{board['id']}", [column["id"] for column in board["columns"]]


def create_card(client: TestClient, url: str, column_id: str, **card: object) -> str:
    response = client.post(f"{url}/columns/{column_id}/cards", json=card)
    assert response.status_code == 201
    column = next(c for c in response.json()["columns"] if c["id"] == column_id)
    return column["cardIds"][-1]


def test_tasks_require_authentication(client: TestClient) -> None:
    assert client.get("/api/tasks").status_code == 401


def test_tasks_gather_unfinished_cards_of_own_boards_by_urgency(
    client: TestClient,
) -> None:
    login(client)
    client.delete(BOARD_URL)
    home, home_columns = create_board(client, "Casa")
    work, work_columns = create_board(client, "Trabajo")
    undated = create_card(client, home, home_columns[0], title="Sin fecha")
    urgent = create_card(client, work, work_columns[1], title="Alta", priority="high")
    later = create_card(
        client, home, home_columns[0], title="Después", due_date="2030-02-01"
    )
    low = create_card(
        client,
        home,
        home_columns[0],
        title="Baja",
        due_date="2030-01-01",
        priority="low",
    )
    first = create_card(
        client, work, work_columns[1], title="Primera", due_date="2030-01-01"
    )
    # La última columna es trabajo terminado.
    create_card(client, work, work_columns[-1], title="Hecha", due_date="2020-01-01")

    assert task_ids(client) == [first, low, later, urgent, undated]
    assert client.get("/api/tasks").json()[0] == {
        "id": first,
        "title": "Primera",
        "priority": "medium",
        "due_date": "2030-01-01",
        "board_id": work.rsplit("/", 1)[-1],
        "board_name": "Trabajo",
        "column_title": "Análisis",
    }


def test_shared_boards_only_give_tasks_to_the_assignee(
    client: TestClient, ana: TestClient
) -> None:
    assert len(task_ids(client)) == 6
    assert task_ids(ana) == []

    client.post(f"{BOARD_URL}/members", json={"username": "ana"})
    assert task_ids(client) == []
    ana_id = ana.get("/api/auth/me").json()["id"]
    client.patch(f"{BOARD_URL}/cards/card-1", json={"assignee_id": ana_id})
    client.patch(f"{BOARD_URL}/cards/card-2", json={"assignee_id": "demo-user"})
    assert task_ids(ana) == ["card-1"]
    assert task_ids(client) == ["card-2"]

    # Al perder el acceso deja de tener tareas y el tablero vuelve a ser individual.
    client.delete(f"{BOARD_URL}/members/{ana_id}")
    assert task_ids(ana) == []
    assert len(task_ids(client)) == 6
