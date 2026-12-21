"""Secret masking engine to prevent leaking credentials, tokens, or keys in logs and UI."""

from __future__ import annotations

import re
from typing import Any

REDACTED = "***REDACTED***"

# Patterns ordered from most specific to general.
_PATTERNS: list[tuple[re.Pattern[str], str]] = [
    # Database connection strings with embedded credentials: scheme://user:password@host
    (
        re.compile(
            r"\b((?:mysql|mysql2|postgres|postgresql|mongodb(?:\+srv)?|redis|amqp|mssql)://[^:\s/@]+:)([^@\s/]+)(@)",
            re.IGNORECASE,
        ),
        rf"\g<1>{REDACTED}\g<3>",
    ),
    # Authorization headers and Bearer tokens
    (
        re.compile(
            r"(Authorization\s*[:=]\s*(?:Bearer|Basic|Token)\s+)([A-Za-z0-9._~+/=-]+)",
            re.IGNORECASE,
        ),
        rf"\g<1>{REDACTED}",
    ),
    (
        re.compile(r"\b(Bearer\s+)([A-Za-z0-9._~+/=-]{8,})", re.IGNORECASE),
        rf"\g<1>{REDACTED}",
    ),
    # Well-known API key / token prefixes (Google/Gemini, OpenAI, GitHub, JWT)
    (re.compile(r"\bAIza[0-9A-Za-z_-]{20,}\b"), REDACTED),
    (re.compile(r"\bgh[pousr]_[0-9A-Za-z]{20,}\b"), REDACTED),
    (re.compile(r"\bgithub_pat_[0-9A-Za-z_]{20,}\b"), REDACTED),
    (re.compile(r"\bsk-[A-Za-z0-9_-]{16,}\b"), REDACTED),
    (re.compile(r"\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b"), REDACTED),
    # Query string token parameters (?token=..., &api_key=...)
    (
        re.compile(
            r"([?&](?:token|access_token|refresh_token|api_key|apikey|secret|password|key)=)([^&\s]+)",
            re.IGNORECASE,
        ),
        rf"\g<1>{REDACTED}",
    ),
    # Key=value or Key: value pairs for sensitive env/config names
    (
        re.compile(
            r"""((?:["']?[A-Z0-9_]*(?:PASSWORD|PASSWD|SECRET|API_KEY|APIKEY|ACCESS_TOKEN|REFRESH_TOKEN|AUTH_TOKEN|PRIVATE_KEY|WEBHOOK_SECRET|DATABASE_URL|MYSQL_ROOT_PASSWORD|MYSQL_PASSWORD|GITHUB_TOKEN|GEMINI_API_KEY|CONSOLE_TOKEN|SESSION_TOKEN)[A-Z0-9_]*["']?)\s*[:=]\s*["']?)([^"'\s,;]+)(["']?)""",
            re.IGNORECASE,
        ),
        rf"\g<1>{REDACTED}\g<3>",
    ),
    # JSON fields like "password": "...", "accessToken": "...", "apiKey": "..."
    (
        re.compile(
            r"""(["'](?:password|passwd|secret|api_?key|access_?token|refresh_?token|token|authorization|cookie|set-cookie)["']\s*:\s*["'])([^"']+)(["'])""",
            re.IGNORECASE,
        ),
        rf"\g<1>{REDACTED}\g<3>",
    ),
    # CLI password flags like -p<password> or --password=<password>
    (
        re.compile(r"(--password(?:=|\s+))([^\s]+)", re.IGNORECASE),
        rf"\g<1>{REDACTED}",
    ),
    (
        re.compile(r"(\s-p)([^\s-][^\s]*)", re.IGNORECASE),
        rf"\g<1>{REDACTED}",
    ),
]

SENSITIVE_ENV_KEY_RE = re.compile(
    r"(PASSWORD|PASSWD|SECRET|KEY|TOKEN|CREDENTIAL|AUTH|PRIVATE|COOKIE|DATABASE_URL)",
    re.IGNORECASE,
)


def mask_secrets(text: str | None) -> str:
    """Mask passwords, API keys, tokens, DB credentials, and auth headers in text."""
    if not text:
        return ""
    masked = text
    for pattern, replacement in _PATTERNS:
        masked = pattern.sub(replacement, masked)
    return masked


def mask_env_value(key: str, value: str) -> str:
    """Mask an environment variable value if its key indicates sensitivity."""
    if not value:
        return ""
    if SENSITIVE_ENV_KEY_RE.search(key):
        return REDACTED
    return mask_secrets(value)


def mask_dict(data: dict[str, Any]) -> dict[str, Any]:
    """Recursively mask sensitive values in a dictionary."""
    result: dict[str, Any] = {}
    for k, v in data.items():
        if isinstance(v, dict):
            result[k] = mask_dict(v)
        elif isinstance(v, list):
            result[k] = [
                mask_dict(item) if isinstance(item, dict) else (mask_secrets(item) if isinstance(item, str) else item)
                for item in v
            ]
        elif isinstance(v, str):
            result[k] = mask_env_value(k, v)
        else:
            result[k] = v
    return result
