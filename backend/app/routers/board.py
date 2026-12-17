from fastapi import APIRouter, HTTPException, status

from app.database import (
    BoardData,
    create_card,
    delete_card,
    read_board,
    rename_column,
    reorder_card,
    update_card,
    write_transaction,
)
from app.routers.dependencies import CurrentBoardId, DbConnection
from app.schemas import CardCreate, CardMove, CardUpdate, ColumnUpdate

router = APIRouter(prefix="/api", tags=["board"])

CARD_NOT_FOUND = "No existe la tarjeta."


def _required_text(value: str, message: str) -> str:
    stripped = value.strip()
    if not stripped:
        raise HTTPException(status_code=422, detail=message)
    return stripped


@router.get("/board")
def get_board(board_id: CurrentBoardId, connection: DbConnection) -> BoardData:
    return read_board(connection, board_id)


@router.patch("/columns/{column_id}")
def rename_board_column(
    column_id: str,
    payload: ColumnUpdate,
    board_id: CurrentBoardId,
    connection: DbConnection,
) -> BoardData:
    title = _required_text(payload.title, "El nombre no puede estar vacío.")
    with write_transaction(connection):
        renamed = rename_column(connection, board_id, column_id, title)
    if not renamed:
        raise HTTPException(status_code=404, detail="No existe la columna.")
    return read_board(connection, board_id)


@router.post("/columns/{column_id}/cards", status_code=status.HTTP_201_CREATED)
def add_card(
    column_id: str,
    payload: CardCreate,
    board_id: CurrentBoardId,
    connection: DbConnection,
) -> BoardData:
    title = _required_text(
        payload.title, "El título de la tarjeta no puede estar vacío."
    )
    try:
        with write_transaction(connection):
            create_card(connection, board_id, column_id, title, payload.details.strip())
    except LookupError as error:
        raise HTTPException(status_code=404, detail=str(error)) from error
    return read_board(connection, board_id)


@router.patch("/cards/{card_id}")
def edit_card(
    card_id: str,
    payload: CardUpdate,
    board_id: CurrentBoardId,
    connection: DbConnection,
) -> BoardData:
    changes = payload.model_dump(exclude_unset=True)
    if not changes:
        raise HTTPException(status_code=422, detail="Indica algún campo para editar.")
    if any(value is None for value in changes.values()):
        raise HTTPException(status_code=422, detail="Los campos no pueden ser nulos.")
    if "title" in changes:
        changes["title"] = _required_text(
            changes["title"], "El título no puede estar vacío."
        )
    if "details" in changes:
        changes["details"] = changes["details"].strip()
    with write_transaction(connection):
        updated = update_card(connection, board_id, card_id, changes)
    if not updated:
        raise HTTPException(status_code=404, detail=CARD_NOT_FOUND)
    return read_board(connection, board_id)


@router.delete("/cards/{card_id}")
def remove_card(
    card_id: str, board_id: CurrentBoardId, connection: DbConnection
) -> BoardData:
    with write_transaction(connection):
        deleted = delete_card(connection, board_id, card_id)
    if not deleted:
        raise HTTPException(status_code=404, detail=CARD_NOT_FOUND)
    return read_board(connection, board_id)


@router.put("/cards/{card_id}/position")
def move_card(
    card_id: str,
    payload: CardMove,
    board_id: CurrentBoardId,
    connection: DbConnection,
) -> BoardData:
    try:
        with write_transaction(connection):
            reorder_card(
                connection, board_id, card_id, payload.column_id, payload.position
            )
    except LookupError as error:
        raise HTTPException(status_code=404, detail=str(error)) from error
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    return read_board(connection, board_id)
