import argparse
import os
import secrets
from pathlib import Path

import uvicorn

from .app import create_app


def main():
    parser = argparse.ArgumentParser(description="Run the private local itinerary service")
    parser.add_argument("--port", type=int, default=8020, metavar="PORT")
    args = parser.parse_args()
    if not 1024 <= args.port <= 65535:
        raise SystemExit("Choose a service port between 1024 and 65535.")
    token = os.environ.get("AI_SERVICE_TOKEN", "")
    if not token:
        if os.environ.get("APP_ENV") == "production":
            raise SystemExit("Configure AI_SERVICE_TOKEN for production.")
        path = Path(__file__).resolve().parents[1] / f"backend/storage/planner-{args.port}.token"
        path.parent.mkdir(parents=True, exist_ok=True)
        try:
            with path.open("x", encoding="utf-8") as stream:
                stream.write(secrets.token_hex(32))
            path.chmod(0o600)
        except FileExistsError:
            pass
        token = path.read_text(encoding="utf-8").strip()
    uvicorn.run(create_app(token), host="127.0.0.1", port=args.port, access_log=False)


if __name__ == "__main__":
    main()
