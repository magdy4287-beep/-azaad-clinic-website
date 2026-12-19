#!/usr/bin/env python3
"""Fail-closed staff-admin authorization contract and executable policy tests."""
from __future__ import annotations
from pathlib import Path
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
policy_path = ROOT / "api/_staff-admin-policy.js"
api_path = ROOT / "api/_staff-admin.js"
ui_path = ROOT / "staff-management.js"
migration_path = ROOT / "migrations/20261220_staff_admin_department_branch_rbac.sql"
test_path = ROOT / "qa/staff-admin-rbac.test.js"

required = (policy_path, api_path, ui_path, migration_path, test_path)
missing = [str(path.relative_to(ROOT)) for path in required if not path.is_file()]
if missing:
    raise SystemExit("STAFF ADMIN RBAC FAIL: missing canonical files: " + ", ".join(missing))

policy = policy_path.read_text(encoding="utf-8")
api = api_path.read_text(encoding="utf-8")
ui = ui_path.read_text(encoding="utf-8")
migration = migration_path.read_text(encoding="utf-8")

checks = {
    "server policy is imported by the canonical staff API": "from './_staff-admin-policy.js'" in api and "authorizeStaffAdmin" in api,
    "MANAGER scope requires both department and branch": "if (!hasScope(actor))" in policy and "sameDepartment(actor, target)" in policy and "sameBranch(actor, target)" in policy,
    "MANAGER cannot alter role or either scope dimension": "manager_cannot_change_roles" in policy and "manager_cannot_change_department" in policy and "manager_cannot_change_branch" in policy,
    "ADMIN cannot manage OWNER/ADMIN identities": "admin_cannot_manage_owner_or_admin" in policy,
    "sensitive password/session/recovery actions are OWNER-only": all(token in policy for token in ("reset_password", "revoke_sessions", "request_phone_otp", "verify_phone_otp")),
    "manager list query filters department and branch server-side": "lower(btrim(coalesce(s.department,'')))" in api and "s.branch_id =" in api,
    "staff API uses canonical reactivate action": "reactivate" in ui and "data-staff-action=\"${toggle}\"" in ui,
    "branch dimension is represented by a canonical Neon table and FK": "CREATE TABLE IF NOT EXISTS public.clinic_branches" in migration and "REFERENCES public.clinic_branches(id)" in migration,
    "existing staff are not silently assigned a fabricated branch": "Existing staff remain unassigned" in migration,
    "audit events are not swallowed": "STAFF_ADMIN_AUDIT_WRITE_FAILED" in api and "staff-admin audit write skipped" not in api,
    "Appwrite identities receive the required ID-only Neon FK anchor": "randomUUID()" in api and "insert into auth.users (id)" in api and "Appwrite remains the authentication provider" in api,
    "NURSE remains disabled until its separate RBAC migration is active": all("NURSE" not in source for source in (policy, api, ui)),
}
failed = [name for name, passed in checks.items() if not passed]
for name, passed in checks.items():
    print(f"[{'PASS' if passed else 'FAIL'}] {name}")
if failed:
    raise SystemExit(f"STAFF ADMIN RBAC FAIL: {len(failed)} static contract violation(s)")

result = subprocess.run(
    ["node", "--test", "qa/staff-admin-rbac.test.js"],
    cwd=ROOT,
    text=True,
)
if result.returncode:
    raise SystemExit(f"STAFF ADMIN RBAC FAIL: executable policy tests exited {result.returncode}")
print("STAFF ADMIN RBAC CONTRACT PASS")
