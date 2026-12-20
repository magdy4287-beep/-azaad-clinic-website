# AZAAD Admin Panel Runtime Ownership Matrix

## Scope and evidence boundary

This inventory maps the 19 current Admin navigation panels to the browser runtime and server boundary visible in the current `main` source. It is an architecture/source inspection, not proof that authenticated production data or CRUD works. The existing privileged certification test verifies panel activation/rendering and critical HTTP response health; it does not prove domain data ownership or CRUD.

Canonical platform flow remains:

`Browser/UI → Appwrite HttpOnly identity → Vercel API → Neon PostgreSQL → server-side role/scope authorization → audit ledger → domain E2E → exact-SHA production verification`.

Supabase remains legacy-only and is not a runtime owner.

## Panel inventory

| Admin panel | Browser runtime / entry | Current server boundary found in source | Current evidence / gap |
|---|---|---|---|
| Bookings | `admin.js`; post-auth `patient-financial-summary.js` | `/api/admin-appointments`; patient finance lookup also uses `/api/patient-financial-summary` | Booking workflows have a shared appointments boundary. Require role/scope denial and isolated booking lifecycle assertions. Do not count Patient Financial Summary as a separate booking owner. |
| Calendar | On-demand `admin-calendar-center.js` | No dedicated endpoint was confirmed in this source pass | Runtime is registered in the panel loader; inspect its data adapter and prove it uses the canonical scheduling owner before changing it. |
| Doctors | On-demand `doctors-center-v2.js`, `doctor-staff-binding.js`, `doctor-staff-convert.js` | `/api/doctors` owns `clinic_doctors` CRUD; `/api/staff-admin` supplies existing doctor choices and owns staff-account binding | CRUD is limited to OWNER/ADMIN/MANAGER, audited in `clinic_audit_events`, and deactivation is blocked while active staff bindings or future non-cancelled bookings exist. No hard delete. |
| Services | On-demand `services-center-v2.js` | `/api/admin-appointments?resource=services` | Source identifies this as the canonical read/create/update/archive boundary. Service writes are restricted to OWNER/ADMIN/MANAGER and audited. Add isolated CRUD and wrong-role tests. |
| Schedules | On-demand `scheduling-v2.js` and `admin-scheduling-management.js` | `/api/admin-appointments?resource=scheduling` | Weekly schedules and dated overrides use one Appwrite→Neon boundary; existing dated overrides can be edited in place without changing their date key. OWNER/ADMIN have clinic-wide scope; MANAGER reads and writes only doctors whose active staff binding matches both the manager's department and branch, and unassigned managers fail closed. DOCTOR reads are restricted to the bound doctor. Public availability intersects doctor hours with clinic hours and both break windows. Domain E2E remains required. |
| Holidays | On-demand `admin-scheduling-management.js` | `/api/admin-appointments?resource=scheduling&table=holidays` | Clinic-wide and doctor-specific holiday reads; OWNER/ADMIN manage clinic-wide holidays, while MANAGER can manage only doctor holidays inside their department/branch scope; cancellation sets `closed=false` to retain history. Writes are audited in `clinic_audit_events`. |
| Working Hours | On-demand `admin-scheduling-management.js` | `/api/admin-appointments?resource=scheduling&table=hours` | Seven weekday records are managed through OWNER/ADMIN-only audited upserts. Public availability enforces clinic opening hours and clinic breaks in addition to doctor schedules. |
| Patient 360 | On-demand `admin-enterprise-centers.js` | `/api/patient-financial-summary`; `/api/admin-appointments?api=patients` is a separate patient search boundary | Current enterprise panel displays patient/financial summary. Prove patient identity matching, branch/doctor scope, and protected clinical fields before adding mutations. |
| Staff | On-demand `staff-management.js` | `/api/admin-auth`, `/api/staff-admin` | Dedicated staff API uses OWNER/ADMIN/MANAGER boundary and audit events. SECRETARY must never call `/api/staff-admin`. Validate department/branch scoping and lifecycle operations with non-production identities. |
| Settings | On-demand `admin-scheduling-management.js` | `/api/admin-appointments?resource=scheduling&table=settings` | OWNER/ADMIN/MANAGER-only safe settings read/update against the existing `clinic_settings` row. Bank account credentials are deliberately excluded from browser payloads and audit details. |
| Admin Account | Main Admin shell / `admin.js`; no separate module registered | Authentication/account boundary exists; account-panel data/actions not fully mapped | NOT PROVEN. Distinguish personal account actions from staff-management authority. |
| RCM / Invoice Center | On-demand `admin-enterprise-centers.js` | `/api/invoices` | Enterprise panel reads invoice summary and rows. This is read evidence only; refund/approval/payment workflows require their own authorization and audit tests. |
| Finance | On-demand `admin-enterprise-centers.js` | `/api/admin-appointments?resource=operations` exists for operations actions; no Finance-panel call to it was found | **Placeholder gap.** Do not assume the operations endpoint is a Finance domain owner. Define a source-backed mapping and financial audit/approval contract before wiring. |
| Purchasing | On-demand `admin-purchasing-center.js` | `/api/purchases` → Neon `clinic_purchases` | Dedicated GET/POST/PATCH/DELETE boundary. Read roles: OWNER/ADMIN/MANAGER/SECRETARY/RECEPTION/CASHIER; writes: OWNER/ADMIN/MANAGER. Mutations write `clinic_audit_log`. CRUD E2E with isolated fixtures remains required. |
| Posts | On-demand `marketing-studio-v4.js` and `marketing-intelligence-loader.js` | `/api/marketing` | Existing Marketing Studio runtime is mounted under Posts. Do not create another marketing runtime. Verify its role scope, media access, and publication audit/approval behavior. |
| Marketing | On-demand `admin-enterprise-centers.js` | `/api/marketing` exists and is used by Posts; enterprise Marketing panel does not call it | **Placeholder / duplicate-surface risk.** Decide whether Marketing is a view over the existing Studio or remove the duplicate surface. Do not add a second controller. |
| Analytics | On-demand `admin-enterprise-centers.js` | `/api/admin-appointments?from=...&to=...` | Current panel derives daily operational KPIs from appointment data. Validate metric definitions, date/time zone, scope, and source timestamps. |
| Smart Insights | On-demand `admin-enterprise-centers.js` | `/api/ai-insights` | Current panel reads insights and KPI counts. Preserve human review; AI must not autonomously make clinical decisions. Prove provenance and role-scoped visibility. |
| Security | On-demand `admin-enterprise-centers.js` | `/api/admin-appointments?resource=platform` accepts a privileged audit write action; no Security-panel read API found | **Placeholder / incomplete boundary.** A write-only audit action is not a security console. Define authorized audit-event read, filtering, retention, and access policy before wiring. |

