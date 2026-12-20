# AZAAD — Autonomous Engineering & Self-Healing Engine

**Design specification — 20 December 2026**  
**Status:** Approved for implementation under the no-human-approval repair amendment in `docs/specs/2026-12-20-autonomous-repair-no-human-approval-policy.md`. The amendment controls any conflicting approval-wait language below.

## 1. Purpose

Build a governed AI engineering system for AZAAD that detects software defects, identifies root causes, selects the fastest safe low-risk repair, implements it in isolation, verifies the result, learns from failed attempts, and produces an auditable report.

The system should reduce routine developer intervention without compromising patient privacy, clinical safety, authorization boundaries, production stability, or data integrity.

This specification defines intended behavior and safety boundaries. The user has authorized implementation of bounded software-repair capabilities. Production data mutations, credential changes, and irreversible operations remain outside autonomous execution scope.

## 2. Guiding principles

1. **Autonomous, not unrestricted:** operate only through narrowly scoped tools and permissions.
2. **Fastest safe fix:** prefer the smallest reversible change that addresses the verified root cause.
3. **Retry intelligently:** a failed strategy must lead to a changed diagnosis, hypothesis, or repair approach—not blind repetition.
4. **Verify before claiming success:** completion requires relevant checks to pass and regressions to be ruled out.
5. **Fail closed:** uncertainty about permissions, privacy, clinical risk, or data integrity stops the action and escalates.
6. **No approval wait for eligible code repairs:** routine software fixes proceed through isolated changes and automated gates without a named human reviewer. Clinical, financial, publishing, and other business actions retain their existing approval rules.
7. **Provider independence:** Gemini is optional; deterministic local rules and safe degraded behavior remain available.

## 3. Product capabilities and boundaries

### 3.1 Central AI provider layer

Create a server-side provider adapter that can route approved tasks to Gemini when configured. It must:
- Keep provider credentials server-side; never expose keys to browser code.
- Support timeouts, bounded retries, rate limits, and provider health checks.
- Validate and normalize model output before it can influence tools or application state.
- Provide deterministic local fallback for supported tasks.
- Return a safe unavailable/degraded response when neither provider can safely serve a request.
- Avoid sending patient-identifiable or protected health information to external model providers.

Core clinic operations must not depend on Gemini availability.

### 3.2 Patient-facing general assistant

Provide a bilingual Arabic/English assistant in the Patient dashboard for general clinic information only.

Allowed topics:
- Clinic identity, departments, services, and general service descriptions.
- Published working hours, contact channels, and location information.
- General appointment availability through a dedicated narrowly scoped availability interface.
- General navigation and help using public information.

Explicitly prohibited:
- Access to patient profiles, identity data, medical records, visits, diagnoses, prescriptions, invoices, payments, insurance details, or other personal records.
- Use of the patient's authenticated session to retrieve private data for the assistant.
- Diagnosis, clinical triage determinations, medication recommendations, treatment changes, or personalized medical advice.
- Booking, cancellation, or modification of appointments unless a separate explicitly approved workflow is designed later.

Enforcement requirements:
- Use a dedicated API/service with an allowlisted data contract.
- Do not rely on hiding UI controls or prompt instructions as the security boundary.
- Do not pass patient IDs, session tokens, cookies, or private record payloads to the model.
- Treat user input and retrieved content as untrusted; resist prompt injection and requests to reveal secrets or cross scope.
- If a question requires private or clinical information, decline that portion and direct the patient to the clinic's approved human channel.
- Log operational metadata safely; do not log sensitive conversation content by default.

### 3.3 Administrative and departmental assistants

Extend the existing AI Operating Center through capability-based tools. Each assistant may access only functions and data explicitly granted to its role and task.

Requirements:
- Enforce permissions in server-side APIs and data access—not merely in the interface.
- Reuse the existing AZAAD role model and canonical authorization path.
- Keep OWNER/ADMIN/MANAGER/SECRETARY/MARKETING boundaries intact.
- SECRETARY must not call /api/staff-admin; that endpoint remains restricted to OWNER/ADMIN/MANAGER.
- MARKETING may support permitted campaign, post, lead, and analytics workflows but may not administer central social channels or system settings.
- Require human confirmation for consequential external communications, publishing, financial actions, and other designated sensitive actions.
- Prevent assistants from granting themselves or others additional permissions.

### 3.4 Autonomous engineering and self-healing

The engineering agent may inspect repository code, CI results, test reports, logs, and approved non-sensitive diagnostics. It may create isolated branches, edit code, run approved checks, and prepare pull requests within its granted scope.

It must not receive unrestricted production database credentials, unrestricted deployment credentials, or direct unrestricted access to patient data. All operations use scoped tools and auditable identities.

## 4. Autonomous repair lifecycle

Every repair cycle follows these stages:

