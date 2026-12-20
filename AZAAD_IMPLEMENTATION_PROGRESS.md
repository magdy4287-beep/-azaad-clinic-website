# AZAAD — Implementation Progress

## Latest mainline verification — PR #157

- Latest mainline merge commit: `4a9670144f64e9978f12455ab8e5316dac0906e8` (PR #157, active-staff authorization enforcement across seven protected API identity lookups).
- GitHub commit Check Runs: **25/25 completed successfully**.
- Push-triggered workflow runs: **20 successful; 1 Clinical AI workflow run reported failure with zero jobs**, so that run provides no job-level test evidence and remains a separate CI investigation item.
- GitHub Vercel commit status: **success** — “Deployment has completed” for this exact merge commit. The Vercel API detail endpoint was not accessible to the connected integration during this verification, so this records GitHub's deployment status rather than an independently inspected Vercel deployment record.
- The seven-path `account_status='active'` correction is now merged; the previous PR #157 “unmerged/release blocker” wording below is superseded by this checkpoint.
- Full-domain authenticated CRUD certification remains **NOT PROVEN**; the 19-panel navigation inventory and 28 hospital-level business domains remain distinct.



## Current verified mainline checkpoint

- Canonical branch: `main`
- Current main SHA: `e7363764d40bf44d3b8a2731b3752da38065721d` (PR #155 merge commit).
- PR #155 — Admin API / Neon schema alignment and regression gate — merged on 2026-12-20.
- Vercel production deployment: `dpl_7djGzxEej6mxagLf45KXjfFnH9kq`, state **READY**, exact SHA match.
- Production Browser E2E run #2649: **20 passed, 0 failed** against the exact production artifact.
- Privileged Admin domain matrix: **1 passed, 0 failed**. The dedicated CI identity resolved to an allowed privileged role and exercised all 19 current Admin navigation panels.
- Full-domain authenticated CRUD certification remains **NOT PROVEN**. The privileged matrix proves activation/rendering and critical response health; it is not a per-domain data/CRUD test.

## Fresh exact-SHA verification

All evidence in this checkpoint is bound to `e7363764d40bf44d3b8a2731b3752da38065721d`.

- Vercel Production deployment is READY for the exact merge SHA.
- Production Browser E2E run #2649 (`50582322946`): **20/20 passed**.
- Privileged Admin domain certification: **1/1 passed**. The workflow executed the dedicated privileged matrix rather than taking the missing-secret NOT PROVEN branch.
- The 19-panel inventory is the current Admin navigation inventory. The hospital master domain map separately defines 28 hospital-level business domains. Issue #89's historical 20-domain target does not map one-to-one to either inventory; no artificial 20th panel is added.
- Push workflow run #395 for `azaad-clinical-ai-gate.yml` is reported failed but returned **zero jobs**. It produced no job-level test evidence and is not classified as a clinical-AI code-test failure or a pass. The trigger/path-filter behavior remains an independent CI investigation item.
- Other 20 workflows in the same push run completed successfully.

## Current certification state

**Production deployment: READY. Exact-SHA Browser E2E: PASS. Privileged 19-panel activation/rendering: PASS. Full-domain interactive CRUD certification: NOT PROVEN.**

**Cross-cutting authorization blocker discovered after this checkpoint:** seven Appwrite → Neon API identity lookups were missing the explicit `account_status='active'` predicate. The regression test observed 7/7 expected failures before the fix; the current candidate PR #157 reports 28/28 auth-boundary checks passed. PR #157 has since merged as `4a9670144f64e9978f12455ab8e5316dac0906e8`. The exact merge commit has 25/25 successful GitHub Check Runs and a successful Vercel commit status (“Deployment has completed”).


### Active next workstream — issue #89

The remaining work is to prove real authenticated data access and permitted operations for each domain, without mistaking panel visibility or generic API availability for domain ownership.

Current source inspection found these boundaries:

- **Purchasing:** dedicated `/api/purchases` → Neon `clinic_purchases`; read roles are broader, writes are OWNER/ADMIN/MANAGER-only, and mutations write `clinic_audit_log`. The panel implements GET/POST/PATCH/DELETE. CRUD E2E still needs isolated fixture proof.
- **RCM:** enterprise panel reads `/api/invoices`; the server boundary reads canonical invoice/payment tables and has a separate refund approval/process workflow. This is not yet full CRUD evidence.
- **Patient 360:** enterprise summary uses `/api/patient-financial-summary`; the Admin appointments boundary also owns patient search/profile operations. Read and permitted-update tests must preserve the existing medical-profile and audit behavior.
- **Analytics / Smart Insights:** read paths use `/api/admin-appointments` and `/api/ai-insights` respectively; prove returned data is rendered, not just that the panel has content.
- **Finance:** the visible enterprise panel currently renders a placeholder. An operations API resource exists, but it is not proof that this panel is wired to a finance owner or that expense/reconciliation mutations have the required audit contract.
- **Marketing:** the visible enterprise panel currently renders a placeholder. Marketing Studio V4 is mounted under the Posts panel and uses `/api/marketing`; do not create a second marketing runtime or claim the separate Marketing panel is wired.
- **Security:** the visible enterprise panel currently renders a placeholder. The platform API supports feature-flag reads and audit-event writes, but that is not a complete Security panel data boundary.
- **Core scheduling/admin panels:** `/api/admin-appointments` owns appointment, service, doctor-service and related administrative resources; each panel still needs a resource-specific authenticated data assertion and role-denial assertion.

### Required next steps

1. Produce a source-backed panel → runtime owner → API/resource → Neon data owner → role policy → audit contract map for all 19 panels.
2. Add read-only authenticated data assertions and unauthenticated/wrong-role denial tests first.
3. Resolve Finance, Marketing and Security panel ownership using existing canonical owners; do not invent duplicate endpoints or runtime controllers.
4. Add mutations only when a dedicated isolated E2E fixture is available and audit evidence can be asserted. Never mutate real patient, clinical, invoice, payment or expense records for certification.
5. Record exact-SHA workflow/job evidence per panel. Missing evidence remains NOT PROVEN.

## Active product requirements carried forward

- Central Patient / Appointment / Event Timeline.
- Invoice → Payment → Check-in → Doctor workflow gates.
- 12-hour patient/admin time presentation.
- Server-authoritative timestamps for KPI evidence.
- Role + Department + Permission + Scope authorization.
- Owner/Management staff lifecycle and password reset controls.
- Salary / percentage / hybrid compensation policies.
- Procurement + Inventory hybrid operations with governed pricing.
- Marketing Studio + channel-provider architecture + approval workflow.
- Department AI with human approval gates and free fallback.
- Clinical AI assessment provenance, adaptive questions, trends and alerts.
- Central Calendar and global authorized search.
- Patient ↔ Administration synchronization.
- Responsive mobile/tablet/laptop/desktop experience.
- Executive Intelligence / Reports and KPI evidence.

## Verification rule

No feature or domain is production-complete from static code or navigation presence alone. Each affected workflow must pass its contract, server authorization, data-boundary, browser E2E, and production-gate evidence on the exact candidate SHA.
