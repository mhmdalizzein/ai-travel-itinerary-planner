"""Server-only, bounded OpenAI calls. No retries or provider-written executable actions."""

import json
import os

import httpx

from .providers import ProviderError, response_json


def configured(feature):
    return (
        os.getenv(feature) == "1"
        and bool(os.getenv("OPENAI_API_KEY", "").strip())
        and bool(os.getenv("AI_MODEL", "").strip())
    )


def structured(client, schema, name, instructions, payload, *, tokens=3000, model=None):
    key = os.getenv("OPENAI_API_KEY", "").strip()
    model = model or os.getenv("AI_MODEL", "").strip() or os.getenv("AI_EDIT_MODEL", "").strip()
    if not key or not model or len(model) > 100 or any(c in key + model for c in "\r\n"):
        raise ProviderError(
            "Real AI is not configured. Run npm run setup:openai on the server computer."
        )
    body = {
        "model": model,
        "store": False,
        "max_output_tokens": tokens,
        "input": [
            {"role": "system", "content": instructions},
            {"role": "user", "content": json.dumps(payload, ensure_ascii=False)},
        ],
        "text": {
            "format": {
                "type": "json_schema",
                "name": name,
                "strict": True,
                "schema": schema.model_json_schema(),
            }
        },
    }
    effort = os.getenv("AI_REASONING_EFFORT", "")
    if effort in ["none", "low", "medium", "high"]:
        body["reasoning"] = {"effort": effort}
    try:
        response = client.post(
            "https://api.openai.com/v1/responses",
            headers={"Authorization": f"Bearer {key}"},
            json=body,
            timeout=45,
            follow_redirects=False,
        )
    except httpx.HTTPError as error:
        raise ProviderError(
            "The AI connection timed out or could not connect. Your current trip is unchanged."
        ) from error
    if response.status_code in [401, 403]:
        raise ProviderError(
            "OpenAI rejected the key or model access. Check the server's API project and permissions."
        )
    if response.status_code == 429:
        try:
            no_credit = response.json().get("error", {}).get("code") == "insufficient_quota"
        except (ValueError, AttributeError):
            no_credit = False
        raise ProviderError(
            "The OpenAI API project has no available credits. Check API billing, separately from ChatGPT."
            if no_credit
            else "OpenAI is rate limited. Try again later; your trip is unchanged."
        )
    raw = response_json(response)
    try:
        if raw.get("status") != "completed":
            raise ValueError("Incomplete AI output")
        texts = []
        for item in raw.get("output", []):
            for part in item.get("content", []):
                if part.get("type") == "refusal":
                    raise ValueError("Refusal")
                if part.get("type") == "output_text":
                    texts.append(part["text"])
        if not texts or sum(len(t) for t in texts) > 100000:
            raise ValueError("Invalid response length")
        return schema.model_validate_json("".join(texts))
    except (ValueError, TypeError, KeyError, AttributeError) as error:
        raise ProviderError(
            "The AI response could not be validated. Your current trip and answers are unchanged."
        ) from error
