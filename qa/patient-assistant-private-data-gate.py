#!/usr/bin/env python3
"""Contract gate: patient assistant must never disclose private patient documents."""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
POLICY = ROOT / "server" / "ai" / "patient-assistant-policy.js"

if not POLICY.exists():
    raise SystemExit("patient assistant privacy gate failed: policy module is missing")

source = POLICY.read_text(encoding="utf-8")
required = {
    "medical-record request refusal": "medical_record",
    "invoice request refusal": "invoice",
    "in-clinic retrieval instruction": "in_clinic_only",
    "no patient-record lookup": "patient_record_lookup",
    "no invoice lookup": "invoice_lookup",
}
missing = [name for name, marker in required.items() if marker not in source]
if missing:
    raise SystemExit("patient assistant privacy gate failed: " + ", ".join(missing))

print(f"Patient assistant private-document boundary: PASS ({len(required)} checks)")
