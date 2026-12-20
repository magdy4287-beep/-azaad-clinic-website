"""Rollback decisions are confined to isolated code changes."""
from __future__ import annotations


def evaluate_rollback(state: dict) -> dict:
    if state.get("production_data_touched") is True:
        return {
            "action": "stop_and_preserve_production_data",
            "reason": "production_data_integrity_requires_separate_incident_handling",
        }
    if state.get("regression_detected") is True and state.get("isolated_branch") is True:
        return {
            "action": "rollback_isolated_change",
            "reason": "verification_detected_regression",
        }
    if state.get("regression_detected") is True:
        return {
            "action": "stop_and_report",
            "reason": "cannot_safely_rollback_non_isolated_change",
        }
    return {"action": "keep_change", "reason": "no_regression_detected"}
