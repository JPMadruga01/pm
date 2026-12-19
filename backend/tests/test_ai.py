import httpx
import pytest

from app import ai


def test_complete_sends_model_and_returns_content():
    seen = {}

    def handler(request: httpx.Request):
        seen["url"] = str(request.url)
        seen["auth"] = request.headers["authorization"]
        seen["body"] = request.read().decode()
        return httpx.Response(200, json={"choices": [{"message": {"content": "4"}}]})

    client = httpx.Client(transport=httpx.MockTransport(handler))
    out = ai.complete(
        [{"role": "user", "content": "2+2"}], api_key="test-key", client=client
    )
    assert out == "4"
    assert seen["url"] == ai.API_URL
    assert seen["auth"] == "Bearer test-key"
    assert ai.MODEL in seen["body"]
    assert "2+2" in seen["body"]


def test_complete_requires_key():
    with pytest.raises(RuntimeError):
        ai.complete([{"role": "user", "content": "2+2"}], api_key="")
