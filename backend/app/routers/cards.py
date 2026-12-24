import sqlite3

from fastapi import APIRouter, HTTPException, status

from app.database import (
    BoardData,
    CommentData,
    SubtaskLimitError,
    board_role,
    card_exists,
    create_card,
    create_comment,
    create_subtask,
    delete_card,
    delete_comment,
    delete_subtask,
    describe_comment,
    describe_created_card,
    describe_deleted_card,
    describe_edited_card,
    describe_moved_card,
    describe_subtask,
    list_comments,
    read_board,
    record_activity,
    reorder_card,
    set_subtask_done,
    subtask_title,
    update_card,
    write_transaction,
)
from app.routers.dependencies import (
    CurrentBoardId,
    CurrentUser,
    DbConnection,
    required_text,
)
from app.schemas import (
    CardCreate,
    CardMove,
    CardUpdate,
    CommentCreate,
    SubtaskCreate,
    SubtaskUpdate,
)

router = APIRouter(prefix="/api/boards/{board_id}", tags=["cards"])

CARD_NOT_FOUND = "No existe la tarjeta."
NULLABLE_FIELDS = {"due_date", "assignee_id"}


def require_card(connection: sqlite3.Connection, board_id: str, card_id: str) -> None:
    if not card_exists(connection, board_id, card_id):
        raise HTTPException(status_code=404, detail=CARD_NOT_FOUND)


@router.post("/columns/{column_id}/cards", status_code=status.HTTP_201_CREATED)
def add_card(
    column_id: str,
    payload: CardCreate,
    board_id: CurrentBoardId,
    user: CurrentUser,
    connection: DbConnection,
) -> BoardData:
    title = required_text(
        payload.title, "El título de la tarjeta no puede estar vacío."
    )
    try:
        with write_transaction(connection):
            card_id = create_card(
                connection,
                board_id,
                column_id,
                title,
                payload.details.strip(),
                payload.priority,
                payload.due_date.isoformat() if payload.due_date else None,
                payload.assignee_id,
                payload.labels,
            )
            record_activity(
                connection,
                board_id,
                user["id"],
                describe_created_card(connection, card_id),
            )
    except LookupError as error:
        raise HTTPException(status_code=404, detail=str(error)) from error
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    return read_board(connection, board_id)


@router.patch("/cards/{card_id}")
def edit_card(
    card_id: str,
    payload: CardUpdate,
    board_id: CurrentBoardId,
    user: CurrentUser,
    connection: DbConnection,
) -> BoardData:
    changes = payload.model_dump(mode="json", exclude_unset=True)
    if not changes:
        raise HTTPException(status_code=422, detail="Indica algún campo para editar.")
    if any(
        value is None
        for field, value in changes.items()
        if field not in NULLABLE_FIELDS
    ):
        raise HTTPException(status_code=422, detail="Los campos no pueden ser nulos.")
    if "title" in changes:
        changes["title"] = required_text(
            changes["title"], "El título no puede estar vacío."
        )
    if "details" in changes:
        changes["details"] = changes["details"].strip()
    try:
        with write_transaction(connection):
            updated = update_card(connection, board_id, card_id, changes)
            if updated:
                record_activity(
                    connection,
                    board_id,
                    user["id"],
                    describe_edited_card(connection, card_id, changes),
                )
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    if not updated:
        raise HTTPException(status_code=404, detail=CARD_NOT_FOUND)
    return read_board(connection, board_id)


@router.delete("/cards/{card_id}")
def remove_card(
    card_id: str, board_id: CurrentBoardId, user: CurrentUser, connection: DbConnection
) -> BoardData:
    with write_transaction(connection):
        require_card(connection, board_id, card_id)
        description = describe_deleted_card(connection, card_id)
        delete_card(connection, board_id, card_id)
        record_activity(connection, board_id, user["id"], description)
    return read_board(connection, board_id)


@router.put("/cards/{card_id}/position")
def move_card(
    card_id: str,
    payload: CardMove,
    board_id: CurrentBoardId,
    user: CurrentUser,
    connection: DbConnection,
) -> BoardData:
    try:
        with write_transaction(connection):
            changed_column = reorder_card(
                connection, board_id, card_id, payload.column_id, payload.position
            )
            if changed_column:
                record_activity(
                    connection,
                    board_id,
                    user["id"],
                    describe_moved_card(connection, card_id),
                )
    except LookupError as error:
        raise HTTPException(status_code=404, detail=str(error)) from error
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    return read_board(connection, board_id)


