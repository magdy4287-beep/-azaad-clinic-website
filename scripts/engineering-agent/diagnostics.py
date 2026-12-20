"""Evidence-based, non-LLM root-cause classification from structured CI metadata."""
from __future__ import annotations

ROOT_CAUSE_CODES = {
    "syntax_error",
    "dependency_failure",
    "timeout",
    "authorization_failure",
    "route_mapping_failure",
    "contract_regression",
    "unknown",
}


def classify_failure(event: dict) -> dict:
    error_type = str(event.get("error_type", "")).lower()
    failure_code = str(event.get("failure_code", "")).lower()
    test_name = str(event.get("test", "")).lower()

    if error_type in {"syntaxerror", "syntax_error"} or failure_code == "syntax_error":
        code = "syntax_error"
    elif error_type in {"modulenotfounderror", "importerror"} or failure_code == "dependency_missing":
        code = "dependency_failure"
    elif error_type in {"timeouterror", "timeout"} or failure_code == "timeout":
        code = "timeout"
    elif failure_code in {"http_401", "http_403", "rbac_denied"}:
        code = "authorization_failure"
    elif failure_code in {"route_not_found", "api_route_missing"}:
        code = "route_mapping_failure"
    elif error_type in {"assertionerror", "assertion_error"} or "contract" in test_name:
        code = "contract_regression"
    else:
        code = "unknown"

    return {
        "root_cause_code": code,
        "confidence": "high" if code != "unknown" else "low",
        "requires_fresh_evidence": code == "unknown",
    }
