#!/usr/bin/env python3
"""Contract gate: patient assistant must never disclose private patient documents."""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
POLICY = ROOT / "server" / "ai" / "patient-assistant-policy.js"
API = ROOT / "server" / "api" / "platform-patient-assistant.js"
UI = ROOT / "patient-assistant.js"
GATEWAY = ROOT / "api" / "[...route].js"
PAGE = ROOT / "patient.html"
PUBLIC_CONTEXT = ROOT / "server" / "ai" / "patient-assistant-public-context.js"
PUBLIC_ANSWER = ROOT / "server" / "ai" / "patient-assistant-public-answer.js"
PUBLIC_SCHEDULING = ROOT / "api" / "_public-scheduling.js"

for path in (POLICY, API, UI, GATEWAY, PAGE, PUBLIC_CONTEXT, PUBLIC_ANSWER, PUBLIC_SCHEDULING):
    if not path.exists():
        raise SystemExit("patient assistant privacy gate failed: missing " + str(path.relative_to(ROOT)))

policy = POLICY.read_text(encoding="utf-8")
api = API.read_text(encoding="utf-8")
ui = UI.read_text(encoding="utf-8")
gateway = GATEWAY.read_text(encoding="utf-8")
page = PAGE.read_text(encoding="utf-8")
public_context = PUBLIC_CONTEXT.read_text(encoding="utf-8")
public_answer = PUBLIC_ANSWER.read_text(encoding="utf-8")
public_scheduling = PUBLIC_SCHEDULING.read_text(encoding="utf-8")

required = {
    "medical-record request refusal": "medical_record",
    "invoice request refusal": "invoice",
    "in-clinic retrieval instruction": "in_clinic_only",
    "no patient-record lookup": "patient_record_lookup",
    "no invoice lookup": "invoice_lookup",
    "clinical-advice refusal": "clinical_advice",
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

forbidden_context_refs = (
    "clinic_patients",
    "clinic_clinical_visits",
    "clinic_invoices",
    "clinic_payments",
    "azaad_patient_appwrite_session",
    "azaad_admin_appwrite_session",
)
leaked_context = [marker for marker in forbidden_context_refs if marker in public_context]
if leaked_context:
    raise SystemExit("patient assistant public context crosses private-data boundary: " + ", ".join(leaked_context))

public_tables = (
    "public.clinic_settings",
    "public.clinic_doctors",
    "public.clinic_services",
    "public.clinic_working_hours",
)
if not all(table in public_context for table in public_tables):
    raise SystemExit("patient assistant public context must use the public clinic allowlist")

if "SELECT appointment_time, status FROM public.clinic_bookings" not in public_scheduling:
    raise SystemExit("patient assistant availability must read only occupied slot time and status")
forbidden_schedule_refs = (
    "patient_name",
    "patient_phone",
    "patient_email",
    "patient_id",
    "clinic_patients",
    "clinic_invoices",
    "clinic_payments",
    "clinic_clinical_visits",
)
leaked_schedule = [marker for marker in forbidden_schedule_refs if marker in public_scheduling]
if leaked_schedule:
    raise SystemExit("public availability query crosses patient-data boundary: " + ", ".join(leaked_schedule))

for forbidden in ("import ", "require(", "fetch(", "process.env", "node:", "http.", "https.", "XMLHttpRequest", "WebSocket", "GEMINI_API_KEY", "generativelanguage.googleapis.com", "clinic_patients", "clinic_invoices", "clinic_payments", "patient_id", "invoice_id"):
    if forbidden in public_answer:
        raise SystemExit("patient assistant public answer must remain deterministic and public-only: " + forbidden)

if "credentials: 'omit'" not in ui:
    raise SystemExit("patient assistant browser request must omit patient cookies")
if "'patient-assistant': '../server/api/platform-patient-assistant.js'" not in gateway:
    raise SystemExit("patient assistant route is not registered in the canonical API gateway")
if "/patient-assistant.js" not in page:
    raise SystemExit("patient portal does not load the assistant UI")

print("Patient assistant privacy contract: PASS (private-data isolation, public allowlist, slot-only availability, cookie omission, route and UI wiring)")
