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
    "patch_policy": ROOT / "scripts/engineering-agent/patch_policy.py",
    "event_policy": ROOT / "scripts/engineering-agent/event_policy.py",
    "gemini_repair": ROOT / "scripts/engineering-agent/gemini_repair.py",
    "runner": ROOT / "scripts/engineering-agent/runner.py",
    "repair_workflow": ROOT / ".github/workflows/azaad-autonomous-repair.yml",
    "workflow_registry": ROOT / "docs/AZAAD_WORKFLOW_OWNERSHIP_REGISTRY.md",
    "execution_host_spec": ROOT / "docs/specs/2026-12-20-autonomous-repair-execution-host.md",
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
patch_policy = FILES["patch_policy"].read_text(encoding="utf-8")
event_policy = FILES["event_policy"].read_text(encoding="utf-8")
gemini_repair = FILES["gemini_repair"].read_text(encoding="utf-8")
runner = FILES["runner"].read_text(encoding="utf-8")
repair_workflow = FILES["repair_workflow"].read_text(encoding="utf-8")
workflow_registry = FILES["workflow_registry"].read_text(encoding="utf-8")
execution_host_spec = FILES["execution_host_spec"].read_text(encoding="utf-8")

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
    "strict patch size and file budgets": "MAX_PATCH_BYTES = 64 * 1024" in patch_policy and "MAX_FILES = 5" in patch_policy,
    "sensitive path and data markers denied": "path_outside_repair_allowlist" in patch_policy and "private_patient_or_billing_data_marker" in patch_policy,
    "patch deletion and secret rejection": "deletion_not_allowed" in patch_policy and "secret_material_detected" in patch_policy,
    "all QA files are excluded from autonomous patches": "_ALLOWED_PREFIXES = ()" in patch_policy and '"qa/' not in patch_policy,
    "trusted main-only workflow intake": 'workflow.get("head_branch") != "main"' in event_policy and 'workflow.get("event") != "push"' in event_policy,
    "repair provider requires verified free tier": "GEMINI_FREE_TIER_CONFIRMED" in gemini_repair and "GEMINI_BILLING_DISABLED" in gemini_repair and "GEMINI_AI_ENABLED" in gemini_repair,
    "repair provider excludes raw logs and errors": "error_message" not in gemini_repair and "raw logs" in gemini_repair,
    "repair provider validates patches": 'validate_patch(parsed["patch"])' in gemini_repair and "patch_path_not_in_provided_context" in gemini_repair,
    "repair provider context is allowlisted": "ALLOWED_CONTEXT_FILES" in gemini_repair,
    "repair patch stays within supplied context": "patch_path_not_in_provided_context" in gemini_repair,
    "runner uses a 30-minute bounded cycle": "CYCLE_BUDGET_SECONDS = 30 * 60" in runner,
    "runner uses fixed argv without shell": "shell=False" in runner and "shell=True" not in runner,
    "verification subprocess environment excludes credentials": "safe_keys =" in runner and "GEMINI_API_KEY" not in runner.split("safe_keys =", 1)[1].split("}", 1)[0] and "GITHUB_TOKEN" not in runner.split("safe_keys =", 1)[1].split("}", 1)[0],
    "runner rejects stale main commits": "stale_incident_main_advanced" in runner,
    "runner reads job metadata, not raw logs": "jobs?per_page=100" in runner and "/logs" not in runner,
    "runner uses automatic merge without reviewers": '"gh", "pr", "merge", "--auto", "--squash"' in runner and "No human reviewer was requested." in runner and "gh pr review" not in runner,
    "workflow is main-only and permission-scoped": "workflow_run:" in repair_workflow and "branches: [main]" in repair_workflow and "actions: read" in repair_workflow and "contents: write" in repair_workflow and "pull-requests: write" in repair_workflow,
    "checkout does not persist token credentials": "persist-credentials: false" in repair_workflow,
    "checkout does not persist token credentials": "persist-credentials: false" in repair_workflow,
    "workflow has no production credentials": all(name not in repair_workflow for name in ("DATABASE_URL", "NEON_API_KEY", "APPWRITE_API_KEY", "VERCEL_TOKEN")),
    "executor is registered in canonical workflow inventory": "`azaad-autonomous-repair.yml`" in workflow_registry,
    "execution host documents no approval wait": "does not request a reviewer" in execution_host_spec and "auto-merge" in execution_host_spec,
    "execution host documents no production database access": "No database or Vercel secrets" in execution_host_spec and "Production deployment remains separate" in execution_host_spec,
}
missing = [name for name, passed in checks.items() if not passed]
if missing:
    raise SystemExit("engineering-agent gate failed: " + ", ".join(missing))

print("Autonomous engineering policy gate: PASS (" + str(len(checks)) + " checks)")
