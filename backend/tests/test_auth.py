from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_me_requires_session():
    res = client.get("/api/auth/me")
    assert res.status_code == 401


def test_login_rejects_bad_credentials():
    for creds in [
        {"username": "user", "password": "wrong"},
        {"username": "nobody", "password": "password"},
    ]:
        res = client.post("/api/auth/login", json=creds)
        assert res.status_code == 401
    assert client.get("/api/auth/me").status_code == 401


def test_login_creates_httponly_session_and_logout_clears_it():
    res = client.post(
        "/api/auth/login", json={"username": "user", "password": "password"}
    )
    assert res.status_code == 200
    assert res.json() == {"username": "user"}
    cookie = res.headers["set-cookie"]
    assert "HttpOnly" in cookie
    assert "samesite=lax" in cookie.lower()
    assert client.get("/api/auth/me").json() == {"username": "user"}
    client.post("/api/auth/logout")
    assert client.get("/api/auth/me").status_code == 401


def test_tampered_cookie_is_rejected():
    client.cookies.set("session", "e30.invalid")
    assert client.get("/api/auth/me").status_code == 401
    client.cookies.clear()
