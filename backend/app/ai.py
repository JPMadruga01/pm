import os
import sys

import httpx

API_URL = "https://openrouter.ai/api/v1/chat/completions"
MODEL = "google/gemma-4-26b-a4b-it:free"


def complete(
    messages: list[dict],
    api_key: str | None = None,
    client: httpx.Client | None = None,
    response_format: dict | None = None,
) -> str:
    key = api_key or os.environ.get("OPENROUTER_API_KEY", "")
    if not key:
        raise RuntimeError("OPENROUTER_API_KEY is not set")
    payload: dict = {"model": MODEL, "messages": messages}
    if response_format is not None:
        payload["response_format"] = response_format
    headers = {"Authorization": f"Bearer {key}", "Content-Type": "application/json"}
    if client is None:
        with httpx.Client(timeout=60) as created:
            res = created.post(API_URL, json=payload, headers=headers)
            res.raise_for_status()
            return res.json()["choices"][0]["message"]["content"]
    res = client.post(API_URL, json=payload, headers=headers)
    res.raise_for_status()
    return res.json()["choices"][0]["message"]["content"]


if __name__ == "__main__":
    prompt = " ".join(sys.argv[1:]) or "2+2"
    print(complete([{"role": "user", "content": prompt}]))
