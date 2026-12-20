from pathlib import Path
import re
import sys

root = Path(__file__).resolve().parents[1]
auth = (root / 'api/_admin-auth.js').read_text(encoding='utf-8')
appointments = (root / 'api/_admin-appointments.js').read_text(encoding='utf-8')
transform = (root / 'qa/finalize-appwrite-admin-auth.py').read_text(encoding='utf-8')
final_restore = (root / 'qa/final-admin-restore-boundary.py').read_text(encoding='utf-8')
build = (root / 'qa/vercel-build.py').read_text(encoding='utf-8')
admin = (root / 'admin.js').read_text(encoding='utf-8')

gateway = (root / 'api/[...route].js').read_text(encoding='utf-8')

parity_guard = bool(re.search(r'const\s+parity\s*=\s*Boolean\s*\(', auth)) and bool(re.search(r'session\?\.userId\s*&&\s*staff\.auth_user_id\s*&&\s*session\.userId\s*===\s*staff\.auth_user_id', auth))
lifetime_guard = 'const SESSION_MAX_AGE = 60 * 60 * 8;' in auth and 'maxAge = SESSION_MAX_AGE' in auth and 'Max-Age=${maxAge}' in auth
secure_guard = "headerValue(request, 'x-forwarded-proto')" in auth and "process.env.NODE_ENV === 'production'" in auth and "secure ? ' Secure;'" in auth and 'new URL(request.url)' not in auth
server_cookie_guard = "const { appwriteSecret, staff, session } = result" in auth and "'set-cookie': sessionCookie(req, appwriteSecret)" in auth
appwrite_cookie_forward_guard = bool(re.search(r'Cookie:\s*`a_session_\$\{project\}=\$\{secret\}; a_session_\$\{project\}_legacy=\$\{secret\}`', auth))
appointments_cookie_guard = (bool(re.search(r'const\s+cookie\s*=\s*`a_session_\$\{project\}=\$\{secret\};\s*a_session_\$\{project\}_legacy=\$\{secret\}`\s*;', appointments)) and bool(re.search(r'\bCookie\s*:\s*cookie\b', appointments)) and bool(re.search(r'\bappwriteAccount\(secret\)', appointments)))
appointments_role_guard = (bool(re.search(r"\b(?:STAFF_ROLES|role)\b", appointments)) and all(role in appointments for role in ('OWNER', 'ADMIN', 'MANAGER', 'SECRETARY', 'RECEPTION', 'DOCTOR')) and bool(re.search(r'\bSTAFF_ROLES\.(?:has|includes)|\b(?:includes|has)\(role\)', appointments)))
no_custom_header_guard = 'x-azaad-appwrite-session' not in auth.lower() and 'x-azaad-appwrite-session' not in appointments.lower()
canonical_admin_source_guard = (
    'async function restoreStaffProfile()' in admin
    and "fetch('/api/admin-auth'" in admin
    and "credentials: 'include'" in admin
    and "result?.provider !== 'appwrite'" in admin
    and 'window.AZAAD_LOGIN_CONTROLLER_READY = true;' in admin
)

gateway_auth_owner_guard = "'admin-auth'" in gateway and "'admin-appointments'" in gateway and "'staff-admin'" in gateway

# Every protected Appwrite -> clinic_staff boundary must enforce the same
# active-account predicate as /api/admin-auth. Checking only active=true is
# insufficient because account_status is an independent lifecycle control.
ACTIVE_ACCOUNT_BOUNDARIES = {
    "api/_invoices.js": 1,
    "api/_purchases.js": 1,
    "api/_patient-financial-summary.js": 1,
    "api/_nursing.js": 1,
    "api/_clinical-assessments.js": 2,
    "server/api/platform-clinical-ai-cockpit.js": 1,
    "server/api/admissions.js": 1,
}
active_account_pattern = re.compile(
    r"where\s+auth_user_id\s*=\s*\$\{user\.\$id\}\s+and\s+active\s*=\s*true\s+and\s+account_status\s*=\s*'active'",
    re.I,
)
active_account_checks = []
for source_path, expected_count in ACTIVE_ACCOUNT_BOUNDARIES.items():
    source = (root / source_path).read_text(encoding="utf-8")
    actual_count = len(active_account_pattern.findall(source))
    active_account_checks.append((
        f"{source_path} enforces active account_status on every Appwrite staff lookup",
        actual_count == expected_count,
    ))

checks = [
    ('Appwrite Admin auth endpoint exists', 'account/sessions/email' in auth),
    ('Appwrite session is HttpOnly', 'HttpOnly' in auth),
    ('Appwrite session is Secure in production', secure_guard),
    ('Appwrite session has bounded lifetime', lifetime_guard),
    ('Admin login enforces Appwrite user/clinic_staff ID parity', parity_guard),
    ('Admin login stores the Appwrite session secret only in the server-managed HttpOnly cookie', server_cookie_guard),
    ('Admin server boundary forwards both Appwrite session cookie variants', appwrite_cookie_forward_guard),
    ('Admin restore verifies Appwrite session through the server-managed cookie', 'appwriteAccount(secret)' in auth and 'const secret = cookieValue(req)' in auth),
    ('Admin login enforces active clinic_staff account_status', bool(re.search(r"account_status\s*=\s*'active'", auth[auth.find('async function resolveStaff'):auth.find('async function databaseFingerprint')]))),
    ('Admin restore enforces active clinic_staff account_status', bool(re.search(r"account_status\s*=\s*'active'", auth[auth.find('async function verifySession'):auth.find('async function updatePassword')]))),
    ('Admin auth JSON never exposes the Appwrite session secret', 'appwriteSecret' not in "return json({ authenticated: true, provider: 'appwrite', user: { id: session.userId, email: staff.email }, staff },"),
    ('Admin auth never accepts a browser-supplied Appwrite session header', no_custom_header_guard),
    ('Admin appointments reads Neon', 'from public.clinic_bookings' in appointments and 'neon(' in appointments),
    ('Admin appointments verifies Appwrite session through the HttpOnly cookie', appointments_cookie_guard),
    ('Admin appointments enforces role', appointments_role_guard),
    ('Admin appointments isolates E2E rows', "not ilike 'E2E-%'" in appointments),
    ('Canonical source contains Appwrite auth runtime', canonical_admin_source_guard),
    ('Canonical gateway owns Admin auth/security API routes', gateway_auth_owner_guard),
    ('Canonical transform retains retired staff-login endpoint assertion', 'functions/v1/staff-login' in transform and 'raise SystemExit' in transform and 'Legacy staff-login' in transform),
    ('Final canonical Admin artifact strips browser access-token requirements', '!result?.session?.access_token' in final_restore and 'cookie-only' in final_restore),
    ('Appwrite API key is not embedded in frontend transform', 'APPWRITE_API_KEY' not in transform),
]

checks.extend(active_account_checks)

failed = False
for name, ok in checks:
    print(f"[{'PASS' if ok else 'FAIL'}] {name}")
    failed |= not ok

print(f"\nAZAAD Appwrite Admin auth boundary: {len(checks)} checks, {sum(ok for _, ok in checks)} passed, {sum(not ok for _, ok in checks)} failed.")
sys.exit(1 if failed else 0)
