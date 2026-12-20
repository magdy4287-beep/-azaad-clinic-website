"""Deterministic, privacy-minimizing incident fingerprints for the repair agent."""
from __future__ import annotations

import hashlib
import json
import re
from typing import Any

_FIELDS = ("source", "workflow", "job", "test", "error_type", "error_message")
_EMAIL = re.compile(r"\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b", re.I)
_PHONE = re.compile(r"(?<!\w)(?:\+?\d[\d\s().-]{7,}\d)(?!\w)")
_TOKEN = re.compile(r"\b(?:sk-[A-Za-z0-9_-]{8,}|AIza[0-9A-Za-z_-]{20,}|gh[pousr]_[A-Za-z0-9]{20,})\b")
_BEARER = re.compile(r"(?i)\bBearer\s+[A-Za-z0-9._~+/-]+=*")
_UUID = re.compile(r"\b[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\b", re.I)


def sanitize_text(value: Any, limit: int = 512) -> str:
    text = str(value or "")
    text = _BEARER.sub("Bearer [REDACTED]", text)
    text = _TOKEN.sub("[SECRET]", text)
    text = _EMAIL.sub("[EMAIL]", text)
    text = _PHONE.sub("[PHONE]", text)
    text = _UUID.sub("[ID]", text)
    return re.sub(r"\s+", " ", text).strip()[:limit]


def build_fingerprint(incident: dict[str, Any]) -> dict[str, str]:
    """Hash an allowlisted, sanitized incident shape; never retain raw log text."""
    safe = {
        field: sanitize_text(incident.get(field, ""), 512 if field == "error_message" else 160).lower()
        for field in _FIELDS
    }
    canonical = json.dumps(safe, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    digest = hashlib.sha256(canonical.encode("utf-8")).hexdigest()
    summary = " | ".join(value for key, value in safe.items() if value)
    return {"fingerprint": digest, "safe_summary": summary}
