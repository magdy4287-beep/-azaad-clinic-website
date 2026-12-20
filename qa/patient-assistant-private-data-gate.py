#!/usr/bin/env python3
"""Contract gate: patient assistant must never disclose private patient documents."""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
POLICY = ROOT / "server" / "ai" / "patient-assistant-policy.js"
API = ROOT / "server" / "api" / "platform-patient-assistant.js"
UI = ROOT / "patient-assistant.js"
GATEWAY = ROOT / "api" / "[...route].js"
PAGE = ROOT / "patient.html"

for path in (POLICY, API, UI, GATEWAY, PAGE):
    if not path.exists():
        raise SystemExit(f"patient assistant privacy gate failed: missing {path.relative_to(ROOT)}")

policy = POLICY.read_text(encoding="utf-8")
api = API.read_text(encoding="utf-8")
ui = UI.read_text(encoding="utf-8")
gateway = GATEWAY.read_text(encoding="utf-8")
page = PAGE.read_text(encoding="utf-8")

required = {
    "medical-record request refusal": "medical_record",
    "invoice request refusal": "invoice",
    "in-clinic retrieval instruction": "in_clinic_only",
    "no patient-record lookup": "patient_record_lookup",
    "no invoice lookup": "invoice_lookup",
}
missing = [name for name, marker in required.items() if marker not in policy]
if missing:
    raise SystemExit("patient assistant privacy gate failed: " + ", ".join(missing))

forbidden_api_refs = (
    "azaad_patient_appwrite_session",
    "azaad_admin_appwrite_session",
    "clinic_patients",
    "clinic_clinical_visits",
    "clinic_invoices",
    "clinic_payments",
    "scope=patient-portal",
)
leaked = [marker for marker in forbidden_api_refs if marker in api]
if leaked:
    raise SystemExit("patient assistant API crosses private-data boundary: " + ", ".join(leaked))

if "credentials: 'omit'" not in ui:
    raise SystemExit("patient assistant browser request must omit patient cookies")
if "'patient-assistant': '../server/api/platform-patient-assistant.js'" not in gateway:
    raise SystemExit("patient assistant route is not registered in the canonical API gateway")
if '/patient-assistant.js' not in page:
    raise SystemExit("patient portal does not load the assistant UI")

print("Patient assistant privacy contract: PASS (private-data isolation, cookie omission, route and UI wiring)")