@router.get("/cards/{card_id}/comments")
def get_comments(
    card_id: str, board_id: CurrentBoardId, connection: DbConnection
) -> list[CommentData]:
    require_card(connection, board_id, card_id)
    return list_comments(connection, card_id)


@router.post("/cards/{card_id}/comments", status_code=status.HTTP_201_CREATED)
def add_comment(
    card_id: str,
    payload: CommentCreate,
    board_id: CurrentBoardId,
    user: CurrentUser,
    connection: DbConnection,
) -> BoardData:
    body = required_text(payload.body, "El comentario no puede estar vacío.")
    with write_transaction(connection):
        require_card(connection, board_id, card_id)
        create_comment(connection, card_id, user["id"], body)
        record_activity(
            connection, board_id, user["id"], describe_comment(connection, card_id)
        )
    return read_board(connection, board_id)


@router.delete("/cards/{card_id}/comments/{comment_id}")
def remove_comment(
    card_id: str,
    comment_id: str,
    board_id: CurrentBoardId,
    user: CurrentUser,
    connection: DbConnection,
) -> BoardData:
    """Cada persona elimina sus comentarios; el propietario del tablero, cualquiera."""
    with write_transaction(connection):
        require_card(connection, board_id, card_id)
        authors = {
            comment["id"]: comment["author_id"]
            for comment in list_comments(connection, card_id)
        }
        if comment_id not in authors:
            raise HTTPException(status_code=404, detail="No existe el comentario.")
        if (
            authors[comment_id] != user["id"]
            and board_role(connection, board_id, user["id"]) != "owner"
        ):
            raise HTTPException(
                status_code=403,
                detail="Solo puedes eliminar tus propios comentarios.",
            )
        delete_comment(connection, comment_id)
        record_activity(
            connection,
            board_id,
            user["id"],
            describe_comment(connection, card_id, deleted=True),
        )
    return read_board(connection, board_id)


def require_subtask(
    connection: sqlite3.Connection, board_id: str, card_id: str, subtask_id: str
) -> str:
    """Comprueba que la subtarea es de la tarjeta de la ruta y devuelve su título."""
    require_card(connection, board_id, card_id)
    title = subtask_title(connection, card_id, subtask_id)
    if title is None:
        raise HTTPException(status_code=404, detail="No existe la subtarea.")
    return title


@router.post("/cards/{card_id}/subtasks", status_code=status.HTTP_201_CREATED)
def add_subtask(
    card_id: str,
    payload: SubtaskCreate,
    board_id: CurrentBoardId,
    user: CurrentUser,
    connection: DbConnection,
) -> BoardData:
    title = required_text(payload.title, "La subtarea no puede estar vacía.")
    try:
        with write_transaction(connection):
            require_card(connection, board_id, card_id)
            create_subtask(connection, card_id, title)
            record_activity(
                connection,
                board_id,
                user["id"],
                describe_subtask(connection, card_id, "añadió", title),
            )
    except SubtaskLimitError as error:
        raise HTTPException(status_code=409, detail=str(error)) from error
    return read_board(connection, board_id)


@router.patch("/cards/{card_id}/subtasks/{subtask_id}")
def edit_subtask(
    card_id: str,
    subtask_id: str,
    payload: SubtaskUpdate,
    board_id: CurrentBoardId,
    user: CurrentUser,
    connection: DbConnection,
) -> BoardData:
    with write_transaction(connection):
        title = require_subtask(connection, board_id, card_id, subtask_id)
        set_subtask_done(connection, subtask_id, payload.done)
        action = "completó" if payload.done else "reabrió"
        record_activity(
            connection,
            board_id,
            user["id"],
            describe_subtask(connection, card_id, action, title),
        )
    return read_board(connection, board_id)


@router.delete("/cards/{card_id}/subtasks/{subtask_id}")
def remove_subtask(
    card_id: str,
    subtask_id: str,
    board_id: CurrentBoardId,
    user: CurrentUser,
    connection: DbConnection,
) -> BoardData:
    with write_transaction(connection):
        title = require_subtask(connection, board_id, card_id, subtask_id)
        delete_subtask(connection, subtask_id)
        record_activity(
            connection,
            board_id,
            user["id"],
            describe_subtask(connection, card_id, "eliminó", title),
        )
    return read_board(connection, board_id)
