# AZAAD Autonomous Repair Execution Host

**Date:** 20 December 2026  
**Status:** Implemented as a controlled first execution slice  
**Host:** GitHub Actions ephemeral Ubuntu runner

## Why GitHub Actions

The first autonomous repair executor uses a short-lived GitHub-hosted runner rather than a persistent server. This keeps the repair environment disposable, uses the repository's exact failed commit, and avoids giving the agent direct access to Neon, Appwrite, Vercel production credentials, or patient data.

## Trigger boundary

The workflow azaad-autonomous-repair.yml listens only for completion of Azaad AI Operating System Gate on main. It proceeds only when all conditions are true:

- The source workflow conclusion is failure.
- The source event is a push to main.
- The head repository is the canonical AZAAD repository.
- The workflow name is explicitly allowlisted by event_policy.py.
- The failed step maps to a known safe source file.

Pull-request builds, forks, other branches, successful runs, and unknown workflows are ignored.

## Evidence passed to the agent

The runner retrieves only GitHub Actions job and failed-step metadata. It does not download or send raw workflow logs to Gemini. The repair prompt receives:

- A privacy-minimized incident fingerprint.
- The failed workflow, job, and step names.
- The small allowlisted source files relevant to that step.
- A distinct retry strategy identifier.

No patient records, booking identifiers, invoices, payments, user prompts, raw logs, environment dumps, or production database contents are included.

## Repair boundaries

The initial patch allowlist is deliberately narrow:

- server/ai/provider-adapter.js
- server/ai/patient-assistant-public-answer.js
- ai-operating-center.js
- selected Markdown documentation
- no QA files; the agent cannot add or modify tests/gates

The agent cannot edit existing QA tests or gates, authentication, RBAC/capability policy, patient-assistant private-data policy/API, migrations, production data, secrets, or workflow permissions.

Patches are validated before application. The validator rejects path traversal, deletions, renames, binary changes, secret material, private-data markers, SQL data operations, more than five files, or patches larger than 64 KiB.

## Verification and release

- At most three materially different strategies are attempted.
- One incident cycle is limited to 30 minutes.
- Every patch is applied only in the disposable checkout at the exact failed main commit.
- Focused tests, privacy gates, safety gates, and syntax checks run before publication.
- A failed attempt is reset and cleaned before the next strategy.
- A verified patch is pushed to a deterministic ai-repair/<fingerprint> branch.
- The runner opens a PR and enables GitHub auto-merge; it does not request a reviewer or wait for desertkings or an administrator.
- GitHub branch protection and required automated checks are never bypassed. If repository policy blocks auto-merge, the runner reports the blocker without requesting human approval.

## Provider and cost controls

Gemini is called only when all four conditions are present:

- GEMINI_AI_ENABLED=true
- GEMINI_FREE_TIER_CONFIRMED=true
- GEMINI_BILLING_DISABLED=true
- a server-side GEMINI_API_KEY

Without these values, the runner exits safely without making a provider call. The model receives only the allowlisted code context and safe incident metadata. No database or Vercel secrets are passed to the job.

The free-tier flags are an explicit configuration attestation; the repository cannot independently prove the Google project's billing eligibility. A 403, quota response, timeout, or invalid model response results in local fallback/stop, never an automatic paid-tier switch.

## Current limitations

This is the first controlled vertical slice. It handles only the allowlisted AI operating-system workflow and the two failure-step mappings defined in event_policy.py. Unknown failures, security-sensitive files, private-data boundaries, and unrecognized test steps stop safely. Additional workflow owners and source paths may be added only after their privacy and repair boundaries have dedicated tests.

Production deployment remains separate from code merge. The executor does not call Vercel deploy APIs and cannot bypass platform deployment limits.