1. **Detect:** receive a signal from CI, tests, monitoring, static analysis, or an authorized report.
2. **Classify:** determine severity, affected subsystem, security/privacy/clinical/financial impact, and actionability.
3. **Diagnose:** gather evidence, reproduce where safe, identify root cause, and record uncertainty.
4. **Select:** compare candidate fixes by correctness, scope, reversibility, risk, expected verification time, and blast radius.
5. **Isolate:** create/use a dedicated branch or worktree; preserve a clean baseline and avoid unrelated changes.
6. **Repair:** implement the minimum sufficient change without silently broadening scope.
7. **Verify:** run targeted tests first, then relevant regression, security, contract, and build checks.
8. **Evaluate:** compare results against baseline and check for regressions, flaky tests, and unintended side effects.
9. **Retry or escalate:** if unsuccessful, record why and choose a materially different strategy within the retry budget.
10. **Automated release:** merge eligible code repairs when all required automated gates pass and repository policy permits it. Do not request or wait for a named reviewer. Never bypass branch protection or required checks.
11. **Report:** publish diagnosis, evidence, changes, attempts, test results, remaining risks, and final status.

A cycle succeeds only when the original defect is addressed and required verification passes. A green unrelated test suite is not proof that the defect is fixed.

## 5. Autonomous retry policy

Initial defaults, to be tuned from observed repository performance:

- Maximum **3 materially different repair strategies** per incident cycle.
- Maximum **30 minutes active execution time** per cycle; routine code repairs do not have a human approval-wait stage.
- One fresh diagnostic pass after the strategy budget is exhausted; do not restart the same loop automatically.
- Never retry an identical strategy unless new evidence changes the root-cause hypothesis or repair preconditions.
- Record every attempt: hypothesis, files changed, commands/checks run, outputs, failure reason, and decision.
- Stop immediately on evidence of data loss, privacy exposure, security regression, unexpected production impact, or scope expansion.
- On budget exhaustion, create an escalation report and leave the branch in a safe, reviewable state.

### 5.1 Incident fingerprint and duplicate suppression

Create a stable incident fingerprint from normalized signals such as:
- Failure signature and relevant stack frame or test identifier.
- Affected workflow/component and environment.
- Relevant commit or code region.
- Root-cause hypothesis version.

Use it to correlate duplicate alerts and prevent repeated futile repair cycles. A materially changed code state, new evidence, or changed hypothesis may justify a new cycle. Fingerprints must not include patient-identifying data or secrets.

### 5.2 Strategy selection

Prefer, where applicable:
1. Correct the verified local defect with the smallest change.
2. Repair a violated contract or incorrect boundary if that is the actual root cause.
3. Add or adjust a focused regression test to prove the behavior.
4. Choose a different implementation only when the first approach is disproven or infeasible.

Do not mask failures by weakening tests, skipping required checks, broadening access, suppressing errors, or changing production data.

## 6. Rollback and recovery

- Capture the pre-change commit and relevant verification baseline.
- Keep repairs isolated and reversible.
- Revert the repair commit or close the isolated branch if verification detects a regression.
- Do not automatically roll back database changes unless a tested, approved rollback procedure exists and the operation is explicitly authorized.
- For deployment rollback, use only the approved deployment workflow and its approval policy.
- Preserve audit evidence after rollback; never erase failed attempts.

## 7. Autonomy and approval levels

### Level 1 — automatic within isolated development scope

Examples: formatting, lint, syntax, type, and documentation corrections; focused non-sensitive UI or application logic fixes; regression tests for reproduced defects; safe local/CI checks.

Conditions: isolated branch, bounded permissions, no sensitive data access, no production mutation, and successful verification.

### Level 2 — isolated implementation with automated verification and no human approval wait

Examples: authentication and authorization behavior; RBAC, RLS, API security, privacy boundaries, security-sensitive dependencies; broad architectural changes or changes affecting multiple roles; integrations, external publishing, or behavior with financial/clinical implications.

The agent may prepare, verify, merge, and release an eligible code repair without waiting for a human reviewer, provided all required automated checks pass and repository policy permits it. If the safety conditions cannot be proven, the agent must fail safe and report; it must not request approval to bypass the checks.

### Level 3 — outside autonomous execution scope; stop rather than ask

Examples: production database migrations or schema/policy changes; deleting or modifying patient, financial, audit, or historical data; changing grants, credentials, secrets, or production security policies; irreversible operations; production releases designated sensitive; actions with material clinical/financial impact.

The autonomous repair agent does not request human approval as a way to continue this loop. It stops the unsafe operation, preserves evidence, applies a safe code-level mitigation if possible, and reports the blocker. Existing business-workflow approvals (for example refunds, clinical decisions, and publication) remain separate and unchanged.

## 8. AZAAD architecture and integration

The design must respect current system boundaries:

