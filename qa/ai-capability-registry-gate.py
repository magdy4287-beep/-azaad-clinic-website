#!/usr/bin/env python3
"""Static contract for role-scoped AI capabilities and global-insights access."""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
REGISTRY = ROOT / "server/ai/capability-registry.js"
API = ROOT / "server/api/platform-ai-insights.js"
UI = ROOT / "ai-operating-center.js"
AGENT_MAP = ROOT / "AGENTS.md"
OWNERSHIP = ROOT / "docs/AZAAD_PLATFORM_CANONICAL_OWNERSHIP.md"
SELF_HEALING_SPEC = ROOT / "docs/specs/2026-12-20-autonomous-engineering-self-healing-design.md"

for path in (REGISTRY, API, UI, AGENT_MAP, OWNERSHIP, SELF_HEALING_SPEC):
    if not path.exists():
        raise SystemExit("AI capability gate failed: missing " + str(path.relative_to(ROOT)))

registry = REGISTRY.read_text(encoding="utf-8")
api = API.read_text(encoding="utf-8")
ui = UI.read_text(encoding="utf-8")
agent_map = AGENT_MAP.read_text(encoding="utf-8")
ownership = OWNERSHIP.read_text(encoding="utf-8")
self_healing_spec = SELF_HEALING_SPEC.read_text(encoding="utf-8")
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

if "Read-only advisory — no actions executed" not in ui or "مساعد استشاري للقراءة فقط — لا ينفذ تغييرات" not in ui:
    raise SystemExit("AI Operating Center must describe advisory cards as read-only, not approval-gated repairs")

if "must approve before merge or release" in self_healing_spec:
    raise SystemExit("self-healing design still requires human review for eligible code repairs")
if "Destructive database/provider actions require explicit human approval" in agent_map:
    raise SystemExit("agent map conflicts with stop-rather-than-ask repair policy")
if "without the required human approval" in ownership:
    raise SystemExit("platform ownership doc conflicts with autonomous code repair policy")
if "routine code repairs do not have a" not in self_healing_spec or "stop rather than ask" not in self_healing_spec:
    raise SystemExit("self-healing design does not document the no-approval repair policy")

print("AI capability registry gate: PASS (role allowlists, sensitive capability denial, API enforcement, UI visibility)")
