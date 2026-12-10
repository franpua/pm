import sqlite3
from collections.abc import Sequence

from app.database import (
    BoardData,
    create_card,
    read_board,
    reorder_card,
    update_card,
    write_transaction,
)
from app.schemas import ChatAction, CreateCardAction, EditCardAction, MoveCardAction


class InvalidChatActions(Exception):
    pass


def _validate_actions(
    connection: sqlite3.Connection,
    user_id: str,
    actions: Sequence[ChatAction],
) -> tuple[str, list[ChatAction]]:
    board_row = connection.execute(
        "SELECT id FROM boards WHERE user_id = ?", (user_id,)
    ).fetchone()
    if board_row is None:
        raise LookupError("El usuario no tiene un tablero.")
    board_id = board_row["id"]
    board = read_board(connection, user_id)
    columns = {
        column["id"]: list(column["cardIds"]) for column in board["columns"]
    }
    known_card_ids = set(board["cards"])
    prepared: list[ChatAction] = []

    for action in actions:
        if isinstance(action, CreateCardAction):
            title = action.title.strip()
            if not title:
                raise InvalidChatActions("La IA propuso una tarjeta sin título.")
            if action.column_id not in columns:
                raise InvalidChatActions(
                    "La IA hizo referencia a una columna que no existe."
                )
            normalized = action.model_copy(
                update={"title": title, "details": action.details.strip()}
            )
            columns[action.column_id].append(f"\0new-{len(prepared)}")
        elif isinstance(action, EditCardAction):
            if action.card_id not in known_card_ids:
                raise InvalidChatActions(
                    "La IA hizo referencia a una tarjeta que no existe."
                )
            updates: dict[str, str] = {}
            if action.title is not None:
                title = action.title.strip()
                if not title:
                    raise InvalidChatActions(
                        "La IA propuso un título de tarjeta vacío."
                    )
                updates["title"] = title
            if action.details is not None:
                updates["details"] = action.details.strip()
            normalized = action.model_copy(update=updates)
        elif isinstance(action, MoveCardAction):
            if action.column_id not in columns:
                raise InvalidChatActions(
                    "La IA hizo referencia a una columna que no existe."
                )
            source_column_id = next(
                (
                    column_id
                    for column_id, card_ids in columns.items()
                    if action.card_id in card_ids
                ),
                None,
            )
            if source_column_id is None:
                raise InvalidChatActions(
                    "La IA hizo referencia a una tarjeta que no existe."
                )

            columns[source_column_id].remove(action.card_id)
            target_cards = columns[action.column_id]
            position = (
                len(target_cards) if action.position is None else action.position
            )
            if position > len(target_cards):
                raise InvalidChatActions(
                    "La IA propuso una posición fuera del rango de la columna."
                )
            target_cards.insert(position, action.card_id)
            normalized = action.model_copy(update={"position": position})
        else:
            raise InvalidChatActions("La IA propuso una acción no permitida.")

        prepared.append(normalized)
    return board_id, prepared


def apply_chat_actions(
    connection: sqlite3.Connection,
    user_id: str,
    actions: Sequence[ChatAction],
) -> BoardData:
    if not actions:
        return read_board(connection, user_id)

    with write_transaction(connection):
        board_id, prepared = _validate_actions(connection, user_id, actions)
        for action in prepared:
            if isinstance(action, CreateCardAction):
                create_card(
                    connection,
                    board_id,
                    action.column_id,
                    action.title.strip(),
                    action.details.strip(),
                )
            elif isinstance(action, EditCardAction):
                changes = {
                    field: value.strip()
                    for field, value in (
                        ("title", action.title),
                        ("details", action.details),
                    )
                    if value is not None
                }
                if not update_card(
                    connection, board_id, action.card_id, changes
                ):
                    raise InvalidChatActions(
                        "La tarjeta que la IA intentó editar ya no existe."
                    )
            elif isinstance(action, MoveCardAction):
                if action.position is None:
                    raise InvalidChatActions(
                        "La IA no especificó una posición de movimiento."
                    )
                try:
                    reorder_card(
                        connection,
                        board_id,
                        action.card_id,
                        action.column_id,
                        action.position,
                    )
                except (LookupError, ValueError) as error:
                    raise InvalidChatActions(
                        "La IA propuso un movimiento que no se puede aplicar."
                    ) from error
    return read_board(connection, user_id)
