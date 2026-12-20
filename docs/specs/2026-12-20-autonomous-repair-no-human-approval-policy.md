# AZAAD Autonomous Repair — No Human Approval Wait Policy

**Date:** 20 December 2026  
**Status:** User-authorized operating policy amendment  
**Applies to:** AI engineering incident detection, diagnosis, code repair, verification, rollback, and release orchestration.

## 1. Operating decision

For software defects handled by the AZAAD autonomous engineering agent, routine human approval is not a prerequisite. The agent must not pause a repair cycle to request approval, review, or sign-off from `desertkings`, an administrator, or another staff member.

The agent is expected to act independently within its delegated engineering scope:

1. Detect and fingerprint the incident.
2. Diagnose the root cause from evidence.
3. Select the fastest safe, smallest reversible fix.
4. Create an isolated branch or worktree.
5. Implement the fix.
6. Run focused tests, regression checks, security/privacy gates, and build verification.
7. Retry with a materially different strategy when a prior strategy fails.
8. Roll back the isolated change automatically if verification detects a regression.
9. Merge and release automatically when the applicable automated gates and repository release rules permit it.
10. Record a complete audit report without waiting for a person to approve the report.

No individual reviewer is a mandatory participant in this repair lifecycle.

## 2. Automated release instead of human approval

For eligible code repairs, successful automated verification replaces the human review wait:

- Do not request a reviewer solely to authorize an AI-generated repair.
- Do not wait for a named reviewer or administrator to approve a routine repair.
- Use the repository's supported merge mechanism only after required automated checks pass.
- Never bypass branch protection, required checks, signed-commit rules, or platform security controls.
- If a repository rule requires a human approval that the agent cannot satisfy, do not attempt to circumvent it. Apply a safe mitigation if possible and report the exact policy blocker; do not repeatedly request the same approval.

The agent may autonomously merge only when the repository's configured policy allows the merge and the required automated evidence is green.

## 3. Safety boundary — stop rather than ask

The no-approval-wait policy does not grant unrestricted authority over production data or credentials.

The autonomous engineering agent must not perform the following operations as part of a self-directed repair:

- Delete, rewrite, or alter patient medical records, invoices, payments, or historical/audit data.
- Run an unreviewed production database migration or destructive data repair.
- Change production grants, credentials, secrets, or identity-provider security configuration.
- Perform an irreversible operation or an action with an unbounded production blast radius.
- Send patient-identifiable or protected health information to an external model provider.

For these operations, the agent must **not request a human approval as a way to continue the autonomous loop**. It must instead stop that operation, preserve evidence, choose a safe code-level mitigation where possible (for example, disable the defective path, fail closed, or roll back the isolated code change), and report the blocker. Production data remains unchanged.

This keeps the repair loop independent while preventing the agent from turning a software incident into a patient-data or production-integrity incident.

## 4. Risk-based autonomy

The agent may autonomously repair code in authentication, authorization, RBAC/RLS, privacy, clinical workflow, and financial workflow areas when all of the following are true:

- The repair is isolated and reversible.
- No production data mutation is needed.
- The repair does not broaden permissions or weaken a security boundary.
- Relevant positive and negative tests exist and pass.
- The applicable security, privacy, role-boundary, and regression gates pass.
- Automated release policy permits the change.

If these conditions cannot be proven, the agent applies a safe mitigation and reports the limitation. It does not ask a reviewer to make the automated safety checks optional.

## 5. Retry and time budgets

Preserve the approved bounded retry policy:

- At most three materially different repair strategies per incident cycle.
- At most 30 minutes of active execution per cycle.
- Never repeat the same failed strategy without new evidence or a changed hypothesis.
- Perform one fresh diagnostic pass after the retry budget is exhausted.
- Record every hypothesis, code change, command, test result, failure reason, and rollback.
- Stop on suspected data loss, privacy exposure, security regression, or unexpected production impact.

## 6. Required incident report

Each completed or blocked incident report must state:

- Incident ID and fingerprint.
- Detection source, affected component, and severity.
- Root cause and supporting evidence.
- Selected fix and why it was the fastest safe option.
- Branch, commit, and merge/release references.
- Every repair attempt and its outcome.
- Tests and automated gates with exact results.
- Rollback or mitigation performed.
- Any repository/platform policy blocker.
- Whether production deployment completed or is pending.
- Final status: fixed and verified, mitigated, blocked, or escalated.

The report is informational and auditable; it is not an approval request.

## 7. Relationship to the original design specification

This amendment supersedes approval-wait language in the original design specification for **autonomous software repair**. In particular:

- A mandatory human reviewer is no longer a prerequisite for a bounded code repair.
- Review requests to `desertkings` or clinic administrators are not part of the autonomous repair loop.
- Production data mutation, credential changes, and irreversible operations remain outside the agent's autonomous execution scope.
- Existing repository protections and automated checks remain authoritative.

## 8. Core rule

> Repair software independently. Verify mechanically. Do not wait for a person. Do not bypass safety controls. Never mutate patient data to hide a software defect.
