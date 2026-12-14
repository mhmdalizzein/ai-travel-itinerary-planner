"""Interactive, local-only API setup. Secrets are never printed or passed as arguments."""

import getpass
import os
import re
import sys
import warnings
from pathlib import Path


def main():
    if os.getenv("AI_FREE_ONLY", "1") != "0":
        raise SystemExit("Paid setup is disabled. Use npm run setup:gemini.")
    if not sys.stdin.isatty() or not sys.stdout.isatty():
        raise SystemExit("Run npm run setup:openai in your interactive terminal.")
    config = Path(__file__).resolve().parents[1] / ".env.ai.local"
    print("OpenAI setup for this project only. API billing is separate from ChatGPT.")
    print("This command saves a server-only key locally; it makes no API calls.")
    if (
        config.exists()
        and input("Replace existing private AI settings? Type yes: ").strip().lower() != "yes"
    ):
        return
    if (
        input("Enable paid AI building/editing when you press Build/Preview change? Type yes: ")
        .strip()
        .lower()
        != "yes"
    ):
        return
    model = input("Model [gpt-6.2-sol]: ").strip() or "gpt-6.2-sol"
    if not re.fullmatch(r"[a-zA-Z0-9._:-]{1,100}", model):
        raise SystemExit("Use a valid model ID.")
    warnings.simplefilter("error", getpass.GetPassWarning)
    try:
        key = getpass.getpass("Paste your API key (hidden): ").strip()
    except getpass.GetPassWarning:
        raise SystemExit(
            "Hidden input is unavailable. Use an interactive terminal; no settings were saved."
        ) from None
    if not re.fullmatch(r"[a-zA-Z0-9_.-]{20,500}", key):
        raise SystemExit("The API key format is invalid. No settings were saved.")
    preserved = []
    if config.exists():
        preserved = [
            line
            for line in config.read_text(encoding="utf-8").splitlines()
            if re.match(r"^(DUFFEL_ACCESS_TOKEN|FLIGHTS_ENABLED)=", line)
        ]
    lines = [
        *preserved,
        f'OPENAI_API_KEY="{key}"',
        f'AI_MODEL="{model}"',
        f'AI_EDIT_MODEL="{model}"',
    ]
    if model.startswith("gpt-6"):
        lines.append("AI_REASONING_EFFORT=low")
    lines.extend(["AI_GENERATION_ENABLED=1", "AI_EDITS_ENABLED=1"])
    descriptor = os.open(config, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(descriptor, "w", encoding="utf-8", newline="\n") as stream:
        stream.write("\n".join(lines) + "\n")
    config.chmod(0o600)
    print("Saved .env.ai.local, excluded from Git and frontend configuration.")
    print(
        "Run npm run verify:openai for the explicitly confirmed connection check, then restart the app."
    )
    print("To turn AI off, remove .env.ai.local or set both AI enable flags to 0.")


if __name__ == "__main__":
    try:
        main()
    except (KeyboardInterrupt, EOFError):
        raise SystemExit("Setup cancelled. No key was printed.") from None
