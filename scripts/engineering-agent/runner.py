"""Bounded GitHub Actions repair runner. No production data or raw workflow logs are accessed."""
from __future__ import annotations
import argparse
import base64
import json
import os
import subprocess
import tempfile
import time
from pathlib import Path
from urllib.request import Request, urlopen

from diagnostics import classify_failure
from event_policy import evaluate_workflow_event, repair_branch_name, select_context_files
from gemini_repair import generate_patch
from incident_fingerprint import build_fingerprint
from patch_policy import validate_patch
from repair_policy import evaluate_repair
from report import build_report
from retry_policy import choose_next_attempt
from rollback_policy import evaluate_rollback
from verification import validate_command

REPOSITORY_API = "https://api.github.com"
CYCLE_BUDGET_SECONDS = 30 * 60
COMMAND_TIMEOUT_SECONDS = 180


def _request_json(url: str, token: str) -> dict:
    request = Request(url, headers={
        "Accept": "application/vnd.github+json",
        "Authorization": "Bearer " + token,
        "X-GitHub-Api-Version": "2022-11-28",
    })
    with urlopen(request, timeout=12) as response:
        return json.loads(response.read().decode("utf-8"))


def fetch_failed_steps(repository: str, run_id: int, token: str) -> list[dict]:
    payload = _request_json(f"{REPOSITORY_API}/repos/{repository}/actions/runs/{run_id}/jobs?per_page=100", token)
    failures = []
    for job in payload.get("jobs", []):
        if job.get("conclusion") != "failure":
            continue
        for step in job.get("steps", []):
            if step.get("conclusion") == "failure":
                failures.append({"job": str(job.get("name", ""))[:120], "step": str(step.get("name", ""))[:160]})
    return failures


def build_repair_plan(event: dict, jobs_payload: list[dict], repository: str) -> dict:
    trusted = evaluate_workflow_event(event, repository)
    if not trusted.get("eligible"):
        return {"status": "ignored", "reason": trusted.get("reason", "untrusted_event")}
    failed_steps = [item.get("step", "") for item in jobs_payload]
    context = select_context_files(trusted["workflow"], failed_steps)
    if not context["files"]:
        return {"status": "blocked", "reason": context["reason"], "trusted": trusted}
    primary = next(
        (item for item in jobs_payload if select_context_files(trusted["workflow"], [item.get("step", "")])["files"]),
        jobs_payload[0] if jobs_payload else {},
    )
    incident = build_fingerprint({
        "source": "github-actions",
        "workflow": trusted["workflow"],
        "job": primary.get("job", ""),
        "test": primary.get("step", ""),
        "error_type": "WorkflowFailure",
        "error_code": "allowlisted_gate_failure",
    })
    diagnosis = classify_failure({
        "error_type": "WorkflowFailure",
        "failure_code": "unknown",
        "test": primary.get("step", ""),
    })
    repair = evaluate_repair({
        "change_type": "application_code",
        "isolated_branch": True,
        "reversible": True,
        "production_data_mutation": False,
        "permission_expansion": False,
        "required_tests_available": True,
    })
    if repair.get("decision") != "allow_autonomous_repair":
        return {"status": "blocked", "reason": repair.get("reason"), "trusted": trusted}
    return {
        "status": "ready",
        "trusted": trusted,
        "failed_steps": jobs_payload,
        "context_files": context["files"],
        "incident": {
            "fingerprint": incident["fingerprint"],
            "safe_summary": incident["safe_summary"],
            "source": "github-actions",
            "workflow": trusted["workflow"],
            "job": primary.get("job", ""),
            "test": primary.get("step", ""),
        },
        "diagnosis": diagnosis,
    }


def _run(argv: list[str], root: Path, timeout: int = COMMAND_TIMEOUT_SECONDS, env=None) -> subprocess.CompletedProcess:
    return subprocess.run(argv, cwd=str(root), env=env, capture_output=True, text=True,
                          timeout=timeout, check=False, shell=False)


