from fastapi.testclient import TestClient

from app.auth import _encode
from app.db import SessionLocal
from app.main import app
from app.models import User
from app.seed import create_user_with_board


def login() -> TestClient:
    client = TestClient(app)
    res = client.post(
        "/api/auth/login", json={"username": "user", "password": "password"}
    )
    assert res.status_code == 200
    return client


def board_data(client: TestClient) -> list[dict]:
    res = client.get("/api/board")
    assert res.status_code == 200
    return res.json()["columns"]


def test_requires_auth():
    client = TestClient(app)
    for method, path in [
        ("get", "/api/board"),
        ("patch", "/api/columns/1"),
        ("post", "/api/columns/1/cards"),
        ("patch", "/api/cards/1"),
        ("delete", "/api/cards/1"),
        ("post", "/api/cards/1/move"),
    ]:
        res = getattr(client, method)(path)
        assert res.status_code == 401, (method, path)


def test_get_seeded_board():
    columns = board_data(login())
    assert [c["name"] for c in columns] == [
        "Backlog",
        "To Do",
        "In Progress",
        "In Review",
        "Done",
    ]
    assert [len(c["cards"]) for c in columns] == [3, 2, 3, 2, 2]
    assert columns[0]["cards"][0]["title"] == "Competitor research"


def test_rename_column_and_validation():
    client = login()
    backlog = board_data(client)[0]
    res = client.patch(f"/api/columns/{backlog['id']}", json={"name": "  Ideas  "})
    assert res.status_code == 200
    assert res.json()["name"] == "Ideas"
    assert (
        client.patch(f"/api/columns/{backlog['id']}", json={"name": "   "}).status_code
        == 422
    )
    assert client.patch("/api/columns/99999", json={"name": "X"}).status_code == 404


def test_add_edit_delete_card_and_ordering():
    client = login()
    columns = board_data(client)
    todo = columns[1]
    res = client.post(
        f"/api/columns/{todo['id']}/cards",
        json={"title": "  New  ", "details": " Line 1\nLine 2 "},
    )
    assert res.status_code == 201
    card = res.json()
    assert card["title"] == "New"
    assert card["details"] == "Line 1\nLine 2"
    assert len(board_data(client)[1]["cards"]) == 3
    assert (
        client.post(
            f"/api/columns/{todo['id']}/cards", json={"title": "  "}
        ).status_code
        == 422
    )

    res = client.patch(
        f"/api/cards/{card['id']}", json={"title": "Edited", "details": "D"}
    )
    assert res.status_code == 200
    assert res.json() == {"id": card["id"], "title": "Edited", "details": "D"}
    assert (
        client.patch(f"/api/cards/{card['id']}", json={"title": ""}).status_code == 422
    )
    assert client.patch("/api/cards/99999", json={"title": "X"}).status_code == 404

    assert client.delete(f"/api/cards/{card['id']}").status_code == 204
    remaining = board_data(client)[1]["cards"]
    assert [c["title"] for c in remaining] == ["Landing page copy", "Welcome email"]
    assert client.delete(f"/api/cards/{card['id']}").status_code == 404


def test_move_card_between_columns():
    client = login()
    columns = board_data(client)
    card = columns[0]["cards"][0]
    target = columns[1]
    res = client.post(f"/api/cards/{card['id']}/move", json={"column_id": target["id"]})
    assert res.status_code == 200
    columns = board_data(client)
    assert [len(c["cards"]) for c in columns] == [2, 3, 3, 2, 2]
    assert columns[1]["cards"][-1]["id"] == card["id"]
    # moving to the same column without a position is a no-op
    same = client.post(
        f"/api/cards/{card['id']}/move", json={"column_id": target["id"]}
    )
    assert same.status_code == 200
    assert [len(c["cards"]) for c in board_data(client)] == [2, 3, 3, 2, 2]
    assert (
        client.post(
            f"/api/cards/{card['id']}/move", json={"column_id": 99999}
        ).status_code
        == 404
    )


def test_move_card_to_position():
    client = login()
    columns = board_data(client)
    backlog, todo = columns[0], columns[1]
    # reorder within the same column
    last = backlog["cards"][2]
    res = client.post(
        f"/api/cards/{last['id']}/move",
        json={"column_id": backlog["id"], "position": 0},
    )
    assert res.status_code == 200
    assert [c["id"] for c in board_data(client)[0]["cards"]] == [
        last["id"],
        backlog["cards"][0]["id"],
        backlog["cards"][1]["id"],
    ]
    # move across columns at an explicit position
    first = todo["cards"][0]
    res = client.post(
        f"/api/cards/{first['id']}/move",
        json={"column_id": backlog["id"], "position": 1},
    )
    assert res.status_code == 200
    columns = board_data(client)
    assert [c["id"] for c in columns[0]["cards"]] == [
        last["id"],
        first["id"],
        backlog["cards"][0]["id"],
        backlog["cards"][1]["id"],
    ]
    assert [c["id"] for c in columns[1]["cards"]] == [todo["cards"][1]["id"]]
    # position out of range is rejected
    res = client.post(
        f"/api/cards/{first['id']}/move",
        json={"column_id": backlog["id"], "position": 99},
    )
    assert res.status_code == 422
    assert client.post(
        f"/api/cards/{first['id']}/move",
        json={"column_id": backlog["id"], "position": -1},
    ).status_code == 422


def test_user_isolation():
    with SessionLocal() as db:
        create_user_with_board(db, "other")
    owner = login()
    other = TestClient(app)
    other.cookies.set("session", _encode("other"))
    columns = board_data(owner)
    card = columns[0]["cards"][0]
    # second user's board is independent
    assert len(board_data(other)[0]["cards"]) == 3
    assert (
        other.patch(
            f"/api/columns/{columns[0]['id']}", json={"name": "Hack"}
        ).status_code
        == 404
    )
    assert (
        other.patch(f"/api/cards/{card['id']}", json={"title": "Hack"}).status_code
        == 404
    )
    assert other.delete(f"/api/cards/{card['id']}").status_code == 404
    assert (
        other.post(
            f"/api/cards/{card['id']}/move", json={"column_id": columns[1]["id"]}
        ).status_code
        == 404
    )
    assert (
        other.post(
            f"/api/columns/{columns[0]['id']}/cards", json={"title": "Hack"}
        ).status_code
        == 404
    )
    with SessionLocal() as db:
        assert db.query(User).count() == 2
