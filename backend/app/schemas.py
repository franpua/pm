from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

# Las respuestas del asistente vuelven en el historial; ambos límites deben coincidir.
MAX_REPLY_LENGTH = 4000


class LoginRequest(BaseModel):
    username: str = Field(min_length=1, max_length=100)
    password: str = Field(min_length=1, max_length=200)


class CardCreate(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    details: str = Field(default="", max_length=5000)


class CardUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str | None = Field(default=None, min_length=1, max_length=200)
    details: str | None = Field(default=None, max_length=5000)


class CardMove(BaseModel):
    column_id: str = Field(min_length=1)
    position: int = Field(ge=0)


class ColumnUpdate(BaseModel):
    title: str = Field(min_length=1, max_length=100)


class ChatMessage(BaseModel):
    model_config = ConfigDict(extra="forbid")

    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=MAX_REPLY_LENGTH)


class ChatRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    message: str = Field(min_length=1, max_length=2000)
    history: list[ChatMessage] = Field(default_factory=list, max_length=20)


class CreateCardAction(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: Literal["create_card"]
    column_id: str = Field(min_length=1)
    title: str = Field(min_length=1, max_length=200)
    details: str = Field(default="", max_length=5000)


class EditCardAction(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: Literal["edit_card"]
    card_id: str = Field(min_length=1)
    title: str | None = Field(default=None, min_length=1, max_length=200)
    details: str | None = Field(default=None, max_length=5000)

    @model_validator(mode="after")
    def require_changes(self) -> "EditCardAction":
        if self.title is None and self.details is None:
            raise ValueError("Indica al menos un campo para editar.")
        return self


class MoveCardAction(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: Literal["move_card"]
    card_id: str = Field(min_length=1)
    column_id: str = Field(min_length=1)
    position: int | None = Field(default=None, ge=0)


ChatAction = Annotated[
    CreateCardAction | EditCardAction | MoveCardAction,
    Field(discriminator="type"),
]


class ChatCompletionOutput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    reply: str = Field(min_length=1, max_length=MAX_REPLY_LENGTH)
    actions: list[ChatAction] = Field(default_factory=list, max_length=20)