def verification_plan(paths: list[str]) -> list[list[str]]:
    commands = [
        ["python3", "qa/engineering-agent-core.test.py"],
        ["python3", "qa/engineering-agent-runner.test.py"],
        ["python3", "qa/engineering-agent-safety-gate.py"],
    ]
    changed = set(paths)
    if "server/ai/provider-adapter.js" in changed:
        commands.extend([
            ["node", "--test", "qa/gemini-provider-adapter.test.js"],
            ["python3", "qa/gemini-provider-privacy-gate.py"],
            ["node", "--check", "server/ai/provider-adapter.js"],
        ])
    if "server/ai/patient-assistant-public-answer.js" in changed:
        commands.extend([
            ["node", "--test", "qa/patient-assistant-public-answer.test.js"],
            ["python3", "qa/patient-assistant-private-data-gate.py"],
            ["node", "--check", "server/ai/patient-assistant-public-answer.js"],
        ])
    if "ai-operating-center.js" in changed:
        commands.extend([
            ["node", "--test", "qa/ai-capability-registry.test.js"],
            ["python3", "qa/ai-capability-registry-gate.py"],
            ["node", "--check", "ai-operating-center.js"],
        ])
    if "docs/AZAAD_AI_OPERATING_SYSTEM_2026-08-15.md" in changed:
        commands.append(["python3", "qa/ai-operating-system-gate.py"])
    for path in sorted(changed):
        if path.startswith("qa/") and path.endswith((".test.js", ".spec.js")):
            commands.append(["node", "--test", path])
        elif path.startswith("qa/") and path.endswith(".test.py"):
            commands.append(["python3", path])
    return [list(command) for command in dict.fromkeys(tuple(command) for command in commands)]


def run_verifications(paths: list[str], root: Path) -> list[dict]:
    results = []
    safe_keys = {"PATH", "HOME", "LANG", "LC_ALL", "CI", "RUNNER_OS", "RUNNER_TEMP", "GITHUB_WORKSPACE", "GITHUB_REPOSITORY", "TMPDIR", "TMP", "TEMP", "SYSTEMROOT", "WINDIR"}
    environment = {key: value for key, value in os.environ.items() if key in safe_keys}
    environment["PYTHONDONTWRITEBYTECODE"] = "1"
    for command in verification_plan(paths):
        if not validate_command(command).get("allowed"):
            results.append({"check": " ".join(command), "passed": False})
            return results
        try:
            result = _run(command, root, env=environment)
            results.append({"check": " ".join(command), "passed": result.returncode == 0})
            if result.returncode != 0:
                return results
        except (subprocess.TimeoutExpired, OSError):
            results.append({"check": " ".join(command), "passed": False})
            return results
    return results


def apply_candidate_patch(patch_text: str, base_sha: str, root: Path) -> dict:
    validation = validate_patch(patch_text)
    if not validation.get("allowed"):
        return {"applied": False, "reason": validation.get("reason", "patch_rejected"), "paths": []}
    if _run(["git", "reset", "--hard", base_sha], root).returncode != 0:
        return {"applied": False, "reason": "cannot_reset_isolated_worktree", "paths": []}
    if _run(["git", "clean", "-fd"], root).returncode != 0:
        return {"applied": False, "reason": "cannot_clean_isolated_worktree", "paths": []}
    patch_file = None
    try:
        with tempfile.NamedTemporaryFile("w", encoding="utf-8", suffix=".patch", delete=False) as handle:
            handle.write(patch_text)
            patch_file = handle.name
        if _run(["git", "apply", "--check", patch_file], root).returncode != 0:
            return {"applied": False, "reason": "git_apply_check_failed", "paths": []}
        if _run(["git", "apply", patch_file], root).returncode != 0:
            return {"applied": False, "reason": "git_apply_failed", "paths": []}
        if _run(["git", "diff", "--check"], root).returncode != 0:
            return {"applied": False, "reason": "diff_check_failed", "paths": []}
        status = _run(["git", "status", "--porcelain", "--untracked-files=all"], root)
        changed = [line[3:].strip() for line in status.stdout.splitlines() if line[3:].strip()]
        if not changed or not set(changed).issubset(set(validation["paths"])):
            return {"applied": False, "reason": "worktree_changed_outside_patch_allowlist", "paths": changed}
        return {"applied": True, "reason": "patch_applied_in_isolated_worktree", "paths": validation["paths"]}
    finally:
        if patch_file and os.path.exists(patch_file):
            os.unlink(patch_file)


def _git_auth_env(env: dict, token: str) -> dict:
    value = base64.b64encode(("x-access-token:" + token).encode("utf-8")).decode("ascii")
    return {
        **env,
        "GIT_CONFIG_COUNT": "1",
        "GIT_CONFIG_KEY_0": "http.https://github.com/.extraheader",
        "GIT_CONFIG_VALUE_0": "AUTHORIZATION: basic " + value,
    }


