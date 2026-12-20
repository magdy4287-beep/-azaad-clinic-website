#!/usr/bin/env python3
"""Static guardrails for the autonomous engineering policy core."""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
FILES = {
    "fingerprint": ROOT / "scripts/engineering-agent/incident_fingerprint.py",
    "retry": ROOT / "scripts/engineering-agent/retry_policy.py",
    "repair": ROOT / "scripts/engineering-agent/repair_policy.py",
    "verification": ROOT / "scripts/engineering-agent/verification.py",
    "rollback": ROOT / "scripts/engineering-agent/rollback_policy.py",
    "diagnostics": ROOT / "scripts/engineering-agent/diagnostics.py",
    "report": ROOT / "scripts/engineering-agent/report.py",
}
for name, path in FILES.items():
    if not path.exists():
        raise SystemExit("engineering-agent gate failed: missing " + name)

retry = FILES["retry"].read_text(encoding="utf-8")
repair = FILES["repair"].read_text(encoding="utf-8")
verification = FILES["verification"].read_text(encoding="utf-8")
rollback = FILES["rollback"].read_text(encoding="utf-8")
diagnostics = FILES["diagnostics"].read_text(encoding="utf-8")
report = FILES["report"].read_text(encoding="utf-8")

checks = {
    "bounded three-strategy retry": "DEFAULT_MAX_ATTEMPTS = 3" in retry,
    "30-minute retry budget": "30 * 60" in retry,
    "no human approval wait": '"human_approval_required": False' in retry,
    "production data mutation blocked": "patient_data_mutation" in repair and "production_data_mutation" in repair,
    "credentials and secrets blocked": "credential_change" in repair and "secret_rotation" in repair,
    "safe stop instead of approval": "preserve_evidence_and_report" in repair,
    "command allowlist": "command_not_allowlisted" in verification,
    "no shell execution": "shell=True" not in verification,
    "production data never auto-rewritten": "stop_and_preserve_production_data" in rollback,
    "root cause uses structured evidence": "failure_code" in diagnostics and "error_message" not in diagnostics,
    "report excludes free-form hypothesis": "hypothesis" not in report and "human_approval_required" in report,
}
missing = [name for name, passed in checks.items() if not passed]
if missing:
    raise SystemExit("engineering-agent gate failed: " + ", ".join(missing))

print("Autonomous engineering policy gate: PASS (" + str(len(checks)) + " checks)")
