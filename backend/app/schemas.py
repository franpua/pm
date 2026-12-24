from datetime import date
from typing import Annotated, Literal

from pydantic import (
    AfterValidator,
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    model_validator,
)

# Las respuestas del asistente vuelven en el historial; ambos límites deben coincidir.
MAX_REPLY_LENGTH = 4000


# Los nombres se guardan en minúsculas: "Ana" y "ana" son la misma cuenta.
Username = Annotated[
    str,
    StringConstraints(strip_whitespace=True, to_lower=True, pattern=r"^[\w.-]{3,50}$"),
]
Password = Annotated[str, StringConstraints(min_length=8, max_length=200)]
Priority = Literal["low", "medium", "high"]
# En minúsculas, como los usuarios; la coma las separa en el formulario.
Label = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True,
        to_lower=True,
        min_length=1,
        max_length=30,
        pattern=r"^[^,\n]+$",
    ),
]
Labels = Annotated[
    list[Label],
    Field(max_length=10),
    AfterValidator(lambda labels: sorted(set(labels))),
]


# Al buscar una cuenta existente no se exige el formato de las nuevas.
LoginName = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True, to_lower=True, min_length=1, max_length=100
    ),
]


class LoginRequest(BaseModel):
    username: LoginName
    password: str = Field(min_length=1, max_length=200)


class RegisterRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    username: Username
    password: Password


class PasswordChange(BaseModel):
    current_password: str = Field(min_length=1, max_length=200)
    new_password: Password


class UserCreate(RegisterRequest):
    is_admin: bool = False


class UserUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    password: Password | None = None
    is_admin: bool | None = None

    @model_validator(mode="after")
    def require_changes(self) -> "UserUpdate":
        if self.password is None and self.is_admin is None:
            raise ValueError("Indica al menos un campo para editar.")
        return self


class MemberAdd(BaseModel):
    username: LoginName


class BoardName(BaseModel):
    name: str = Field(min_length=1, max_length=100)


class CardCreate(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    details: str = Field(default="", max_length=5000)
    priority: Priority = "medium"
    due_date: date | None = None
    assignee_id: str | None = None
    labels: Labels = Field(default_factory=list)


class CardUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str | None = Field(default=None, min_length=1, max_length=200)
    details: str | None = Field(default=None, max_length=5000)
    priority: Priority | None = None
    # Estos dos admiten null: quitan la fecha límite o el responsable.
    due_date: date | None = None
    assignee_id: str | None = None
    labels: Labels | None = None


class SubtaskCreate(BaseModel):
    title: str = Field(min_length=1, max_length=200)


class SubtaskUpdate(BaseModel):
    done: bool


class CommentCreate(BaseModel):
    body: str = Field(min_length=1, max_length=2000)


class CardMove(BaseModel):
    column_id: str = Field(min_length=1)
    position: int = Field(ge=0)


class ColumnTitle(BaseModel):
    title: str = Field(min_length=1, max_length=100)


class ColumnMove(BaseModel):
    position: int = Field(ge=0)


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
    priority: Priority = "medium"
    due_date: date | None = None
    assignee_id: str | None = None
    labels: Labels | None = None


class EditCardAction(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: Literal["edit_card"]
    card_id: str = Field(min_length=1)
    title: str | None = Field(default=None, min_length=1, max_length=200)
    details: str | None = Field(default=None, max_length=5000)
    # Los modelos suelen rellenar con null o [] lo que no usan: es "sin cambios".
    priority: Priority | None = None
    due_date: date | None = None
    assignee_id: str | None = None
    labels: Labels | None = None

    def changes(self) -> dict[str, str | list[str]]:
        changes = self.model_dump(
            mode="json", exclude={"type", "card_id"}, exclude_none=True
        )
        if not self.labels:
            changes.pop("labels", None)
        return changes

    @model_validator(mode="after")
    def require_changes(self) -> "EditCardAction":
        if not self.changes():
            raise ValueError("Indica al menos un campo para editar.")
        return self


class MoveCardAction(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: Literal["move_card"]
    card_id: str = Field(min_length=1)
    column_id: str = Field(min_length=1)
    position: int | None = Field(default=None, ge=0)


class AddSubtasksAction(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: Literal["add_subtasks"]
    card_id: str = Field(min_length=1)
    titles: list[
        Annotated[
            str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)
        ]
    ] = Field(min_length=1, max_length=20)


ChatAction = Annotated[
    CreateCardAction | EditCardAction | MoveCardAction | AddSubtasksAction,
    Field(discriminator="type"),
]


class ChatCompletionOutput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    reply: str = Field(min_length=1, max_length=MAX_REPLY_LENGTH)
    actions: list[ChatAction] = Field(default_factory=list, max_length=20)
