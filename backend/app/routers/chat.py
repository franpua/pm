from fastapi import APIRouter, Depends, HTTPException
from pydantic import ValidationError
from starlette.concurrency import run_in_threadpool

from app.ai.actions import InvalidChatActions, apply_chat_actions
from app.ai.openrouter import (
    OpenRouterConfigurationError,
    OpenRouterError,
    check_arithmetic,
    complete_chat,
)
from app.database import read_board
from app.routers.dependencies import (
    BOARD_NOT_FOUND,
    CurrentBoardId,
    CurrentUser,
    DbConnection,
    get_current_user,
)
from app.schemas import ChatCompletionOutput, ChatRequest

router = APIRouter(prefix="/api", tags=["ai"])


@router.post("/ai/check", dependencies=[Depends(get_current_user)])
async def check_ai_connection() -> dict[str, str]:
    """Diagnóstico manual de OpenRouter; la interfaz no lo usa y consume cuota."""
    try:
        answer = await check_arithmetic()
    except OpenRouterConfigurationError as error:
        raise HTTPException(status_code=503, detail=str(error)) from error
    except OpenRouterError as error:
        raise HTTPException(status_code=502, detail=str(error)) from error
    return {"answer": answer}


@router.post("/boards/{board_id}/chat")
async def chat(
    payload: ChatRequest,
    board_id: CurrentBoardId,
    user: CurrentUser,
    connection: DbConnection,
) -> dict[str, object]:
    # La ruta es async para esperar a OpenRouter; las llamadas a SQLite son
    # bloqueantes (BEGIN IMMEDIATE puede esperar un bloqueo) y van al pool de hilos.
    board = await run_in_threadpool(read_board, connection, board_id)
    try:
        raw_output = await complete_chat(payload.message, payload.history, board)
        output = ChatCompletionOutput.model_validate(raw_output)
    except OpenRouterConfigurationError as error:
        raise HTTPException(status_code=503, detail=str(error)) from error
    except (OpenRouterError, ValidationError) as error:
        raise HTTPException(
            status_code=502,
            detail="La IA devolvió una respuesta no válida o no disponible.",
        ) from error

    try:
        updated_board = await run_in_threadpool(
            apply_chat_actions, connection, board_id, user["id"], output.actions
        )
    except InvalidChatActions as error:
        raise HTTPException(status_code=502, detail=str(error)) from error
    except LookupError as error:
        # Se eliminó el tablero o se retiró el acceso mientras respondía el modelo.
        raise HTTPException(status_code=404, detail=BOARD_NOT_FOUND) from error
    return {"reply": output.reply, "board": updated_board}
