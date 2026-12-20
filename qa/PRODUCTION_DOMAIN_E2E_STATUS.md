# AZAAD Production Domain E2E Status

## Current exact-SHA checkpoint

- Canonical branch: `main`
- Latest merged main SHA: `e7363764d40bf44d3b8a2731b3752da38065721d` (PR #155).
- Vercel production deployment: `dpl_7djGzxEej6mxagLf45KXjfFnH9kq`, **READY**, exact SHA match.
- Production Browser E2E run #2649 (`50582322946`): **20 passed, 0 failed**.
- Privileged Admin matrix: **1 passed, 0 failed**. Dedicated privileged CI credentials were present and the test validated an OWNER/ADMIN/MANAGER role while activating/rendering all 19 current Admin navigation panels.
- Full-domain authenticated data/CRUD certification remains **NOT PROVEN**. The matrix is read-only navigation/rendering evidence.

- Cross-cutting security audit found seven Appwrite → Neon staff lookups that lacked the canonical `account_status='active'` requirement. PR #157 adds a fail-closed predicate to each path; its test-only red phase showed exactly 7 failures, and the updated Vercel build verifier reports 28/28 passed. The PR is still unmerged because the GitHub Vercel status context remains pending. This is a release blocker until the exact candidate is accepted and main is reverified.
- Clinical-AI push workflow run #395 is reported failed with **zero jobs**. It supplies no job-level test evidence and is tracked separately from product-code test failures.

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

1. Build the source-backed 19-panel ownership map: runtime owner, API/resource, Neon data owner, server-side role policy, audit contract, and current evidence.
2. Add authenticated read assertions and unauthenticated/wrong-role denial checks for each panel with a real API boundary.
3. Resolve Finance, Marketing and Security panel ownership before wiring their placeholders; reuse existing canonical owners and avoid duplicate runtimes.
4. Add CRUD only where isolated E2E fixtures exist and the audit trail can be verified. Do not mutate real production records.
5. Run the expanded matrix against the exact candidate SHA and record the workflow/job evidence per panel.

A green navigation test, registry entry, skipped test, or successful deployment is not proof of full-domain CRUD. Missing evidence remains **NOT PROVEN**.
