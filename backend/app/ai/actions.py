"""Validación y aplicación de las acciones que propone la IA.

Todas las acciones se validan primero contra una copia del tablero (simulando el
efecto de las anteriores) y solo después se aplican en una única transacción: o
se aplican todas o ninguna.
"""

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


class _BoardSimulation:
    """Estado mínimo del tablero para validar una secuencia de acciones."""

    def __init__(self, board: BoardData) -> None:
        self.columns = {
            column["id"]: list(column["cardIds"]) for column in board["columns"]
        }
        self.card_ids = set(board["cards"])
        self.created = 0

    def require_column(self, column_id: str) -> list[str]:
        if column_id not in self.columns:
            raise InvalidChatActions("La IA hizo referencia a una columna que no existe.")
        return self.columns[column_id]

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
    target_cards = simulation.require_column(action.column_id)
    # Marcador que ocupa su sitio para validar posiciones de acciones posteriores.
    target_cards.append(f"\0new-{simulation.created}")
    simulation.created += 1
    return action.model_copy(update={"title": title, "details": action.details.strip()})


def _prepare_edit(
    simulation: _BoardSimulation, action: EditCardAction
) -> EditCardAction:
    if action.card_id not in simulation.card_ids:
        raise InvalidChatActions("La IA hizo referencia a una tarjeta que no existe.")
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
        else:
            raise InvalidChatActions("La IA propuso una acción no permitida.")
    return prepared


def _apply_action(
    connection: sqlite3.Connection, board_id: str, action: ChatAction
) -> None:
    if isinstance(action, CreateCardAction):
        create_card(connection, board_id, action.column_id, action.title, action.details)
    elif isinstance(action, EditCardAction):
        changes = {
            field: value
            for field, value in (("title", action.title), ("details", action.details))
            if value is not None
        }
        if not update_card(connection, board_id, action.card_id, changes):
            raise InvalidChatActions("La tarjeta que la IA intentó editar ya no existe.")
    elif isinstance(action, MoveCardAction):
        if action.position is None:
            raise InvalidChatActions("La IA no especificó una posición de movimiento.")
        try:
            reorder_card(
                connection, board_id, action.card_id, action.column_id, action.position
            )
        except (LookupError, ValueError) as error:
            raise InvalidChatActions(
                "La IA propuso un movimiento que no se puede aplicar."
            ) from error


def apply_chat_actions(
    connection: sqlite3.Connection,
    board_id: str,
    actions: Sequence[ChatAction],
) -> BoardData:
    if not actions:
        return read_board(connection, board_id)

    with write_transaction(connection):
        # Se valida dentro de la transacción para que nadie cambie el tablero entre medias.
        prepared = _prepare_actions(read_board(connection, board_id), actions)
        for action in prepared:
            _apply_action(connection, board_id, action)
    return read_board(connection, board_id)
