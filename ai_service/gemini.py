"""Native Gemini JSON output, fixed host/models, no paid tools or provider fallbacks."""

import json
import re
import threading
import time

import httpx

from .providers import ProviderError, response_json

_gate = threading.Lock()
_last_call = 0.0


def pace(checkpoint):
    global _last_call
    while not _gate.acquire(timeout=0.25):
        checkpoint()
    try:
        while True:
            checkpoint()
            remaining = 12.5 - (time.monotonic() - _last_call)
            if remaining <= 0:
                break
            time.sleep(min(0.25, remaining))
        _last_call = time.monotonic()
    finally:
        _gate.release()


def output_schema(schema):
    # Grammar bounds can explode decoder state space. Preserve structural types;
    # Pydantic and the business validator independently enforce lengths/counts.
    drop = {
        "minLength",
        "maxLength",
        "pattern",
        "minItems",
        "maxItems",
        "minimum",
        "maximum",
        "default",
    }

    def clean(value):
        if isinstance(value, list):
            return [clean(item) for item in value]
        if not isinstance(value, dict):
            return value
        result = {}
        for k, v in value.items():
            if k in drop:
                continue
            if k in ["properties", "$defs"]:
                result[k] = {name: clean(child) for name, child in v.items()}
            elif k == "const":
                result["enum"] = [v]
            else:
                result[k] = clean(v)
        return result

    return clean(schema.model_json_schema())


def check_demo_text(payload):
    # Free-tier terms exclude sensitive/personal content. This is a limited
    # obvious-identifier guard, not a claim of complete anonymization.
    text = json.dumps(payload, ensure_ascii=False)
    if (
        re.search(r"[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}", text)
        or re.search(
            r"(?i)\b(?:passport\s*(?:number|no\.?|#)|credit\s*card\s*(?:number|no\.?|#)|password\s*[:=]|social\s*security\s*(?:number|no\.?))",
            text,
        )
        or re.search(r"(?<![\w])\+\d[\d ().-]{7,}\d", text)
    ):
        raise ProviderError(
            "Remove personal contact details, passwords or identity numbers before using free AI. Use non-sensitive example trip text."
        )


def structured_gemini(client, schema, instructions, payload, key, model, tokens, checkpoint):
    check_demo_text(payload)
    body = {
        "systemInstruction": {"parts": [{"text": instructions}]},
        "contents": [
            {"role": "user", "parts": [{"text": json.dumps(payload, ensure_ascii=False)}]}
        ],
        "generationConfig": {
            "responseMimeType": "application/json",
            "responseJsonSchema": output_schema(schema),
            "maxOutputTokens": tokens,
            "candidateCount": 1,
            "thinkingConfig": {"thinkingLevel": "LOW", "includeThoughts": False},
        },
        "store": False,
    }
    pace(checkpoint)
    checkpoint()
    try:
        response = client.post(
            f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
            headers={"x-goog-api-key": key},
            json=body,
            timeout=45,
            follow_redirects=False,
        )
    except httpx.HTTPError as error:
        raise ProviderError(
            "Gemini could not connect or timed out. Your current trip is unchanged."
        ) from error
    if response.status_code in [400, 401, 403, 404]:
        try:
            error = json.dumps(response.json().get("error", {})).lower()
        except (ValueError, AttributeError):
            error = ""
        if "verif" in error:
            raise ProviderError(
                "Complete the free project/device verification in Google AI Studio, then retry. Keep billing disabled."
            )
        raise ProviderError(
            "Gemini rejected the key, project or model access. Check the Free-tier project in AI Studio; do not enable billing."
        )
    if response.status_code == 402:
        raise ProviderError(
            "Google requires payment for this project. Stop and use a Free-tier project with billing disabled."
        )
    if response.status_code == 429:
        raise ProviderError(
            "Gemini's free quota is reached. Wait for the project quota to reset or use the saved example; keep billing disabled."
        )
    raw = response_json(response)
    try:
        if raw.get("promptFeedback", {}).get("blockReason"):
            raise ValueError("Blocked")
        candidates = raw.get("candidates", [])
        if len(candidates) != 1 or candidates[0].get("finishReason") != "STOP":
            raise ValueError("Incomplete response")
        candidate = candidates[0]
        if any(r.get("blocked") for r in candidate.get("safetyRatings", [])):
            raise ValueError("Blocked")
        parts = candidate["content"]["parts"]
        texts = []
        for part in parts:
            if part.get("thought"):
                continue
            if not isinstance(part.get("text"), str) or any(
                k in part for k in ["functionCall", "executableCode", "codeExecutionResult"]
            ):
                raise ValueError("Unexpected output")
            texts.append(part["text"])
        if not texts or sum(len(t) for t in texts) > 100000:
            raise ValueError("Invalid output length")
        return schema.model_validate_json("".join(texts))
    except (ValueError, TypeError, KeyError, AttributeError) as error:
        raise ProviderError(
            "The Gemini response was blocked, incomplete or invalid. Your itinerary and answers are unchanged."
        ) from error
