"""Local free-tier Gemini setup. One child owns console input, including hidden keys."""

import getpass
import os
import re
import sys
import warnings
from pathlib import Path

MODELS = {"gemini-3.1-flash-lite", "gemini-3-flash-preview"}


def main():
    if not sys.stdin.isatty() or not sys.stdout.isatty():
        raise SystemExit("Run npm run setup:gemini in your interactive terminal.")
    config = Path(__file__).resolve().parents[1] / ".env.ai.local"
    print("Free Gemini setup. This command makes no API calls and does not enable billing.")
    print(
        "Create a Free-tier project/key at https://aistudio.google.com/api-keys. Leave billing disabled."
    )
    print(
        "The key alone cannot prove a project's billing status; check the Billing Tier column in AI Studio."
    )
    if (
        config.exists()
        and input("Replace current AI settings with free Gemini? Type yes: ").strip().lower()
        != "yes"
    ):
        return
    if (
        input("Is this project's tier Free, with no billing account linked? Type yes: ")
        .strip()
        .lower()
        != "yes"
    ):
        return
    print(
        "Google may use free-tier input/output to improve products. Use non-sensitive example trip text."
    )
    if (
        input("Use free Gemini for non-sensitive trip examples? Type yes: ").strip().lower()
        != "yes"
    ):
        return
    model = input("Free model [gemini-3.1-flash-lite]: ").strip() or "gemini-3.1-flash-lite"
    if model not in MODELS:
        raise SystemExit(
            "Choose gemini-3.1-flash-lite or gemini-3-flash-preview. Other models are blocked in this setup."
        )
    warnings.simplefilter("error", getpass.GetPassWarning)
    try:
        key = getpass.getpass("Paste your Gemini API key (hidden): ").strip()
    except getpass.GetPassWarning:
        raise SystemExit("Hidden input is unavailable. No settings were saved.") from None
    if not re.fullmatch(r"[a-zA-Z0-9_.-]{20,500}", key):
        raise SystemExit("The key format is invalid. No settings were saved.")
    preserved = []
    if config.exists():
        preserved = [
            line
            for line in config.read_text(encoding="utf-8").splitlines()
            if re.match(r"^(DUFFEL_ACCESS_TOKEN|FLIGHTS_ENABLED)=", line)
        ]
    lines = [
        *preserved,
        "AI_PROVIDER=gemini",
        "AI_FREE_ONLY=1",
        "GEMINI_FREE_PROJECT_CONFIRMED=1",
        f'GEMINI_API_KEY="{key}"',
        f'AI_MODEL="{model}"',
        f'AI_EDIT_MODEL="{model}"',
        "AI_GENERATION_ENABLED=1",
        "AI_EDITS_ENABLED=1",
    ]
    descriptor = os.open(config, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(descriptor, "w", encoding="utf-8", newline="\n") as stream:
        stream.write("\n".join(lines) + "\n")
    config.chmod(0o600)
    print("Saved private free-tier settings. OpenAI credentials were not carried over.")
    print(
        "Run npm run verify:gemini for one free-quota connection check; restart the app after setup."
    )


if __name__ == "__main__":
    try:
        main()
    except (KeyboardInterrupt, EOFError):
        raise SystemExit("Setup cancelled. No key was printed.") from None
