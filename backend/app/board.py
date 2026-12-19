from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field, field_validator
from sqlalchemy.orm import Session, joinedload

from app.auth import current_user
from app.db import get_db
from app.models import Board, Card, Column, User

router = APIRouter(prefix="/api")

Db = Annotated[Session, Depends(get_db)]


def require_user(request: Request, db: Db) -> User:
    username = current_user(request)
    user = db.query(User).filter_by(username=username).first() if username else None
    if not user:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return user


UserDep = Annotated[User, Depends(require_user)]


def get_board(db: Session, user: User) -> Board:
    board = (
        db.query(Board)
        .options(joinedload(Board.columns).joinedload(Column.cards))
        .filter_by(user_id=user.id)
        .populate_existing()
        .first()
    )
    if not board:
        raise HTTPException(status_code=404, detail="Board not found")
    return board


def find_column(db: Session, board: Board, column_id: int) -> Column:
    for column in board.columns:
        if column.id == column_id:
            return column
    raise HTTPException(status_code=404, detail="Column not found")


def find_card(db: Session, user: User, card_id: int) -> Card:
    card = (
        db.query(Card)
        .join(Card.column)
        .join(Column.board)
        .filter(Card.id == card_id, Board.user_id == user.id)
        .first()
    )
    if not card:
        raise HTTPException(status_code=404, detail="Card not found")
    return card


class ColumnOut(BaseModel):
    id: int
    name: str
    cards: list["CardOut"]


class CardOut(BaseModel):
    id: int
    title: str
    details: str


class BoardOut(BaseModel):
    columns: list[ColumnOut]


class RenameIn(BaseModel):
    name: str = Field(max_length=100)

    @field_validator("name")
    @classmethod
    def non_blank(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Name cannot be blank")
        return value


class CardIn(BaseModel):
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


class CardPatch(BaseModel):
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


class MoveIn(BaseModel):
    column_id: int
    position: int | None = Field(default=None, ge=0)


def board_json(board: Board) -> BoardOut:
    return BoardOut(
        columns=[
            ColumnOut(
                id=column.id,
                name=column.name,
                cards=[
                    CardOut(id=card.id, title=card.title, details=card.details)
                    for card in column.cards
                ],
            )
            for column in board.columns
        ]
    )


def card_json(card: Card) -> CardOut:
    return CardOut(id=card.id, title=card.title, details=card.details)


@router.get("/board", response_model=BoardOut)
def read_board(user: UserDep, db: Db):
    return board_json(get_board(db, user))


@router.patch("/columns/{column_id}", response_model=ColumnOut)
def rename_column(
    column_id: int,
    body: RenameIn,
    user: UserDep,
    db: Db,
):
    board = get_board(db, user)
    column = find_column(db, board, column_id)
    column.name = body.name
    db.commit()
    return ColumnOut(
        id=column.id,
        name=column.name,
        cards=[card_json(card) for card in column.cards],
    )


@router.post("/columns/{column_id}/cards", response_model=CardOut, status_code=201)
def add_card(
    column_id: int,
    body: CardIn,
    user: UserDep,
    db: Db,
):
    board = get_board(db, user)
    column = find_column(db, board, column_id)
    card = Card(title=body.title, details=body.details, position=len(column.cards))
    column.cards.append(card)
    db.commit()
    return card_json(card)


@router.patch("/cards/{card_id}", response_model=CardOut)
def edit_card(
    card_id: int,
    body: CardPatch,
    user: UserDep,
    db: Db,
):
    card = find_card(db, user, card_id)
    if body.title is not None:
        card.title = body.title
    if body.details is not None:
        card.details = body.details
    db.commit()
    return card_json(card)


@router.delete("/cards/{card_id}", status_code=204)
def delete_card(
    card_id: int,
    user: UserDep,
    db: Db,
):
    card = find_card(db, user, card_id)
    board = get_board(db, user)
    column = find_column(db, board, card.column_id)
    column.cards.remove(card)
    db.delete(card)
    db.flush()
    renumber(db, [column])
    db.commit()


@router.post("/cards/{card_id}/move", response_model=CardOut)
def move_card(
    card_id: int,
    body: MoveIn,
    user: UserDep,
    db: Db,
):
    card = find_card(db, user, card_id)
    board = get_board(db, user)
    target = find_column(db, board, body.column_id)
    source = find_column(db, board, card.column_id)
    if source.id == target.id:
        if body.position is None:
            return card_json(card)
        if body.position >= len(source.cards):
            raise HTTPException(status_code=422, detail="Position out of range")
        source.cards.remove(card)
        source.cards.insert(body.position, card)
        renumber(db, [source])
    else:
        position = len(target.cards) if body.position is None else body.position
        if position > len(target.cards):
            raise HTTPException(status_code=422, detail="Position out of range")
        source.cards.remove(card)
        target.cards.insert(position, card)
        renumber(db, [source, target])
    db.commit()
    return card_json(card)


def renumber(db: Session, columns: list[Column]) -> None:
    # move through negative positions to avoid unique constraint collisions
    for column in columns:
        for index, card in enumerate(column.cards):
            card.position = -1 - index
    db.flush()
    for column in columns:
        for index, card in enumerate(column.cards):
            card.position = index
    db.flush()