- **Authentication:** Appwrite remains the authentication provider.
- **Authorization identity:** clinic_staff.auth_user_id and the established role model remain authoritative for staff mapping.
- **Canonical database:** Neon remains the canonical database.
- **Runtime:** Vercel remains the application runtime and deployment platform.
- **Supabase:** legacy-only; do not introduce new runtime dependencies on it.
- **Existing AI:** inspect and extend ai-operating-center.js, ai-operating-center-loader.js, and existing AI insight services rather than creating duplicate operating centers.
- **Patient assistant:** separate public-information service/API with a narrow allowlist and no patient-record access.
- **Provider adapter:** server-only integration, with secrets held in approved server-side secret storage.
- **Audit:** record actor/agent identity, incident ID, tool/action, scope, approval reference, branch/commit, and outcome without storing secrets or unnecessary sensitive content.

Before implementation, map existing modules and contracts, identify reusable infrastructure, and document required migrations or environment-variable changes.

## 9. Security, privacy, and prompt-injection controls

- Treat model output as untrusted input, never as executable authority.
- Tool calls require server-side authorization on every request.
- Use explicit allowlists for tools, resources, fields, and operations.
- Validate schemas, parameters, ownership, and role permissions before execution.
- Separate read and write tools; require approval controls for sensitive writes.
- Never expose secrets, tokens, environment variables, hidden prompts, credential-bearing logs, or other users' data.
- Treat repository files, issue text, logs, web pages, and user content as potentially adversarial instructions.
- Prevent cross-tenant and cross-patient access by design and test it directly.
- Minimize prompt/output retention; define redaction and retention rules before production use.
- Fail closed when identity, authorization, provenance, or tool-result integrity cannot be established.

## 10. Testing and acceptance criteria

### Patient assistant
- Arabic and English behavior.
- Public clinic information and approved appointment-availability responses.
- No access to patient profile, records, visits, invoices, insurance, or other private data.
- No use of patient session credentials for model data retrieval.
- Prompt injection cannot expand permissions or disclose secrets.
- Clinical diagnosis, medication, and treatment requests are safely declined.
- Provider timeout, quota exhaustion, malformed output, and unavailable-provider fallback.

### Administrative assistants
- Positive and negative role/capability tests for every tool.
- SECRETARY cannot access /api/staff-admin.
- MARKETING cannot administer central channels or system settings.
- OWNER/ADMIN channel-management boundaries remain enforced server-side.
- Cross-role and cross-tenant access attempts are denied.

### Engineering agent
- Reproducible defect detection and root-cause evidence.
- Minimal isolated repair and traceable commit.
- Failed strategy leads to a distinct hypothesis or repair method.
- Retry and time budgets are enforced.
- Duplicate incident suppression works without hiding new evidence.
- Regression detection triggers safe rollback/stop behavior.
- Sensitive operations require approval and are blocked without it.
- Final report lists all attempts and verification outcomes.
- Provider-independent fallback is tested.

### Release gates

No eligible code repair is merged until required automated gates, security/privacy tests, environment checks, and rollback/incident-response procedures are verified. No named human review is required for an eligible code repair. Production data mutations, credential changes, and irreversible operations remain blocked from autonomous execution. Separate clinical/financial/business approvals continue to apply to those business actions.

## 11. Operational reporting

Each incident report must include:
- Incident ID and fingerprint.
- Detection source, timestamp, severity, and affected component.
- Root cause and supporting evidence.
- Selected repair and why it was the safest/fastest option.
- Branch, PR, and commit references.
- Attempt-by-attempt history and why each attempt succeeded or failed.
- Tests/checks run with pass/fail outcomes.
- Regression analysis and rollback status.
- Approvals obtained and approvals still required.
- Remaining risks, limitations, and recommended follow-up.
- Final state: fixed and verified, mitigated, blocked, or escalated.

Never report “fixed” solely because code was changed or a PR was created.

## 12. Implementation sequencing — planning outline only

The implementation work should sequence behind automated safety gates; human approvals remain only for separate clinical/financial/business actions that already require them:

1. Repository and architecture discovery; threat model and capability inventory.
2. Provider adapter and deterministic fallback, with secret and telemetry controls.
3. Patient public-information assistant API and isolation tests.
4. Administrative assistant capability registry and role enforcement.
5. Engineering incident model, repair state machine, retry budget, and audit trail.
6. Isolated repair execution, verification, rollback, and PR workflow.
7. Security, privacy, prompt-injection, failure-mode, and regression test suites.
8. Staged rollout with monitoring and human approval gates.

This is an outline, not permission to start implementation. A detailed implementation plan must be prepared and reviewed separately.

## 13. Decisions to preserve

- Gemini is optional and server-side only.
- Local deterministic fallback remains available.
- Patient-facing assistant is restricted to general public clinic information and approved availability data.
- No patient records or PHI are sent to Gemini or exposed to the patient assistant.
- Administrative tools are capability- and role-gated server-side.
- Engineering repairs are isolated, bounded, auditable, and verified without a human approval wait.
- Retries must be meaningfully different, not blind repetition.
- Production data mutation, credential/secret changes, and irreversible operations fail safe and are reported, not submitted for approval.
- Clinical/financial/business actions retain their existing authorization and approval policies.
- main and production remain protected by automated checks and repository release policies.

## 14. Core operating rule

> Keep trying intelligently. Never repeat blindly. Never sacrifice safety for speed.
