"""Server-side model settings shared by chat and the Build Advisor."""
import os
from pathlib import Path

CLAUDE_MODEL = os.environ.get("HEXCALL_CLAUDE_MODEL", "claude-opus-5")


def default_provider():
    return (os.environ.get("HEXCALL_LLM") or "claude").lower()


def claude_configured():
    return bool(os.environ.get("ANTHROPIC_API_KEY") or os.environ.get("ANTHROPIC_AUTH_TOKEN")
                or Path("~/.config/anthropic").expanduser().exists())


def ollama_settings():
    return (os.environ.get("OLLAMA_HOST", "http://localhost:11434").rstrip("/"),
            os.environ.get("HEXCALL_OLLAMA_MODEL", "qwen2.5:14b"))
