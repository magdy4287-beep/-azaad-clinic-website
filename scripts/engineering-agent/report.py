"""Structured incident reports containing only allowlisted, non-sensitive metadata."""
from __future__ import annotations

import re

_ALLOWED_ROOT_CAUSES = {
    "syntax_error", "dependency_failure", "timeout", "authorization_failure",
    "route_mapping_failure", "contract_regression", "unknown",
}
_ALLOWED_STATUSES = {"fixed_and_verified", "mitigated", "blocked", "escalated"}
_ALLOWED_OUTCOMES = {"passed", "failed", "skipped", "rolled_back"}
_ALLOWED_STRATEGIES = {"minimal_patch", "alternate_implementation", "contract_alignment"}
_ALLOWED_ROLLBACKS = {"none", "rollback_isolated_change", "stop_and_preserve_production_data", "stop_and_report", "keep_change"}
_SHA = re.compile(r"^[0-9a-f]{7,40}$", re.I)


def build_report(incident: dict, diagnosis: dict, attempts: list, verification: list, rollback: dict, final_status: str) -> dict:
    status = final_status if final_status in _ALLOWED_STATUSES else "escalated"
    root_cause = diagnosis.get("root_cause_code")
    if root_cause not in _ALLOWED_ROOT_CAUSES:
        root_cause = "unknown"

    safe_attempts = []
    for attempt in attempts[:3]:
        outcome = attempt.get("outcome")
        safe_attempts.append({
            "strategy": attempt.get("strategy") if attempt.get("strategy") in _ALLOWED_STRATEGIES else "unknown",
            "outcome": outcome if outcome in _ALLOWED_OUTCOMES else "skipped",
            "commit": attempt.get("commit") if isinstance(attempt.get("commit"), str) and _SHA.fullmatch(attempt["commit"]) else None,
        })

    safe_verification = [
        {
            "check": str(item.get("check", "unknown"))[:64],
            "passed": item.get("passed") is True,
        }
        for item in verification[:20]
    ]

    return {
        "incident_fingerprint": str(incident.get("fingerprint", ""))[:64],
        "source": str(incident.get("source", ""))[:48],
        "workflow": str(incident.get("workflow", ""))[:96],
        "test": str(incident.get("test", ""))[:128],
        "root_cause_code": root_cause,
        "attempts": safe_attempts,
        "verification": safe_verification,
        "rollback_action": rollback.get("action") if rollback.get("action") in _ALLOWED_ROLLBACKS else "none",
        "final_status": status,
        "human_approval_required": False,
    }
