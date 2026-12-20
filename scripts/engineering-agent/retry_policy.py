"""Bounded, non-repeating retry policy for autonomous software repair."""
from __future__ import annotations

STRATEGIES = ("minimal_patch", "alternate_implementation", "contract_alignment")
DEFAULT_MAX_ATTEMPTS = 3
DEFAULT_MAX_SECONDS = 30 * 60


def choose_next_attempt(
    attempts: list[dict],
    elapsed_seconds: float,
    hypothesis: str = "",
    max_attempts: int = DEFAULT_MAX_ATTEMPTS,
    max_seconds: int = DEFAULT_MAX_SECONDS,
) -> dict:
    """Choose a materially different strategy or stop and report; never wait for approval."""
    if elapsed_seconds >= max_seconds:
        return {
            "action": "stop_and_report",
            "reason": "time_budget_exhausted",
            "human_approval_required": False,
        }

    used = {str(item.get("strategy", "")) for item in attempts}
    if len(attempts) >= max_attempts:
        return {
            "action": "stop_and_report",
            "reason": "attempt_budget_exhausted",
            "human_approval_required": False,
        }

    for strategy in STRATEGIES:
        if strategy not in used:
            return {
                "action": "attempt",
                "strategy": strategy,
                "attempt_number": len(attempts) + 1,
                "hypothesis": str(hypothesis)[:240],
                "human_approval_required": False,
            }

    return {
        "action": "stop_and_report",
        "reason": "no_distinct_strategy_remaining",
        "human_approval_required": False,
    }
