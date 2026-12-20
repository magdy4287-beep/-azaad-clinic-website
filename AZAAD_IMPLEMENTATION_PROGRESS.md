# AZAAD — Implementation Progress

## Current verified mainline checkpoint

- Canonical branch: `main`
- Current main SHA: `6117c80157419b60b593cadada3690376cba6efd`
- PR #149 — `test(auth): enforce active account status at admin boundary` — merged by Squash.
- The merged Admin authentication boundary now requires both `active = true` and `account_status = 'active'` during login and session restoration.
- Vercel production deployment: `dpl_BY4gZrzqkttDGpgkmsSNx5uoLp21`, state **READY**, exact SHA match.
- Public production root returned HTTP 200. Vercel reported no runtime error clusters in the checked 24-hour window.

## Fresh exact-SHA verification

All evidence below is for `6117c80157419b60b593cadada3690376cba6efd`, not a historical predecessor.

- Production Browser E2E run #2632: **20 passed, 1 skipped**. The exact-SHA check and production artifact match passed.
- Clinical Authorization E2E run #2245: **PASS**.
- Security & Regression run #2590: **PASS**.
- Cross-Module Integration run #2290: **PASS**.
- Admin Acceptance, Patient 360 Contract, Patient 360 Financial Integration, Appointment Contract, RCM Contract, Payments & Reporting, I18N Stability, Locale Stability, AI Operating System, Feature Evolution, Phase 12 Security Audit, Production Smoke, Release Governance, Comprehensive System Contract, Doctor Isolation, and Operations Health: **PASS**.
- The clinical-AI workflow run #357 is reported by GitHub as failed but contains **zero jobs**. It produced no job-level test evidence and is not treated as a clinical-AI code-test failure or a pass. Its path-filter/dispatch behavior needs separate investigation if that workflow is expected to run for this change.

## Current certification state

**Production deployment: READY. Full-domain interactive Production CRUD certification: NOT PROVEN. Go-live certification: NOT PROVEN.**

The successful Browser E2E run is meaningful exact-SHA evidence, but it does not prove every Admin domain's authenticated data access or permitted mutations.

### Active next workstream — issue #89

The existing `qa/admin-domain-certification-matrix.spec.mjs` lists 11 enterprise domains. It requires an OWNER/ADMIN/MANAGER identity, while the production Browser E2E workflow currently configures the Frontdesk identity `frontdesk_azaad`. The latest run therefore reports one skipped test; the enterprise-domain matrix did not provide full privileged-domain evidence.

The current `admin.html` navigation contains 19 unique `data-panel` identifiers:

`bookings`, `calendar`, `doctors`, `services`, `schedules`, `holidays`, `hours`, `patient360EnterprisePanel`, `staff`, `settings`, `account`, `rcmEnterprisePanel`, `financeEnterprisePanel`, `purchasingEnterprisePanel`, `posts`, `marketingEnterprisePanel`, `analyticsEnterprisePanel`, `insightsEnterprisePanel`, `securityEnterprisePanel`.

Issue #89 refers to 20 domains. Reconcile that expected count against the 19 current Admin navigation panels and any separately authenticated surfaces before claiming complete coverage.

The current matrix verifies navigation and substantive panel rendering for its listed domains; it does not independently prove per-domain authenticated data retrieval and CRUD. The ownership matrix also intentionally avoids inventing backend mappings for Finance, Marketing, and Security. Those boundaries must be identified before adding mutation tests.

### Required next steps

1. Reconcile the canonical domain inventory and the 20-domain target in issue #89.
2. Map each domain to its unique runtime owner, Neon data boundary, Vercel API, server-side permission rule, audit behavior, and existing E2E contract.
3. Provision a dedicated least-privilege OWNER/ADMIN/MANAGER CI test identity. Keep credentials in GitHub Actions secrets; never place passwords or tokens in source or chat.
4. Separate read-only production checks from mutations. Run mutations only against isolated, explicitly controlled E2E fixtures; never alter real patient, clinical, or financial records for certification.
5. Expand the existing canonical Browser E2E matrix rather than creating a duplicate workflow or controller.
6. Record exact-SHA evidence for activation, authenticated data access, rendering, authorization-denial paths, and permitted mutations. Missing evidence remains NOT PROVEN.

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
