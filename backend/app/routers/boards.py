from fastapi import APIRouter, HTTPException, status

from app.database import (
    ActivityData,
    BoardData,
    BoardSummary,
    ColumnNotRemovableError,
    add_member,
    board_role,
    column_title,
    create_board,
    create_column,
    delete_board,
    delete_column,
    find_user,
    find_user_by_username,
    list_activity,
    list_boards,
    read_board,
    record_activity,
    remove_member,
    rename_board,
    rename_column,
    reorder_column,
    write_transaction,
)
from app.routers.dependencies import (
    CurrentBoardId,
    CurrentUser,
    DbConnection,
    OwnedBoardId,
    required_text,
)
from app.schemas import BoardName, ColumnMove, ColumnTitle, MemberAdd

router = APIRouter(prefix="/api/boards", tags=["boards"])

EMPTY_BOARD_NAME = "El nombre del tablero no puede estar vacío."
EMPTY_COLUMN_NAME = "El nombre no puede estar vacío."


@router.get("")
def get_boards(user: CurrentUser, connection: DbConnection) -> list[BoardSummary]:
    return list_boards(connection, user["id"])


@router.post("", status_code=status.HTTP_201_CREATED)
def add_board(
    payload: BoardName, user: CurrentUser, connection: DbConnection
) -> BoardData:
    name = required_text(payload.name, EMPTY_BOARD_NAME)
    with write_transaction(connection):
        board_id = create_board(connection, user["id"], name)
        record_activity(connection, board_id, user["id"], "creó el tablero")
    return read_board(connection, board_id)


@router.get("/{board_id}")
def get_board(board_id: CurrentBoardId, connection: DbConnection) -> BoardData:
    return read_board(connection, board_id)


@router.get("/{board_id}/activity")
def get_activity(
    board_id: CurrentBoardId, connection: DbConnection
) -> list[ActivityData]:
    return list_activity(connection, board_id)


@router.patch("/{board_id}")
def edit_board(
    payload: BoardName,
    board_id: OwnedBoardId,
    user: CurrentUser,
    connection: DbConnection,
) -> BoardData:
    name = required_text(payload.name, EMPTY_BOARD_NAME)
    with write_transaction(connection):
        rename_board(connection, board_id, name)
        record_activity(
            connection, board_id, user["id"], f"cambió el nombre del tablero a «{name}»"
        )
    return read_board(connection, board_id)


@router.delete("/{board_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_board(board_id: OwnedBoardId, connection: DbConnection) -> None:
    with write_transaction(connection):
        delete_board(connection, board_id)


@router.post("/{board_id}/members", status_code=status.HTTP_201_CREATED)
def share_board(
    payload: MemberAdd,
    board_id: OwnedBoardId,
    user: CurrentUser,
    connection: DbConnection,
) -> BoardData:
    with write_transaction(connection):
        member = find_user_by_username(connection, payload.username)
        if member is None:
            raise HTTPException(status_code=404, detail="No existe el usuario.")
        if not add_member(connection, board_id, member["id"]):
            raise HTTPException(
                status_code=409, detail="El usuario ya tiene acceso al tablero."
            )
        record_activity(
            connection,
            board_id,
            user["id"],
            f"compartió el tablero con {payload.username}",
        )
    return read_board(connection, board_id)


@router.delete(
    "/{board_id}/members/{member_id}", status_code=status.HTTP_204_NO_CONTENT
)
def unshare_board(
    member_id: str,
    board_id: CurrentBoardId,
    user: CurrentUser,
    connection: DbConnection,
) -> None:
    """El propietario retira a cualquiera; los demás solo pueden abandonar el tablero."""
    if (
        member_id != user["id"]
        and board_role(connection, board_id, user["id"]) != "owner"
    ):
        raise HTTPException(
            status_code=403,
            detail="Solo el propietario puede retirar a otras personas.",
        )
    with write_transaction(connection):
        member = find_user(connection, member_id)
        if member is None or not remove_member(connection, board_id, member_id):
            raise HTTPException(
                status_code=404, detail="El tablero no se comparte con ese usuario."
            )
        record_activity(
            connection,
            board_id,
            user["id"],
            "abandonó el tablero"
            if member_id == user["id"]
            else f"retiró el acceso a {member['username']}",
        )


@router.post("/{board_id}/columns", status_code=status.HTTP_201_CREATED)
def add_column(
    payload: ColumnTitle,
    board_id: CurrentBoardId,
    user: CurrentUser,
    connection: DbConnection,
) -> BoardData:
    title = required_text(payload.title, EMPTY_COLUMN_NAME)
    with write_transaction(connection):
        create_column(connection, board_id, title)
        record_activity(
            connection, board_id, user["id"], f"añadió la columna «{title}»"
        )
    return read_board(connection, board_id)


@router.patch("/{board_id}/columns/{column_id}")
def edit_column(
    column_id: str,
    payload: ColumnTitle,
    board_id: CurrentBoardId,
    user: CurrentUser,
    connection: DbConnection,
) -> BoardData:
    title = required_text(payload.title, EMPTY_COLUMN_NAME)
    with write_transaction(connection):
        old_title = column_title(connection, board_id, column_id)
        if old_title is None:
            raise HTTPException(status_code=404, detail="No existe la columna.")
        rename_column(connection, board_id, column_id, title)
        record_activity(
            connection,
            board_id,
            user["id"],
            f"cambió el nombre de la columna «{old_title}» a «{title}»",
        )
    return read_board(connection, board_id)


@router.put("/{board_id}/columns/{column_id}/position")
def move_column(
    column_id: str,
    payload: ColumnMove,
    board_id: CurrentBoardId,
    user: CurrentUser,
    connection: DbConnection,
) -> BoardData:
    try:
        with write_transaction(connection):
            reorder_column(connection, board_id, column_id, payload.position)
            title = column_title(connection, board_id, column_id)
            record_activity(
                connection, board_id, user["id"], f"movió la columna «{title}»"
            )
    except LookupError as error:
        raise HTTPException(status_code=404, detail=str(error)) from error
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    return read_board(connection, board_id)


@router.delete("/{board_id}/columns/{column_id}")
def remove_column(
    column_id: str,
    board_id: CurrentBoardId,
    user: CurrentUser,
    connection: DbConnection,
) -> BoardData:
    try:
        with write_transaction(connection):
            title = column_title(connection, board_id, column_id)
            delete_column(connection, board_id, column_id)
            record_activity(
                connection, board_id, user["id"], f"eliminó la columna «{title}»"
            )
    except LookupError as error:
        raise HTTPException(status_code=404, detail=str(error)) from error
    except ColumnNotRemovableError as error:
        raise HTTPException(status_code=409, detail=str(error)) from error
    return read_board(connection, board_id)
