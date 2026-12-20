# AZAAD Production Domain E2E Status

## Current exact-SHA checkpoint

- Canonical branch: `main`
- Canonical SHA: `6117c80157419b60b593cadada3690376cba6efd`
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

Issue #89 refers to 20 domains. The extra expected domain, if any, must be identified from the canonical domain map and authenticated surfaces before the inventory is called complete.

### Existing certification test limitation

`qa/admin-domain-certification-matrix.spec.mjs` currently lists 11 enterprise domains:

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

The test requires an OWNER, ADMIN, or MANAGER role. The production Browser E2E workflow currently uses `frontdesk_azaad`, so the enterprise matrix is skipped for that Frontdesk identity. The latest run's summary confirms one skipped test. Do not count the matrix as passing privileged-domain certification.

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

1. Reconcile the 20-domain target with the 19 current Admin navigation panels and any separate patient-facing surface.
2. Provision a dedicated least-privilege OWNER/ADMIN/MANAGER CI identity through GitHub Actions secrets.
3. Extend the existing canonical matrix to cover every verified domain and its real API/data boundary.
4. Keep production read checks separate from fixture-backed mutations.
5. Run the expanded suite against the exact production artifact and record evidence per domain.

A green navigation test, registry entry, skipped test, or successful deployment is not proof of full-domain CRUD. Missing evidence remains **NOT PROVEN**.
