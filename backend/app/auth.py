import base64
import hashlib
import hmac
import json
import os
import time

from fastapi import APIRouter, Request, Response
from pydantic import BaseModel

COOKIE = "session"
MAX_AGE = 7 * 24 * 3600
SECRET = os.environ.get("SESSION_SECRET", "dev-secret").encode()
USERNAME = "user"
PASSWORD = "password"

router = APIRouter(prefix="/api/auth")


class Credentials(BaseModel):
    username: str
    password: str


def _sign(data: str) -> str:
    sig = hmac.new(SECRET, data.encode(), hashlib.sha256).digest()
    return base64.urlsafe_b64encode(sig).decode().rstrip("=")


def _encode(username: str) -> str:
    payload = base64.urlsafe_b64encode(
        json.dumps({"username": username, "exp": int(time.time()) + MAX_AGE}).encode()
    ).decode()
    return f"{payload}.{_sign(payload)}"


def _decode(token: str) -> str | None:
    try:
        payload, sig = token.split(".", 1)
    except ValueError:
        return None
    if not hmac.compare_digest(sig, _sign(payload)):
        return None
    try:
        data = json.loads(base64.urlsafe_b64decode(payload))
    except ValueError:
        return None
    if data.get("exp", 0) < time.time():
        return None
    return data.get("username")


def current_user(request: Request) -> str | None:
    token = request.cookies.get(COOKIE)
    return _decode(token) if token else None


@router.post("/login")
def login(credentials: Credentials, response: Response):
    valid = hmac.compare_digest(credentials.username, USERNAME) and hmac.compare_digest(
        credentials.password, PASSWORD
    )
    if not valid:
        return Response(status_code=401)
    response.set_cookie(
        COOKIE,
        _encode(credentials.username),
        httponly=True,
        samesite="lax",
        max_age=MAX_AGE,
    )
    return {"username": credentials.username}


@router.post("/logout")
def logout(response: Response):
    response.delete_cookie(COOKIE)
    return {"status": "ok"}


@router.get("/me")
def me(request: Request):
    username = current_user(request)
    if not username:
        return Response(status_code=401)
    return {"username": username}
