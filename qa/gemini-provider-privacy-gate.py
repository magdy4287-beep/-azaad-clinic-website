#!/usr/bin/env python3
"""Static privacy and free-tier contract for the optional Gemini adapter."""
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]
ADAPTER = ROOT / "server/ai/provider-adapter.js"
API = ROOT / "server/api/platform-ai-insights.js"
PATIENT_API = ROOT / "server/api/platform-patient-assistant.js"
UI = ROOT / "ai-operating-center.js"
PUBLIC_ANSWER = ROOT / "server/ai/patient-assistant-public-answer.js"

for path in (ADAPTER, API, PATIENT_API, UI, PUBLIC_ANSWER):
    if not path.exists():
        raise SystemExit("Gemini provider gate failed: missing " + str(path.relative_to(ROOT)))

adapter = ADAPTER.read_text(encoding="utf-8")
api = API.read_text(encoding="utf-8")
patient_api = PATIENT_API.read_text(encoding="utf-8")
ui = UI.read_text(encoding="utf-8")
public_answer = PUBLIC_ANSWER.read_text(encoding="utf-8")

required = {
    "free-tier opt-in": "GEMINI_FREE_TIER_CONFIRMED !== 'true'",
    "billing-disabled guard": "GEMINI_BILLING_DISABLED !== 'true'",
    "explicit provider enablement": "GEMINI_AI_ENABLED !== 'true'",
    "server-side API key header": "'x-goog-api-key'",
    "official Interactions endpoint": "https://generativelanguage.googleapis.com/v1beta/interactions",
    "aggregate-only request": "Aggregate metrics:",
    "no search or tools": "JSON.stringify({ model: GEMINI_MODEL, input })",
    "safe fallback": "provider_unavailable",
    "fixed free-tier model": "gemini-3.8-flash",
}
missing = [name for name, marker in required.items() if marker not in adapter]
if missing:
    raise SystemExit("Gemini provider gate failed: " + ", ".join(missing))

urls = re.findall(r"https?://[A-Za-z0-9./_-]+", adapter)
if urls != ["https://generativelanguage.googleapis.com/v1beta/interactions"] or adapter.count("fetchImpl(") != 1:
    raise SystemExit("Gemini adapter may call only the single approved Google Interactions endpoint")

if "generateAggregateNarrative({metrics:{total,byStatus:normalizedStatuses},locale})" not in api:
    raise SystemExit("Gemini provider must receive only normalized aggregate booking metrics")
if "generateAggregateNarrative" in patient_api or "GEMINI_API_KEY" in patient_api:
    raise SystemExit("patient assistant must never call Gemini or forward patient prompts")
for forbidden in ("https.request", "http.request", "XMLHttpRequest", "WebSocket", "DATABASE_URL", "NEON_API_KEY", "APPWRITE_API_KEY", "VERCEL_TOKEN", "SUPABASE_SERVICE_ROLE_KEY", "STRIPE_SECRET_KEY", "GITHUB_TOKEN", "GH_TOKEN", "AWS_SECRET_ACCESS_KEY", "GOOGLE_APPLICATION_CREDENTIALS"):
    if forbidden in adapter:
        raise SystemExit("Gemini aggregate adapter references a non-approved network or secret capability: " + forbidden)

if "GEMINI_API_KEY" in ui or "generativelanguage.googleapis.com" in ui:
    raise SystemExit("Gemini credentials or provider calls must remain server-side")

if any(marker in public_answer for marker in ("fetch(", "GEMINI_API_KEY", "generativelanguage.googleapis.com", "clinic_patients", "clinic_invoices", "patient_id", "invoice_id")):
    raise SystemExit("patient assistant public answer must not call an external model or access private data")

for forbidden in ("patient_id", "patient_name", "patientId", "patientName", "medical_record", "medicalRecord", "invoice_id", "invoiceId", "clinic_patients", "clinic_invoices", "clinic_payments"):
    if forbidden in adapter:
        raise SystemExit("Gemini adapter contains a private-data field: " + forbidden)

print("Gemini provider privacy gate: PASS (free-only opt-in, aggregate-only payload, server-side key, patient assistant isolation)")
