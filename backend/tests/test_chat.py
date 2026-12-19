import json

import httpx
import pytest
from fastapi.testclient import TestClient

from app import ai
from app.auth import _encode
from app.db import SessionLocal
from app.main import app
from app.models import ChatMessage
from app.seed import create_user_with_board


def login() -> TestClient:
    client = TestClient(app)
    res = client.post(
        "/api/auth/login", json={"username": "user", "password": "password"}
    )
    assert res.status_code == 200
    return client


def board(client: TestClient) -> list[dict]:
    res = client.get("/api/board")
    assert res.status_code == 200
    return res.json()["columns"]


def fake_ai(monkeypatch, payload: dict | str):
    calls = []

    def complete(messages, **kwargs):
        calls.append((messages, kwargs))
        if isinstance(payload, str):
            return payload
        return json.dumps(payload)

    monkeypatch.setattr(ai, "complete", complete)
    return calls


def test_chat_requires_auth():
    client = TestClient(app)
    assert client.get("/api/chat").status_code == 401
    assert client.post("/api/chat", json={"message": "hi"}).status_code == 401
    assert client.post("/api/chat/proposals/1/apply").status_code == 401
    assert client.post("/api/chat/proposals/1/reject").status_code == 401


def test_send_message_without_operations_persists_history(monkeypatch):
    calls = fake_ai(monkeypatch, {"response": "Hello!", "operations": []})
    client = login()
    res = client.post("/api/chat", json={"message": "  Hi  "})
    assert res.status_code == 201
    body = res.json()
    assert body["role"] == "assistant"
    assert body["content"] == "Hello!"
    assert body["operations"] is None
    assert body["status"] is None

    history = client.get("/api/chat").json()
    assert [(m["role"], m["content"]) for m in history] == [
        ("user", "Hi"),
        ("assistant", "Hello!"),
    ]
    messages = calls[0][0]
    assert messages[0]["role"] == "system"
    assert "Competitor research" in messages[0]["content"]
    assert messages[-1] == {"role": "user", "content": "Hi"}
    assert calls[0][1]["response_format"]["type"] == "json_schema"


def test_proposal_requires_confirmation_then_applies(monkeypatch):
    client = login()
    columns = board(client)
    backlog, todo, progress = columns[0], columns[1], columns[2]
    first_backlog_card = backlog["cards"][0]
    first_todo_card = todo["cards"][0]
    operations = [
        {"op": "rename_column", "column_id": backlog["id"], "name": "Ideas"},
        {
            "op": "add_card",
            "column_id": todo["id"],
            "title": "AI card",
            "details": "Created by AI",
        },
        {
            "op": "edit_card",
            "card_id": first_todo_card["id"],
            "title": "Updated copy",
        },
        {"op": "delete_card", "card_id": first_backlog_card["id"]},
        {
            "op": "move_card",
            "card_id": columns[3]["cards"][0]["id"],
            "column_id": progress["id"],
            "position": 1,
        },
    ]
    fake_ai(monkeypatch, {"response": "Here is a plan", "operations": operations})
    res = client.post("/api/chat", json={"message": "Update the board"})
    assert res.status_code == 201
    proposed = res.json()
    assert proposed["status"] == "pending"
    assert proposed["operations"] == operations

    # nothing is applied before confirmation
    unchanged = board(client)
    assert unchanged[0]["name"] == "Backlog"
    assert len(unchanged[0]["cards"]) == 3
    assert unchanged[2]["cards"][-1]["title"] == "Analytics setup"

    applied = client.post(f"/api/chat/proposals/{proposed['id']}/apply")
    assert applied.status_code == 200
    updated = applied.json()["columns"]
    assert updated[0]["name"] == "Ideas"
    assert [c["title"] for c in updated[0]["cards"]] == [
        "Blog post ideas",
        "Referral program",
    ]
    assert updated[1]["cards"][0]["title"] == "Updated copy"
    assert updated[1]["cards"][-1]["title"] == "AI card"
    assert [c["title"] for c in updated[2]["cards"]] == [
        "Homepage design",
        "Brand guidelines",
        "Product demo",
        "Analytics setup",
    ]
    assert all(c["title"] != "Brand guidelines" for c in updated[3]["cards"])

    history = client.get("/api/chat").json()
    assert history[-1]["status"] == "applied"
    assert client.post(f"/api/chat/proposals/{proposed['id']}/apply").status_code == 409
    assert (
        client.post(f"/api/chat/proposals/{proposed['id']}/reject").status_code == 409
    )


def test_move_to_explicit_position_same_column(monkeypatch):
    client = login()
    columns = board(client)
    cards = columns[0]["cards"]
    fake_ai(
        monkeypatch,
        {
            "response": "Moved",
            "operations": [
                {
                    "op": "move_card",
                    "card_id": cards[2]["id"],
                    "column_id": columns[0]["id"],
                    "position": 0,
                }
            ],
        },
    )
    proposal = client.post("/api/chat", json={"message": "Move"}).json()
    res = client.post(f"/api/chat/proposals/{proposal['id']}/apply")
    assert res.status_code == 200
    moved = [c["id"] for c in res.json()["columns"][0]["cards"]]
    assert moved == [cards[2]["id"], cards[0]["id"], cards[1]["id"]]


