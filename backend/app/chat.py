import json
from datetime import datetime
from typing import Annotated, Literal

import httpx
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, TypeAdapter, ValidationError, field_validator
from sqlalchemy.orm import Session

from app import ai
from app.board import BoardOut, board_json, get_board, renumber, require_user
from app.db import get_db
from app.models import Board, Card, ChatMessage, User

router = APIRouter(prefix="/api/chat")

Db = Annotated[Session, Depends(get_db)]
UserDep = Annotated[User, Depends(require_user)]


class RenameColumn(BaseModel):
    op: Literal["rename_column"]
    column_id: int
    name: str = Field(max_length=100)

    @field_validator("name")
    @classmethod
    def non_blank(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Name cannot be blank")
        return value


class AddCard(BaseModel):
    op: Literal["add_card"]
    column_id: int
    title: str = Field(max_length=200)
    details: str = Field(default="", max_length=5000)

    @field_validator("title")
    @classmethod
    def non_blank(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Title cannot be blank")
        return value

    @field_validator("details")
    @classmethod
    def strip_details(cls, value: str) -> str:
        return value.strip()


class EditCard(BaseModel):
    op: Literal["edit_card"]
    card_id: int
    title: str | None = Field(default=None, max_length=200)
    details: str | None = Field(default=None, max_length=5000)

    @field_validator("title")
    @classmethod
    def non_blank(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.strip()
        if not value:
            raise ValueError("Title cannot be blank")
        return value

    @field_validator("details")
    @classmethod
    def strip_details(cls, value: str | None) -> str | None:
        return value.strip() if value is not None else None


class DeleteCard(BaseModel):
    op: Literal["delete_card"]
    card_id: int


class MoveCard(BaseModel):
    op: Literal["move_card"]
    card_id: int
    column_id: int
    position: int


Operation = Annotated[
    RenameColumn | AddCard | EditCard | DeleteCard | MoveCard,
    Field(discriminator="op"),
]
OPERATIONS = TypeAdapter(list[Operation])


class ChatIn(BaseModel):
    message: str = Field(max_length=4000)

    @field_validator("message")
    @classmethod
    def non_blank(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Message cannot be blank")
        return value


class ChatMessageOut(BaseModel):
    id: int
    role: str
    content: str
    operations: list[dict] | None
    status: str | None
    created_at: datetime


class _Proposal(BaseModel):
    response: str
    operations: list[dict] = []


RESPONSE_FORMAT = {
    "type": "json_schema",
    "json_schema": {
        "name": "chat_reply",
        "strict": False,
        "schema": {
            "type": "object",
            "properties": {
                "response": {"type": "string"},
                "operations": {
                    "type": "array",
                    "items": {
                        "type": "object",
                        "properties": {
                            "op": {
                                "type": "string",
                                "enum": [
                                    "rename_column",
                                    "add_card",
                                    "edit_card",
                                    "delete_card",
                                    "move_card",
                                ],
                            },
                            "column_id": {"type": "integer"},
                            "card_id": {"type": "integer"},
                            "title": {"type": "string"},
                            "details": {"type": "string"},
                            "name": {"type": "string"},
                            "position": {"type": "integer"},
                        },
                        "required": ["op"],
                    },
                },
            },
            "required": ["response"],
        },
    },
}

SYSTEM_PROMPT = (
    "You are a Kanban board assistant. Reply with JSON containing a user-facing "
    "'response' string and an 'operations' array of board changes. Allowed "
    "operations: rename_column {column_id, name}, add_card {column_id, title, "
    "details}, edit_card {card_id, title?, details?}, delete_card {card_id}, "
    "move_card {card_id, column_id, position} where position is the 0-based "
    "index in the target column after the move. Only reference ids from the "
    "current board below. Use an empty operations array when no changes are "
    "needed."
)


class InvalidOperation(Exception):
    pass


def _message_json(message: ChatMessage) -> ChatMessageOut:
    return ChatMessageOut(
        id=message.id,
        role=message.role,
        content=message.content,
        operations=message.operations,
        status=message.status,
        created_at=message.created_at,
    )


def _history(db: Session, user: User) -> list[ChatMessage]:
    return (
        db.query(ChatMessage).filter_by(user_id=user.id).order_by(ChatMessage.id).all()
    )


def _parse_proposal(content: str) -> tuple[str, list[Operation]]:
    try:
        raw = _Proposal.model_validate_json(content)
        ops = OPERATIONS.validate_python(raw.operations) if raw.operations else []
    except (ValidationError, ValueError) as exc:
        raise HTTPException(status_code=502, detail=f"Invalid AI response: {exc}")
    if not raw.response.strip():
        raise HTTPException(status_code=502, detail="Invalid AI response: empty reply")
    return raw.response, ops


def apply_operations(db: Session, board: Board, operations: list[Operation]) -> None:
    columns = {column.id: column for column in board.columns}
    cards = {card.id: card for column in board.columns for card in column.cards}
    for operation in operations:
        if isinstance(operation, RenameColumn):
            column = columns.get(operation.column_id)
            if not column:
                raise InvalidOperation(f"Column {operation.column_id} not found")
            column.name = operation.name
        elif isinstance(operation, AddCard):
            column = columns.get(operation.column_id)
            if not column:
                raise InvalidOperation(f"Column {operation.column_id} not found")
            card = Card(
                title=operation.title,
                details=operation.details,
                position=len(column.cards),
            )
            column.cards.append(card)
            db.flush()
            cards[card.id] = card
        elif isinstance(operation, EditCard):
            card = cards.get(operation.card_id)
            if not card:
                raise InvalidOperation(f"Card {operation.card_id} not found")
            if operation.title is None and operation.details is None:
                raise InvalidOperation("edit_card requires title or details")
            if operation.title is not None:
                card.title = operation.title
            if operation.details is not None:
                card.details = operation.details
        elif isinstance(operation, DeleteCard):
            card = cards.get(operation.card_id)
            if not card:
                raise InvalidOperation(f"Card {operation.card_id} not found")
            column = columns[card.column_id]
            column.cards.remove(card)
            db.delete(card)
            db.flush()
            renumber(db, [column])
            del cards[card.id]
        elif isinstance(operation, MoveCard):
            card = cards.get(operation.card_id)
            if not card:
                raise InvalidOperation(f"Card {operation.card_id} not found")
            target = columns.get(operation.column_id)
            if not target:
                raise InvalidOperation(f"Column {operation.column_id} not found")
            source = columns[card.column_id]
            if source is target:
                target.cards.remove(card)
                if not 0 <= operation.position <= len(target.cards):
                    raise InvalidOperation(
                        f"Invalid position {operation.position} for column {target.id}"
                    )
                target.cards.insert(operation.position, card)
                renumber(db, [target])
            else:
                source.cards.remove(card)
                if not 0 <= operation.position <= len(target.cards):
                    raise InvalidOperation(
                        f"Invalid position {operation.position} for column {target.id}"
                    )
                target.cards.insert(operation.position, card)
                renumber(db, [source, target])
        db.flush()


def _propose(
    board: Board, history: list[ChatMessage], message: str, db: Session
) -> tuple[str, list[Operation]]:
    board_payload = board_json(board).model_dump()
    messages = [
        {
            "role": "system",
            "content": f"{SYSTEM_PROMPT}\n\nCurrent board:\n"
            f"{json.dumps(board_payload)}",
        }
    ]
    messages += [{"role": item.role, "content": item.content} for item in history]
    messages.append({"role": "user", "content": message})
    try:
        content = ai.complete(messages, response_format=RESPONSE_FORMAT)
    except (httpx.HTTPError, RuntimeError) as exc:
        raise HTTPException(status_code=502, detail=f"AI request failed: {exc}")
    reply, operations = _parse_proposal(content)
    try:
        apply_operations(db, board, operations)
    except InvalidOperation as exc:
        db.rollback()
        raise HTTPException(status_code=502, detail=f"Invalid board update: {exc}")
    db.rollback()
    return reply, operations


@router.get("", response_model=list[ChatMessageOut])
def read_history(user: UserDep, db: Db):
    return [_message_json(message) for message in _history(db, user)]


@router.post("", response_model=ChatMessageOut, status_code=201)
def send_message(body: ChatIn, user: UserDep, db: Db):
    board = get_board(db, user)
    history = _history(db, user)
    reply, operations = _propose(board, history, body.message, db)
    user_message = ChatMessage(user_id=user.id, role="user", content=body.message)
    assistant_message = ChatMessage(
        user_id=user.id,
        role="assistant",
        content=reply,
        operations=[op.model_dump(exclude_none=True) for op in operations]
        if operations
        else None,
        status="pending" if operations else None,
    )
    db.add_all([user_message, assistant_message])
    db.commit()
    return _message_json(assistant_message)


def _pending_proposal(db: Session, user: User, message_id: int) -> ChatMessage:
    message = (
        db.query(ChatMessage)
        .filter_by(id=message_id, user_id=user.id, role="assistant")
        .first()
    )
    if not message:
        raise HTTPException(status_code=404, detail="Proposal not found")
    if message.status != "pending" or not message.operations:
        raise HTTPException(status_code=409, detail="Proposal is not pending")
    return message


@router.post("/proposals/{message_id}/apply", response_model=BoardOut)
def apply_proposal(message_id: int, user: UserDep, db: Db):
    message = _pending_proposal(db, user, message_id)
    board = get_board(db, user)
    try:
        operations = OPERATIONS.validate_python(message.operations)
        apply_operations(db, board, operations)
    except (InvalidOperation, ValidationError) as exc:
        db.rollback()
        raise HTTPException(status_code=409, detail=f"Cannot apply proposal: {exc}")
    message.status = "applied"
    db.commit()
    board = get_board(db, user)
    return board_json(board)


@router.post("/proposals/{message_id}/reject", response_model=ChatMessageOut)
def reject_proposal(message_id: int, user: UserDep, db: Db):
    message = _pending_proposal(db, user, message_id)
    message.status = "rejected"
    db.commit()
    return _message_json(message)
