from fastapi import APIRouter

from app.database import TaskData, list_tasks
from app.routers.dependencies import CurrentUser, DbConnection

router = APIRouter(prefix="/api/tasks", tags=["tasks"])


@router.get("")
def get_tasks(user: CurrentUser, connection: DbConnection) -> list[TaskData]:
    return list_tasks(connection, user["id"])