def test_reject_proposal_does_not_apply(monkeypatch):
    client = login()
    columns = board(client)
    fake_ai(
        monkeypatch,
        {
            "response": "Delete it",
            "operations": [
                {"op": "delete_card", "card_id": columns[0]["cards"][0]["id"]}
            ],
        },
    )
    proposal = client.post("/api/chat", json={"message": "Delete"}).json()
    res = client.post(f"/api/chat/proposals/{proposal['id']}/reject")
    assert res.status_code == 200
    assert res.json()["status"] == "rejected"
    assert len(board(client)[0]["cards"]) == 3
    assert client.post(f"/api/chat/proposals/{proposal['id']}/apply").status_code == 409


@pytest.mark.parametrize(
    "content",
    [
        "not json",
        json.dumps({"response": "", "operations": []}),
        json.dumps({"response": "ok", "operations": [{"op": "unknown"}]}),
        json.dumps(
            {"response": "ok", "operations": [{"op": "delete_card", "card_id": 99999}]}
        ),
        json.dumps(
            {"response": "ok", "operations": [{"op": "rename_column", "column_id": 1}]}
        ),
        json.dumps(
            {
                "response": "ok",
                "operations": [{"op": "add_card", "column_id": 1, "title": "   "}],
            }
        ),
        json.dumps(
            {
                "response": "ok",
                "operations": [{"op": "edit_card", "card_id": 1}],
            }
        ),
    ],
)
def test_invalid_ai_output_fails_without_saving(monkeypatch, content):
    fake_ai(monkeypatch, content)
    client = login()
    before = board(client)
    res = client.post("/api/chat", json={"message": "Do something"})
    assert res.status_code == 502
    assert client.get("/api/chat").json() == []
    assert board(client) == before


def test_invalid_move_position_fails_without_changes(monkeypatch):
    client = login()
    columns = board(client)
    fake_ai(
        monkeypatch,
        {
            "response": "Move",
            "operations": [
                {
                    "op": "move_card",
                    "card_id": columns[0]["cards"][0]["id"],
                    "column_id": columns[1]["id"],
                    "position": 99,
                }
            ],
        },
    )
    res = client.post("/api/chat", json={"message": "Move"})
    assert res.status_code == 502
    assert board(client) == columns
    assert client.get("/api/chat").json() == []


def test_ai_transport_error_returns_502_without_saving(monkeypatch):
    def fail(*args, **kwargs):
        request = httpx.Request("POST", ai.API_URL)
        response = httpx.Response(429, request=request)
        raise httpx.HTTPStatusError("rate limited", request=request, response=response)

    monkeypatch.setattr(ai, "complete", fail)
    client = login()
    res = client.post("/api/chat", json={"message": "Hi"})
    assert res.status_code == 502
    assert client.get("/api/chat").json() == []


def test_blank_message_rejected(monkeypatch):
    fake_ai(monkeypatch, {"response": "ok", "operations": []})
    client = login()
    assert client.post("/api/chat", json={"message": "   "}).status_code == 422


def test_history_is_sent_to_ai_and_isolated_per_user(monkeypatch):
    calls = []

    def complete(messages, **kwargs):
        calls.append(messages)
        reply = "First" if len(calls) == 1 else "Second"
        return json.dumps({"response": reply, "operations": []})

    monkeypatch.setattr(ai, "complete", complete)
    client = login()
    client.post("/api/chat", json={"message": "Hello"})
    client.post("/api/chat", json={"message": "Again"})
    messages = calls[1]
    assert messages[-1] == {"role": "user", "content": "Again"}
    assert any(m["role"] == "assistant" and m["content"] == "First" for m in messages)

    with SessionLocal() as db:
        create_user_with_board(db, "other")
    other = TestClient(app)
    other.cookies.set("session", _encode("other"))
    assert other.get("/api/chat").json() == []
    assert other.post("/api/chat/proposals/1/apply").status_code == 404
    assert other.post("/api/chat/proposals/1/reject").status_code == 404
    with SessionLocal() as db:
        assert db.query(ChatMessage).count() == 4


def test_stale_proposal_is_conflict(monkeypatch):
    client = login()
    columns = board(client)
    card_id = columns[0]["cards"][0]["id"]
    fake_ai(
        monkeypatch,
        {
            "response": "Edit",
            "operations": [{"op": "edit_card", "card_id": card_id, "title": "X"}],
        },
    )
    proposal = client.post("/api/chat", json={"message": "Edit"}).json()
    assert client.delete(f"/api/cards/{card_id}").status_code == 204
    res = client.post(f"/api/chat/proposals/{proposal['id']}/apply")
    assert res.status_code == 409
    history = client.get("/api/chat").json()
    assert history[-1]["status"] == "pending"
