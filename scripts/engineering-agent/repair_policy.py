"""Risk policy for autonomous repair; unsafe operations stop rather than request approval."""
from __future__ import annotations

_BLOCKED_TYPES = {
    "patient_data_mutation",
    "production_database_migration",
    "credential_change",
    "secret_rotation",
    "irreversible_operation",
    "external_communication",
    "financial_transaction",
    "production_permission_grant",
}


def evaluate_repair(change: dict) -> dict:
    change_type = str(change.get("change_type", "unknown"))
    if change_type in _BLOCKED_TYPES or bool(change.get("production_data_mutation")):
        return {
            "decision": "safe_stop",
            "reason": "operation_outside_autonomous_code_repair_scope",
            "next_action": "preserve_evidence_and_report",
            "human_approval_required": False,
        }

    safe = (
        change_type in {"application_code", "test", "documentation", "ci_configuration"}
        and change.get("isolated_branch") is True
        and change.get("reversible") is True
        and change.get("permission_expansion") is False
        and change.get("required_tests_available") is True
    )
    if not safe:
        return {
            "decision": "safe_stop",
            "reason": "repair_safety_preconditions_not_proven",
            "next_action": "preserve_evidence_and_report",
            "human_approval_required": False,
        }

    return {
        "decision": "allow_autonomous_repair",
        "reason": "bounded_reversible_code_change",
        "next_action": "implement_and_verify",
        "human_approval_required": False,
    }
