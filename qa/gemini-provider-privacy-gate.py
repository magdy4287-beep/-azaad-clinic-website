#!/usr/bin/env python3
"""Static privacy and free-tier contract for the optional Gemini adapter."""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ADAPTER = ROOT / "server/ai/provider-adapter.js"
API = ROOT / "server/api/platform-ai-insights.js"
PATIENT_API = ROOT / "server/api/platform-patient-assistant.js"
UI = ROOT / "ai-operating-center.js"

for path in (ADAPTER, API, PATIENT_API, UI):
    if not path.exists():
        raise SystemExit("Gemini provider gate failed: missing " + str(path.relative_to(ROOT)))

adapter = ADAPTER.read_text(encoding="utf-8")
api = API.read_text(encoding="utf-8")
patient_api = PATIENT_API.read_text(encoding="utf-8")
ui = UI.read_text(encoding="utf-8")

required = {
    "free-tier opt-in": "GEMINI_FREE_TIER_CONFIRMED !== 'true'",
    "billing-disabled guard": "GEMINI_BILLING_DISABLED !== 'true'",
    "explicit provider enablement": "GEMINI_AI_ENABLED !== 'true'",
    "server-side API key header": "'x-goog-api-key'",
    "official Interactions endpoint": "https://generativelanguage.googleapis.com/v1beta/interactions",
    "aggregate-only request": "Aggregate metrics:",
    "no search or tools": "JSON.stringify({ model: GEMINI_MODEL, input })",
    "safe fallback": "provider_unavailable",
}
missing = [name for name, marker in required.items() if marker not in adapter]
if missing:
    raise SystemExit("Gemini provider gate failed: " + ", ".join(missing))

if "generateAggregateNarrative({metrics:{total,byStatus:normalizedStatuses},locale})" not in api:
    raise SystemExit("Gemini provider must receive only normalized aggregate booking metrics")
if "generateAggregateNarrative" in patient_api or "GEMINI_API_KEY" in patient_api:
    raise SystemExit("patient assistant must never call Gemini or forward patient prompts")
if "GEMINI_API_KEY" in ui or "generativelanguage.googleapis.com" in ui:
    raise SystemExit("Gemini credentials or provider calls must remain server-side")

for forbidden in ("patient_id", "patient_name", "medical_record", "invoice_id", "email", "phone"):
    if forbidden in adapter:
        raise SystemExit("Gemini adapter contains a private-data field: " + forbidden)

print("Gemini provider privacy gate: PASS (free-only opt-in, aggregate-only payload, server-side key, patient assistant isolation)")