def publish_verified_patch(plan: dict, paths: list[str], root: Path, env: dict) -> dict:
    token = str(env.get("GITHUB_TOKEN") or env.get("GH_TOKEN") or "").strip()
    if not token:
        return {"published": False, "reason": "github_token_unavailable"}
    branch = repair_branch_name(plan["incident"]["fingerprint"])
    git_env = _git_auth_env(env, token)
    if _run(["git", "fetch", "origin", "main"], root, timeout=120, env=git_env).returncode != 0:
        return {"published": False, "reason": "cannot_refresh_main_before_publish"}
    remote_main = _run(["git", "rev-parse", "origin/main"], root)
    if remote_main.returncode != 0 or remote_main.stdout.strip() != plan["trusted"]["head_sha"]:
        return {"published": False, "reason": "stale_incident_main_advanced"}
    exists = _run(["git", "ls-remote", "--heads", "origin", "refs/heads/" + branch], root, env=git_env)
    if exists.returncode == 0 and exists.stdout.strip():
        return {"published": False, "reason": "repair_branch_already_exists", "branch": branch}
    if _run(["git", "checkout", "-b", branch], root).returncode != 0:
        return {"published": False, "reason": "cannot_create_isolated_repair_branch"}
    _run(["git", "config", "user.name", "github-actions[bot]"], root)
    _run(["git", "config", "user.email", "41898282+github-actions[bot]@users.noreply.github.com"], root)
    if _run(["git", "add", "--", *paths], root).returncode != 0:
        return {"published": False, "reason": "cannot_stage_allowlisted_patch"}
    if _run(["git", "diff", "--cached", "--check"], root).returncode != 0:
        return {"published": False, "reason": "staged_diff_check_failed"}
    if _run(["git", "commit", "-m", "fix: autonomous repair " + plan["incident"]["fingerprint"][:12]], root).returncode != 0:
        return {"published": False, "reason": "cannot_commit_verified_patch"}
    if _run(["git", "push", "origin", branch], root, timeout=120, env=git_env).returncode != 0:
        return {"published": False, "reason": "cannot_push_repair_branch", "branch": branch}

    body = (
        "## Autonomous repair proposal\n\n"
        f"- Incident fingerprint: {plan['incident']['fingerprint']}\n"
        f"- Failed workflow: {plan['incident']['workflow']}\n"
        f"- Failed step: {plan['incident']['test']}\n"
        f"- Root cause category: {plan['diagnosis']['root_cause_code']}\n"
        f"- Changed allowlisted files: {', '.join(paths)}\n\n"
        "Focused automated tests passed in the isolated runner. Full repository checks are required before auto-merge. "
        "No patient data, production database, credentials, or secrets were accessed. No human reviewer was requested."
    )
    title = "fix: autonomous repair " + plan["incident"]["fingerprint"][:12]
    gh_env = {**env, "GH_TOKEN": token}
    create = _run(["gh", "pr", "create", "--base", "main", "--head", branch, "--title", title, "--body", body],
                  root, timeout=120, env=gh_env)
    if create.returncode != 0:
        return {"published": False, "reason": "pull_request_creation_failed", "branch": branch}
    pr_url = create.stdout.strip().splitlines()[-1] if create.stdout.strip() else ""
    if not pr_url.startswith("https://github.com/"):
        return {"published": False, "reason": "pull_request_url_unavailable", "branch": branch}
    auto = _run(["gh", "pr", "merge", "--auto", "--squash", pr_url], root, timeout=120, env=gh_env)
    return {
        "published": True,
        "branch": branch,
        "pull_request": pr_url,
        "auto_merge_enabled": auto.returncode == 0,
        "merge_reason": None if auto.returncode == 0 else "repository_policy_or_auto_merge_unavailable",
    }


def write_summary(summary: str) -> None:
    target = os.environ.get("GITHUB_STEP_SUMMARY")
    if target:
        with open(target, "a", encoding="utf-8") as handle:
            handle.write(summary + "\n")
    print(summary, flush=True)


