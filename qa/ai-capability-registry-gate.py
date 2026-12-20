#!/usr/bin/env python3
"""Static contract for role-scoped AI capabilities and global-insights access."""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
REGISTRY = ROOT / "server/ai/capability-registry.js"
API = ROOT / "server/api/platform-ai-insights.js"
UI = ROOT / "ai-operating-center.js"

for path in (REGISTRY, API, UI):
    if not path.exists():
        raise SystemExit("AI capability gate failed: missing " + str(path.relative_to(ROOT)))

registry = REGISTRY.read_text(encoding="utf-8")
api = API.read_text(encoding="utf-8")
ui = UI.read_text(encoding="utf-8")
role_map = registry.split("const SENSITIVE_CAPABILITIES", 1)[0]

for role in ("OWNER", "ADMIN", "MANAGER", "SECRETARY", "RECEPTION", "DOCTOR", "CASHIER", "MARKETING"):
    if role not in role_map:
        raise SystemExit("AI capability registry missing role: " + role)

for forbidden in ("ai:patient-records:read", "ai:invoices:download", "ai:clinical:diagnose", "ai:prescriptions:write", "ai:patient-data:export"):
    if forbidden in role_map:
        raise SystemExit("AI role map grants forbidden capability: " + forbidden)

if "hasCapability(identity.role,'ai:global:insights:read')" not in api:
    raise SystemExit("global AI insights endpoint does not enforce the capability registry")
if "required_capability:'ai:global:insights:read'" not in api or "},403)" not in api:
    raise SystemExit("global AI insights endpoint must fail closed with HTTP 403")
if "response.status === 401 || response.status === 403" not in ui or "result?.forbidden" not in ui:
    raise SystemExit("AI Operating Center UI does not hide global capabilities after denial")

if "Read-only advisory — no actions executed" not in ui or "مساعد استشاري للقراءة فقط — لا ينفذ تغييرات" not in ui:\n    raise SystemExit("AI Operating Center must describe advisory cards as read-only, not approval-gated repairs")\n\nprint("AI capability registry gate: PASS (role allowlists, sensitive capability denial, API enforcement, UI visibility)")
