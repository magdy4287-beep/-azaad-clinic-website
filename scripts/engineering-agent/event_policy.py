"""Trusted GitHub workflow-run intake policy for the autonomous repair runner."""
from __future__ import annotations

import re

ALLOWED_WORKFLOWS = {"Azaad AI Operating System Gate"}
SAFE_STEP_FILES = {
    "Validate AI operating contract": ("docs/AZAAD_AI_OPERATING_SYSTEM_2026-08-15.md",),
    "Validate Gemini provider privacy and free-tier boundary": ("server/ai/provider-adapter.js",),
}
SAFE_TEST_FILES = {
    "uses Interactions API with aggregate counts only and extracts validated summary": ("server/ai/provider-adapter.js",),
    "falls back locally on provider errors without retrying or exposing provider details": ("server/ai/provider-adapter.js",),
    "rejects model output with unsupported numbers or medical/financial instructions": ("server/ai/provider-adapter.js",),
    "general clinic questions remain eligible for public-information handling": ("server/ai/patient-assistant-public-answer.js",),
    "asks for a date when a doctor appointment is requested without one": ("server/ai/patient-assistant-public-answer.js",),
}


def evaluate_workflow_event(event: dict, repository_full_name: str) -> dict:
    workflow = event.get("workflow_run") if isinstance(event, dict) else None
    repository = event.get("repository") if isinstance(event, dict) else None
    if not isinstance(workflow, dict) or not isinstance(repository, dict):
        return {"eligible": False, "reason": "invalid_event_payload"}

    head_repository = workflow.get("head_repository") or {}
    if repository.get("full_name") != repository_full_name or head_repository.get("full_name") != repository_full_name:
        return {"eligible": False, "reason": "repository_mismatch"}
    if workflow.get("event") != "push" or workflow.get("head_branch") != "main":
        return {"eligible": False, "reason": "not_trusted_main_push"}
    if workflow.get("conclusion") != "failure":
        return {"eligible": False, "reason": "workflow_not_failed"}
    if workflow.get("name") not in ALLOWED_WORKFLOWS:
        return {"eligible": False, "reason": "workflow_not_allowlisted"}

    head_sha = str(workflow.get("head_sha") or "")
    run_id = workflow.get("id") or workflow.get("run_id")
    if not re.fullmatch(r"[0-9a-f]{40}", head_sha) or not isinstance(run_id, int):
        return {"eligible": False, "reason": "missing_run_identity"}

    return {
        "eligible": True,
        "reason": "trusted_allowlisted_main_failure",
        "workflow": workflow["name"],
        "head_sha": head_sha,
        "run_id": run_id,
        "branch": "main",
    }


def select_context_files(workflow_name: str, failed_steps: list[str], failed_tests: list[str] | None = None) -> dict:
    if workflow_name not in ALLOWED_WORKFLOWS:
        return {"files": [], "reason": "workflow_not_allowlisted"}
    selected = []
    for step in failed_steps:
        selected.extend(SAFE_STEP_FILES.get(str(step), ()))
    for test_name in failed_tests or []:
        selected.extend(SAFE_TEST_FILES.get(str(test_name), ()))
    unique = sorted(set(selected))
    if not unique:
        return {"files": [], "reason": "no_safe_context_mapping"}
    return {"files": unique, "reason": "safe_context_selected"}


def repair_branch_name(fingerprint: str) -> str:
    safe = re.sub(r"[^0-9a-f]", "", str(fingerprint).lower())[:12]
    if len(safe) < 8:
        raise ValueError("incident fingerprint is not valid")
    return "ai-repair/" + safe