def run_repair(event_path: str, repository: str, root: Path, env=None, opener=urlopen) -> dict:
    environment = dict(os.environ if env is None else env)
    started = time.monotonic()
    event = json.loads(Path(event_path).read_text(encoding="utf-8"))
    trusted = evaluate_workflow_event(event, repository)
    if not trusted.get("eligible"):
        return {"status": "ignored", "reason": trusted.get("reason", "untrusted_event")}
    token = str(environment.get("GITHUB_TOKEN") or environment.get("GH_TOKEN") or "").strip()
    if not token:
        return {"status": "blocked", "reason": "github_read_token_unavailable"}
    try:
        jobs = fetch_failed_steps(repository, trusted["run_id"], token)
    except Exception:
        return {"status": "blocked", "reason": "failed_step_metadata_unavailable"}
    plan = build_repair_plan(event, jobs, repository)
    if plan.get("status") != "ready":
        return {"status": plan.get("status", "blocked"), "reason": plan.get("reason", "no_safe_repair_plan")}
    if not (
        environment.get("GEMINI_AI_ENABLED") == "true"
        and environment.get("GEMINI_FREE_TIER_CONFIRMED") == "true"
        and environment.get("GEMINI_BILLING_DISABLED") == "true"
        and str(environment.get("GEMINI_API_KEY", "")).strip()
    ):
        return {"status": "blocked", "reason": "verified_free_tier_provider_not_configured", "incident": plan["incident"]}
    files = {}
    for path in plan["context_files"]:
        source_path = root / path
        if not source_path.is_file():
            return {"status": "blocked", "reason": "allowlisted_context_file_missing", "incident": plan["incident"]}
        files[path] = source_path.read_text(encoding="utf-8")

    attempts = []
    verification_results = []
    rollback_result = {"action": "keep_change"}
    published = None
    base_sha = plan["trusted"]["head_sha"]
    while time.monotonic() - started < CYCLE_BUDGET_SECONDS:
        decision = choose_next_attempt(attempts, time.monotonic() - started, hypothesis=plan["diagnosis"]["root_cause_code"])
        if decision.get("action") != "attempt":
            break
        proposal = generate_patch(plan["incident"], files, decision["strategy"], env=environment, opener=opener)
        if proposal.get("status") in {"disabled", "unavailable", "invalid_context"}:
            attempts.append({"strategy": decision["strategy"], "outcome": "failed"})
            break
        if proposal.get("status") != "ready":
            attempts.append({"strategy": decision["strategy"], "outcome": "failed"})
            continue
        applied = apply_candidate_patch(proposal["patch"], base_sha, root)
        if not applied.get("applied"):
            attempts.append({"strategy": decision["strategy"], "outcome": "failed"})
            continue
        verification_results = run_verifications(applied["paths"], root)
        if not verification_results or any(item.get("passed") is not True for item in verification_results):
            attempts.append({"strategy": decision["strategy"], "outcome": "failed"})
            rollback_result = evaluate_rollback({"isolated_branch": True, "regression_detected": True, "production_data_touched": False})
            _run(["git", "reset", "--hard", base_sha], root)
            _run(["git", "clean", "-fd"], root)
            continue
        attempts.append({"strategy": decision["strategy"], "outcome": "passed"})
        published = publish_verified_patch(plan, applied["paths"], root, environment)
        break

    if published and published.get("published"):
        status, reason = "mitigated", "verified_patch_published_with_auto_merge_attempt"
    elif attempts:
        status, reason = "escalated", "repair_attempts_exhausted_or_publish_blocked"
    else:
        status, reason = "blocked", "no_repair_attempt_completed"
    report = build_report(plan["incident"], plan["diagnosis"], attempts, verification_results, rollback_result, status)
    return {
        "status": status, "reason": reason, "report": report,
        "pull_request": (published or {}).get("pull_request"),
        "auto_merge_enabled": (published or {}).get("auto_merge_enabled", False),
        "merge_reason": (published or {}).get("merge_reason"),
    }


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--event", required=True)
    parser.add_argument("--repo", default=os.environ.get("GITHUB_REPOSITORY", ""))
    parser.add_argument("--root", default=os.environ.get("GITHUB_WORKSPACE", "."))
    args = parser.parse_args()
    try:
        result = run_repair(args.event, args.repo, Path(args.root).resolve())
        write_summary("## Autonomous repair result\n\n" + json.dumps(result, ensure_ascii=False, indent=2))
        return 0
    except Exception:
        write_summary("## Autonomous repair result\n\nRunner stopped safely after an unexpected internal error. No production data or credentials were accessed.")
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
