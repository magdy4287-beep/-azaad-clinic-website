# AZAAD Production Domain E2E Status

## Current exact-SHA checkpoint

- Canonical branch: `main`
- Latest merged main SHA: `7596150e6e4f292701fd3d03ac8284b42fea3c01` (PR #153).
- Production Browser E2E run #2634: **20 passed, 0 failed** against the exact production artifact for that SHA.
- The privileged Admin matrix step was reached but emitted **NOT PROVEN** because `AZAAD_E2E_ADMIN_USERNAME` and `AZAAD_E2E_ADMIN_PASSWORD` resolved to empty values; the 19-panel privileged matrix did not run.
- The Production Certification Gate run for this push failed because its push-event branch treated QA/workflow-only changes as runtime-affecting despite successful exact-SHA Browser E2E evidence. A follow-up gate correction is being reviewed separately.
- Production artifact SHA verification: **PASS** for `7596150e6e4f292701fd3d03ac8284b42fea3c01`.


- Canonical branch: `main`
- Latest mainline documentation SHA: `b901154544b054c3b88bf21424fc991555b960af` (PR #152).
- Last verified production application artifact before this test PR: `6117c80157419b60b593cadada3690376cba6efd`.
- PR #149: merged.
- Vercel production deployment: `dpl_BY4gZrzqkttDGpgkmsSNx5uoLp21` — **READY**, built from the canonical SHA.
- Production Browser E2E run #2632: **20 passed, 1 skipped**.
- Clinical Authorization E2E #2245 and Security & Regression #2590: **PASS**.
- Production Smoke and Operations Health: **PASS**.
- Public production root: HTTP 200.
- Vercel runtime error query (24 hours): no runtime errors found.

## Full-domain certification boundary

**Full-domain interactive Production CRUD certification remains NOT PROVEN.**

The current Browser E2E run is exact-SHA production evidence, but it is not equivalent to 20-domain interactive CRUD certification.

### Verified inventory

The current `admin.html` has 19 unique Admin navigation `data-panel` identifiers:

1. Bookings
2. Calendar
3. Doctors
4. Services
5. Schedules
6. Holidays
7. Working Hours
8. Patient 360
9. Staff
10. Settings
11. Admin Account
12. RCM / Invoice Center
13. Finance
14. Purchasing
15. Posts
16. Marketing
17. Analytics
18. Smart Insights
19. Security

The canonical hospital master domain map separately defines 28 hospital-level business domains. Those are not the same thing as Admin navigation panels. Issue #89's historical 20-domain target does not currently map one-to-one to either inventory; no 20th Admin panel will be invented to satisfy the count. The owner must reconcile the acceptance target with the product scope before claiming full-domain coverage.

### Existing certification test limitation

`qa/admin-domain-certification-matrix.spec.mjs` now enumerates all 19 current Admin navigation panels. It requires a dedicated OWNER/ADMIN/MANAGER CI identity and tests panel visibility, activation, substantive rendering, and critical API response failures. It is a read-only navigation/rendering gate, not CRUD certification.

- Doctors
- Services
- Calendar
- Patient 360
- RCM / Invoice Center
- Finance
- Purchasing
- Marketing
- Analytics
- Smart Insights
- Security

The canonical Browser E2E workflow now runs the general suite using the Frontdesk identity and runs the privileged panel matrix separately using `AZAAD_E2E_ADMIN_USERNAME` and `AZAAD_E2E_ADMIN_PASSWORD` repository Actions secrets. If either secret is absent, the workflow emits an explicit `NOT PROVEN` warning and does not misrepresent the Frontdesk suite as privileged coverage. If configured with a non-privileged identity, the matrix fails rather than silently skipping.

The existing matrix primarily checks navigation and substantive panel rendering. It does not yet prove every domain's authenticated data retrieval and permitted CRUD mutations. The ownership matrix deliberately does not claim dedicated backend mappings for Finance, Marketing, and Security; those boundaries require evidence, not assumptions.

## Required evidence per domain

Each domain must prove, where applicable:

1. Panel activation through the canonical navigation.
2. One unique runtime owner and no duplicate controller.
3. Canonical Vercel API/backend boundary and Neon data owner.
4. Authenticated read with the intended role and scope.
5. Substantive rendering of returned data (not only static placeholder content).
6. Server-side authorization denial for unauthenticated, wrong-role, and out-of-scope access.
7. Permitted mutation and audit evidence using isolated E2E fixtures only.
8. No destructive operation against real patient, clinical, or financial records.
9. Exact SHA, workflow run, job, and artifact reference.

## Next gate

1. Reconcile issue #89's 20-domain acceptance target with the 19 Admin panels and 28 hospital-level domains in the master map.
2. Configure repository Actions secrets `AZAAD_E2E_ADMIN_USERNAME` and `AZAAD_E2E_ADMIN_PASSWORD` for a dedicated least-privilege OWNER/ADMIN/MANAGER test identity; never commit credentials.
3. Run the 19-panel privileged read-only matrix against the exact production artifact.
4. Map each panel to its real API/data boundary and add fixture-backed permitted CRUD tests only where isolated test fixtures and audit evidence exist.
5. Keep production read checks separate from fixture-backed mutations and record exact-SHA evidence per domain.

A green navigation test, registry entry, skipped test, or successful deployment is not proof of full-domain CRUD. Missing evidence remains **NOT PROVEN**.
