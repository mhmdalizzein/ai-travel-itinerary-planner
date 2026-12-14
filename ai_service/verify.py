"""One explicit paid connection check, invoked only by the interactive npm command."""

import json
import os
from datetime import datetime, timezone
from pathlib import Path

import httpx

from .ai import structured
from .models import StrictModel
from .providers import ProviderError


class Check(StrictModel):
    connected: bool


def main():
    try:
        with httpx.Client() as client:
            checked = structured(
                client,
                Check,
                "connection_check",
                "Return connected=true using the supplied schema.",
                {"task": "Connection check only. No travel or account data."},
                tokens=1000,
            )
            if not checked.connected:
                raise ProviderError("The model returned an invalid connection-check result.")
    except ProviderError as error:
        print(str(error))
        raise SystemExit(1) from None
    result = {
        "success": True,
        "model": os.getenv("AI_MODEL"),
        "checked_at": datetime.now(timezone.utc).isoformat(),
    }
    path = Path(__file__).resolve().parents[1] / "backend/storage/ai-check.json"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(result), encoding="utf-8")
    path.chmod(0o600)
    print("OpenAI connection passed. The configured model returned a valid structured response.")


if __name__ == "__main__":
    main()
