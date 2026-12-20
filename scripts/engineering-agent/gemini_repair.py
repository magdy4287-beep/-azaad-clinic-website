"""Free-tier-only Gemini patch proposal adapter for trusted code-only repair context."""
from __future__ import annotations

import json
import os
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from incident_fingerprint import sanitize_text
from patch_policy import validate_patch
from retry_policy import STRATEGIES

ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/interactions"
MODEL = "gemini-3.8-flash"
ALLOWED_CONTEXT_FILES = {
    "ai-operating-center.js",
    "server/ai/provider-adapter.js",
    "server/ai/patient-assistant-public-answer.js",
    "docs/AZAAD_AI_OPERATING_SYSTEM_2026-08-15.md",
}


def _extract_text(payload: dict) -> str:
    if isinstance(payload.get("output_text"), str):
        return payload["output_text"]
    texts = []
    for step in payload.get("steps", []):
        if step.get("type") != "model_output":
            continue
        for part in step.get("content", []):
            if part.get("type") == "text" and isinstance(part.get("text"), str):
                texts.append(part["text"])
    return texts[-1] if texts else ""


def generate_patch(incident: dict, files: dict[str, str], strategy: str, env=None, opener=urlopen) -> dict:
    environment = os.environ if env is None else env
    if (
        environment.get("GEMINI_AI_ENABLED") != "true"
        or environment.get("GEMINI_FREE_TIER_CONFIRMED") != "true"
        or environment.get("GEMINI_BILLING_DISABLED") != "true"
        or not str(environment.get("GEMINI_API_KEY", "")).strip()
    ):
        return {"status": "disabled", "reason": "verified_free_tier_not_enabled"}

    if strategy not in STRATEGIES or not isinstance(files, dict) or not files:
        return {"status": "invalid_context", "reason": "invalid_strategy_or_context"}

    safe_files = {}
    total_size = 0
    for path, source in files.items():
        if path not in ALLOWED_CONTEXT_FILES or not isinstance(source, str):
            return {"status": "invalid_context", "reason": "context_path_not_allowlisted"}
        total_size += len(source.encode("utf-8"))
        if len(source) > 24000 or total_size > 48000:
            return {"status": "invalid_context", "reason": "context_too_large"}
        safe_files[path] = source

    safe_incident = {
        key: sanitize_text(incident.get(key, ""), 160)
        for key in ("fingerprint", "source", "workflow", "job", "failed_step", "root_cause_code")
        if incident.get(key) is not None
    }
    prompt = {
        "task": "Propose one minimal unified diff for a software-only defect.",
        "strategy": strategy,
        "incident_metadata": safe_incident,
        "source_files": safe_files,
        "constraints": [
            "Use only the provided source files and the allowlisted patch paths.",
            "Do not modify authentication, authorization, RBAC, patient data, invoices, migrations, secrets, production data, or existing tests/gates.",
            "Do not add external providers, network calls, patient data access, or billing features.",
            "Return a minimal unified git diff only inside JSON field patch.",
            "Return JSON with exactly two string fields: patch and summary.",
            "Do not include raw logs, personal data, or credentials.",
        ],
    }
    request = Request(
        ENDPOINT,
        data=json.dumps({"model": MODEL, "input": json.dumps(prompt, ensure_ascii=False)}).encode("utf-8"),
        headers={
            "content-type": "application/json",
            "x-goog-api-key": str(environment["GEMINI_API_KEY"]).strip(),
        },
        method="POST",
    )

    try:
        with opener(request, timeout=8) as response:
            payload = json.loads(response.read().decode("utf-8"))
        text = _extract_text(payload)
        parsed = json.loads(text)
        if not isinstance(parsed, dict) or set(parsed) != {"patch", "summary"}:
            return {"status": "invalid_output", "reason": "unexpected_output_shape"}
        if not isinstance(parsed["patch"], str) or not isinstance(parsed["summary"], str):
            return {"status": "invalid_output", "reason": "invalid_output_types"}
        validation = validate_patch(parsed["patch"])
        if not validation["allowed"]:
            return {"status": "rejected", "reason": validation["reason"]}
        if not set(validation["paths"]).issubset(set(safe_files)):
            return {"status": "rejected", "reason": "patch_path_not_in_provided_context"}
        summary = sanitize_text(parsed["summary"], 300)
        if not summary:
            return {"status": "invalid_output", "reason": "empty_summary"}
        return {
            "status": "ready",
            "reason": "validated_patch_ready_for_isolated_tests",
            "patch": parsed["patch"],
            "summary": summary,
            "paths": validation["paths"],
        }
    except (HTTPError, URLError, TimeoutError, OSError, ValueError, TypeError, KeyError):
        return {"status": "unavailable", "reason": "provider_or_response_unavailable"}
