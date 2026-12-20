from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
gateway = (ROOT / "api" / "[...route].js").read_text(encoding="utf-8")
api_path = ROOT / "api" / "_doctors.js"
api = api_path.read_text(encoding="utf-8") if api_path.exists() else ""
ui = (ROOT / "doctors-center-v2.js").read_text(encoding="utf-8")
staff_api = (ROOT / "api" / "_staff-admin.js").read_text(encoding="utf-8")
lazy = (ROOT / "qa" / "lazy-admin-modules.py").read_text(encoding="utf-8")
convert = (ROOT / "doctor-staff-convert.js").read_text(encoding="utf-8")

checks = []
def check(name, ok):
    checks.append((name, bool(ok)))

check("doctors API is routed through canonical gateway", "'doctors': './_doctors.js'" in gateway and api_path.exists())
check("doctors API authenticates through Appwrite session and active clinic staff", "azaad_admin_appwrite_session" in api and "APPWRITE_ENDPOINT" in api and "clinic_staff" in api and "account_status = 'active'" in api)
check("doctor reads and writes are limited to privileged admin roles", all(role in api for role in ("OWNER", "ADMIN", "MANAGER")) and "WRITE_ROLES" in api)
check("doctor create validates required Arabic name", "name_required" in api and "body.name" in api)
check("doctor create and update persist bilingual profile fields", all(field in api for field in ("name_en", "title_en", "bio_en", "image_url", "services", "sort_order")))
check("doctor changes write audit events in canonical Neon audit table", "clinic_audit_events" in api and "DOCTOR_CREATED" in api and "DOCTOR_UPDATED" in api and "DOCTOR_DEACTIVATED" in api)
check("doctor deactivation protects active account bindings", "clinic_staff" in api and "doctor_id" in api and "doctor_has_active_staff_binding" in api)
check("doctor deactivation protects future bookings", "clinic_bookings" in api and "future_bookings" in api)
check("doctor records are never hard-deleted", "delete from public.clinic_doctors" not in api.lower())
check("doctors UI reads through same-origin API", "'/api/doctors'" in ui and "credentials:'include'" in ui)
check("add doctor button is wired", "addDoctor" in ui and "addEventListener('click'" in ui)
check("doctors UI supports create and edit", "method:doctor?'PATCH':'POST'" in ui and "'POST'" in ui and "'PATCH'" in ui)
check("doctors UI supports safe deactivation without deletion", "active:false" in ui and "DELETE" not in ui)
check("doctor list and forms escape untrusted profile values", "const esc=" in ui and "esc(" in ui)
check("doctor module remains lazy-loaded only for doctors panel", '"doctors":' in lazy and "doctors-center-v2.js" in lazy)
check("staff binding list includes existing doctor records", "doctors" in staff_api and "clinic_doctors" in staff_api and "doctors," in staff_api)
check("doctor conversion sends action in canonical request body", "body:JSON.stringify({action,...payload})" in convert and "?action=" not in convert)

failed = False
for name, ok in checks:
    print(f"[{'PASS' if ok else 'FAIL'}] {name}")
    failed |= not ok
print(f"\nAdmin Doctors CRUD contract: {len(checks)} checks, {sum(ok for _, ok in checks)} passed, {sum(not ok for _, ok in checks)} failed.")
sys.exit(1 if failed else 0)
