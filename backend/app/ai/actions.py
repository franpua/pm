"""Validación y aplicación de las acciones que propone la IA.

Todas las acciones se validan primero contra una copia del tablero (simulando el
efecto de las anteriores) y solo después se aplican en una única transacción: o
se aplican todas o ninguna.
"""

import sqlite3
from collections.abc import Sequence

from app.database import (
    BoardData,
    SubtaskLimitError,
    board_role,
    create_card,
    create_subtask,
    describe_added_subtasks,
    describe_created_card,
    describe_edited_card,
    describe_moved_card,
    read_board,
    record_activity,
    reorder_card,
    update_card,
    write_transaction,
)
from app.schemas import (
    AddSubtasksAction,
    ChatAction,
    CreateCardAction,
    EditCardAction,
    MoveCardAction,
)


class InvalidChatActions(Exception):
    pass


class _BoardSimulation:
    """Estado mínimo del tablero para validar una secuencia de acciones."""

    def __init__(self, board: BoardData) -> None:
        self.columns = {
            column["id"]: list(column["cardIds"]) for column in board["columns"]
        }
        self.card_ids = set(board["cards"])
        self.member_ids = {member["id"] for member in board["members"]}
        self.created = 0

    def require_column(self, column_id: str) -> list[str]:
        if column_id not in self.columns:
            raise InvalidChatActions(
                "La IA hizo referencia a una columna que no existe."
            )
        return self.columns[column_id]

    def require_member(self, assignee_id: str | None) -> None:
        if assignee_id is not None and assignee_id not in self.member_ids:
            raise InvalidChatActions(
                "La IA propuso un responsable sin acceso al tablero."
            )

    def require_card(self, card_id: str) -> None:
        if card_id not in self.card_ids:
            raise InvalidChatActions(
                "La IA hizo referencia a una tarjeta que no existe."
            )

    def column_of(self, card_id: str) -> str:
        for column_id, card_ids in self.columns.items():
            if card_id in card_ids:
                return column_id
        raise InvalidChatActions("La IA hizo referencia a una tarjeta que no existe.")


def _prepare_create(
    simulation: _BoardSimulation, action: CreateCardAction
) -> CreateCardAction:
    title = action.title.strip()
    if not title:
        raise InvalidChatActions("La IA propuso una tarjeta sin título.")
    simulation.require_member(action.assignee_id)
    target_cards = simulation.require_column(action.column_id)
    # Marcador que ocupa su sitio para validar posiciones de acciones posteriores.
    target_cards.append(f"\0new-{simulation.created}")
    simulation.created += 1
    return action.model_copy(update={"title": title, "details": action.details.strip()})


def _prepare_edit(
    simulation: _BoardSimulation, action: EditCardAction
) -> EditCardAction:
    simulation.require_card(action.card_id)
    simulation.require_member(action.assignee_id)
    updates: dict[str, str] = {}
    if action.title is not None:
        updates["title"] = action.title.strip()
        if not updates["title"]:
            raise InvalidChatActions("La IA propuso un título de tarjeta vacío.")
    if action.details is not None:
        updates["details"] = action.details.strip()
    return action.model_copy(update=updates)


def _prepare_move(
    simulation: _BoardSimulation, action: MoveCardAction
) -> MoveCardAction:
    target_cards = simulation.require_column(action.column_id)
    source_column_id = simulation.column_of(action.card_id)
    simulation.columns[source_column_id].remove(action.card_id)
    position = len(target_cards) if action.position is None else action.position
    if position > len(target_cards):
        raise InvalidChatActions(
            "La IA propuso una posición fuera del rango de la columna."
        )
    target_cards.insert(position, action.card_id)
    return action.model_copy(update={"position": position})


def _prepare_actions(
    board: BoardData, actions: Sequence[ChatAction]
) -> list[ChatAction]:
    simulation = _BoardSimulation(board)
    prepared: list[ChatAction] = []
    for action in actions:
        if isinstance(action, CreateCardAction):
            prepared.append(_prepare_create(simulation, action))
        elif isinstance(action, EditCardAction):
            prepared.append(_prepare_edit(simulation, action))
        elif isinstance(action, MoveCardAction):
            prepared.append(_prepare_move(simulation, action))
        elif isinstance(action, AddSubtasksAction):
            simulation.require_card(action.card_id)
            prepared.append(action)
        else:
            raise InvalidChatActions("La IA propuso una acción no permitida.")
    return prepared


def _apply_action(
    connection: sqlite3.Connection, board_id: str, action: ChatAction
) -> str | None:
    """Aplica la acción y devuelve su descripción para el historial, si la merece."""
    if isinstance(action, CreateCardAction):
        card_id = create_card(
            connection,
            board_id,
            action.column_id,
            action.title,
            action.details,
            action.priority,
            action.due_date.isoformat() if action.due_date else None,
            action.assignee_id,
            action.labels or (),
        )
        return describe_created_card(connection, card_id)
    if isinstance(action, EditCardAction):
        changes = action.changes()
        if not update_card(connection, board_id, action.card_id, changes):
            raise InvalidChatActions(
                "La tarjeta que la IA intentó editar ya no existe."
            )
        return describe_edited_card(connection, action.card_id, changes)
    if isinstance(action, AddSubtasksAction):
        try:
            for title in action.titles:
                create_subtask(connection, action.card_id, title)
        except SubtaskLimitError as error:
            raise InvalidChatActions(str(error)) from error
        return describe_added_subtasks(connection, action.card_id, len(action.titles))
    if action.position is None:
        raise InvalidChatActions("La IA no especificó una posición de movimiento.")
    try:
        changed_column = reorder_card(
            connection, board_id, action.card_id, action.column_id, action.position
        )
    except (LookupError, ValueError) as error:
        raise InvalidChatActions(
            "La IA propuso un movimiento que no se puede aplicar."
        ) from error
    return describe_moved_card(connection, action.card_id) if changed_column else None


def apply_chat_actions(
    connection: sqlite3.Connection,
    board_id: str,
    user_id: str,
    actions: Sequence[ChatAction],
) -> BoardData:
    with write_transaction(connection):
        # El modelo tarda: mientras tanto puede haberse retirado el acceso.
        if board_role(connection, board_id, user_id) is None:
            raise LookupError("No existe el tablero.")
        # Se valida dentro de la transacción para que nadie cambie el tablero entre medias.
        prepared = _prepare_actions(read_board(connection, board_id), actions)
        for action in prepared:
            description = _apply_action(connection, board_id, action)
            if description:
                record_activity(
                    connection, board_id, user_id, f"{description} con el asistente"
                )
    return read_board(connection, board_id)