## Cross-cutting source findings

1. `admin.html` registers the 19 navigation panels and an on-demand module registry. Runtime scripts are loaded only when their panel is activated; therefore script registration alone is not runtime proof.
2. `admin-enterprise-centers.js` explicitly renders a placeholder for Finance, Marketing, and Security. These are confirmed UI gaps, not merely missing test coverage.
3. The existing Marketing Studio is mounted under Posts and already calls `/api/marketing`. The separate Marketing panel is not connected to that API in the enterprise-center runtime.
4. The Finance operations API and platform audit write path exist, but their existence does not prove that Finance or Security panels own or safely expose those resources.
5. Purchasing has the clearest dedicated panel → API → Neon table → role policy → audit chain among these enterprise panels. Its complete CRUD behavior still needs isolated-fixture E2E evidence.
6. The privileged navigation matrix enumerates all 19 panels and checks visibility, activation, substantive DOM content, browser errors, and selected critical response codes. It does not assert returned domain records or exercise mutations. Full-domain CRUD remains **NOT PROVEN**.
7. The 19 Admin panels are not the same inventory as the 28 hospital-level business domains in `docs/AZAAD_HOSPITAL_MASTER_DOMAIN_MAP.md`.

## Safe next work sequence

1. Continue the exact runtime/API/action trace for Calendar and Admin Account; scheduling, holidays, working hours, and safe clinic settings now have a canonical owner.
2. Add authenticated read assertions and unauthenticated/wrong-role/out-of-scope denial assertions for each real API owner.
3. Resolve Finance, Marketing, and Security ownership using existing canonical owners; avoid duplicate endpoints, tables, or runtimes.
4. Add CRUD tests only with disposable, isolated E2E fixtures and verifiable audit events. Never mutate real patient, clinical, invoice, payment, or expense records.
5. Bind every result to exact SHA, workflow/job, and deployment evidence. Missing evidence remains **NOT PROVEN**.

## Evidence sources

- `admin.html` — 19-panel navigation and on-demand module registry.
- `admin-enterprise-centers.js` — enterprise-panel role scopes, API calls, and Finance/Marketing/Security placeholders.
- `admin-purchasing-center.js` and `api/_purchases.js` — Purchasing browser/API boundary, Neon table, role policy, and audit log.
- `api/[...route].js` — canonical route registry.
- `api/_admin-appointments.js` — appointments, patients, services, audited scheduling CRUD, holidays, clinic hours, safe clinic settings, operations, and platform resource boundaries.
- `admin-scheduling-management.js` and `api/_public-scheduling.js` — audited schedule/holiday/hours/settings management and public availability enforcement.
- `api/_staff-admin.js` and `staff-management.js` — staff lifecycle UI/API and audit events.
- `server/api/marketing.js` and `marketing-studio-v4.js` — existing Marketing API and Studio runtime.
- `qa/admin-domain-certification-matrix.spec.mjs` and `qa/admin-domain-runtime-e2e.spec.mjs` — current navigation/rendering and runtime certification limits.
