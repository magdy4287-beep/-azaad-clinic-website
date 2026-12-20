#!/usr/bin/env python3
"""AZAAD comprehensive system contract — fail closed."""
from __future__ import annotations
import re, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
FAILURES = []
WARNINGS = []

def read(p):
    try:
        return p.read_text(encoding="utf-8", errors="replace")
    except OSError as e:
        FAILURES.append(f"cannot read {p}: {e}")
        return ""

def require(c, m):
    if not c:
        FAILURES.append(m)

central = ROOT / "central-i18n.js"
vercel = ROOT / "vercel.json"
build_runner = ROOT / "qa/vercel-build.py"
responsive = ROOT / "azaad-responsive-shell.css"
role_ui = ROOT / "azaad-role-experience.js"
injector = ROOT / "qa/inject-responsive-shell.py"
enterprise = ROOT / "admin-enterprise-centers.js"
invoice_api = ROOT / "api/_invoices.js"
staff_api = ROOT / "api/_staff-admin.js"
ai_gate = ROOT / "qa/ai-operating-system-gate.py"
ed_gate = ROOT / "qa/emergency-department-contract-gate.py"

for p, label in (
    (central, "central-i18n.js"), (build_runner, "qa/vercel-build.py"),
    (responsive, "azaad-responsive-shell.css"), (role_ui, "azaad-role-experience.js"),
    (injector, "qa/inject-responsive-shell.py"), (enterprise, "admin-enterprise-centers.js"),
    (invoice_api, "api/_invoices.js"), (staff_api, "api/_staff-admin.js"),
    (ai_gate, "qa/ai-operating-system-gate.py"), (ed_gate, "qa/emergency-department-contract-gate.py"),
):
    require(p.exists(), f"{label} is missing")

ct = read(central); vt = read(vercel); bt = read(build_runner); rt = read(role_ui)
et = read(enterprise); it = read(invoice_api); st_api = read(staff_api)

for token, msg in (("window.AZAAD_I18N", "central I18N runtime API"), ("MutationObserver", "central I18N dynamic observer"), ("azaadLanguageChanged", "central language-change event")):
    require(token in ct, f"{msg} missing")
require("location.reload()" not in ct, "central I18N reloads pages")
require("qa/vercel-build.py" in vt, "Vercel does not use the bounded production build runner")
require("TRANSFORM_STEPS=[]" in bt, "Vercel production build runner must not mutate tracked source")
for step in ("qa/verify-production-contracts.py", "qa/api-javascript-syntax-gate.py", "qa/zero-retired-provider-residue-gate.py"):
    require(step in bt, f"Vercel production verifier missing canonical step: {step}")
for retired in (".github/finalize-auth.py", "qa/fix-production-contracts.py", "qa/remove-legacy-admin-i18n-runtime.py"):
    require(retired not in bt, f"retired build checkpoint still referenced: {retired}")
require("azaad-responsive-shell.css" in read(injector), "responsive CSS injection missing")
require("azaad-role-experience.js" in read(injector), "admin role UI injection missing")

for r in ("OWNER", "ADMIN", "MANAGER", "SECRETARY", "RECEPTION", "CASHIER", "MARKETING"):
    require(r in rt, f"role navigation contract missing {r}")
normalized = re.sub(r"\s+", " ", rt).strip()
state_source = ("const authenticatedState = window.AZAAD && window.AZAAD.state" in normalized or bool(re.search(r"(?:const|let|var)\s+authenticatedState\s*=\s*window(?:\.AZAAD|\[[\"']AZAAD[\"']\])\s*\.state", normalized)))
role_source = bool(re.search(r"(?:const|let|var)\s+authenticatedRole\s*=\s*authenticatedState\s*(?:&&\s*authenticatedState)?\s*(?:\?\.|\.)\s*role", normalized))
role_projection = all(re.search(p, normalized) for p in (r"document\.body\.dataset\.role\s*=\s*current", r"document\.documentElement\.dataset\.role\s*=\s*current"))
require("getAuthenticatedRole" in normalized and state_source and role_source and role_projection, "admin role shell does not expose the authenticated role")

require(all(x in et for x in ("OWNER", "ADMIN", "MANAGER", "CASHIER")), "RCM finance role scope missing")
require("'/api/invoices?limit=200'" in et, "RCM owner is not wired to the canonical invoice backend")
require("provider: 'appwrite-neon'" in it and "public.clinic_invoices" in it and "public.clinic_payments" in it, "canonical invoice API is not Appwrite-Neon backed")
require("credentials: 'include'" in et and "cache: 'no-store'" in et, "RCM owner does not use the protected session boundary")
require(not (ROOT / "rcm-finance-loader.js").exists(), "retired global RCM loader still exists")
require(not (ROOT / "rcm-finance-center.js").exists(), "retired duplicate RCM renderer still exists")

htmls = sorted(ROOT.rglob("*.html"))
for h in htmls:
    rel = h.relative_to(ROOT).as_posix(); t = read(h)
    if ".git/" in rel: continue
    # admin-login.html is a compatibility redirect, not a rendered UI surface; its canonical runtime is /admin.html.
    redirect_only = rel == "admin-login.html" and ("location.replace('/admin.html')" in t or 'location.replace("/admin.html")' in t)
    if not redirect_only and "central-i18n.js" not in t and "qa/inject-central-i18n.py" not in bt: FAILURES.append(f"{rel}: no central I18N runtime or build injection")
    if re.search(r"(?:lang|language)[^\n]{0,180}location\.reload\s*\(", t, re.I): FAILURES.append(f"{rel}: language switching contains location.reload()")

refund = ROOT / "refund-workflow-ui.js"; rf = read(refund) if refund.exists() else ""
require(refund.exists(), "refund workflow missing")
for x in ("approve_refund_doctor", "approve_refund_management", "process_refund", "doctor_approval_status", "management_approval_status"): require(x in rf, f"refund control missing: {x}")
require("Every refund: Request -> Doctor Approval -> Management/Owner Approval -> Processing" in rf, "refund hierarchy missing")

sec = [p for p in ROOT.rglob("*") if p.is_file() and p.suffix.lower() in {".js", ".ts", ".sql", ".html", ".md"} and ".git" not in p.parts]
st = "\n".join(read(p) for p in sec)
require((ROOT / "change-password.html").exists(), "password page missing")
security_tokens = st_api.lower() + "\n" + st.lower()
for x, m in (("cannot_change_own_account_status", "self-disable protection"), ("last_owner_protected", "last-owner protection"), ("password_update_failed", "password recovery")):
    require(x in security_tokens, f"{m} missing")
rbac_test = read(ROOT / "qa/staff-admin-rbac.test.js")
require("actor:admin,action:'disable',target:admin" in rbac_test, "ADMIN self-disable regression test missing")
require("actor:owner,action:'disable',target:owner" in rbac_test, "OWNER self-disable regression test missing")
for x, m in (("suspend", "staff suspend capability"), ("disable", "staff disable capability"), ("reactivate", "staff reactivate capability")):
    require(x in security_tokens, f"{m} missing")

require(ai_gate.exists(), "AI operating-system gate missing")
require("Core workflows never depend on AI." in read(ai_gate) or (ROOT / "docs/AZAAD_AI_OPERATING_SYSTEM_2026-08-15.md").exists(), "AI operating contract source missing")
require(bool(list(ROOT.rglob("*ai*")) + list(ROOT.rglob("*AI*"))), "no AI surface found")
require(bool(list(ROOT.rglob("*report*")) + list(ROOT.rglob("*Report*"))), "no reporting surface found")
require(ed_gate.exists(), "Emergency Department contract gate missing")

admins = [p for p in ROOT.glob("admin/**/index.html") if p.is_file()]
if len(admins) > 1: require("/admin/admin/:path*" in vt, "duplicate admin trees lack redirects")
for p in [p for p in ROOT.rglob("*.js") if ".git" not in p.parts]:
    t = read(p); rel = p.relative_to(ROOT).as_posix()
    if any(x in t for x in ("openai.com", "anthropic.com", "gemini.google.com")) and "qa/" not in rel: WARNINGS.append(f"{rel}: review external AI provider for Free-only compliance")

wd = ROOT / ".github/workflows"; names = {p.name for p in wd.glob("*.yml")} if wd.exists() else set()
for x in ("azaad-ai-gate.yml", "azaad-department-ai-gate.yml", "azaad-executive-ai-gate.yml", "azaad-payments-reporting-gate.yml", "azaad-integration-gate.yml"):
    require(x in names, f"missing workflow gate: {x}")
require("ai_can_approve" in st, "AI approval prohibition missing")
require("clinic_ai_recommendations" in st, "AI recommendation persistence missing")
require("human" in st.lower() and "approval" in st.lower(), "human approval policy missing")

print("AZAAD comprehensive system contract")
print(f"HTML pages scanned: {len(htmls)}")
print(f"JS sources scanned: {len([p for p in ROOT.rglob('*.js') if '.git' not in p.parts])}")
print(f"Security/AI source files scanned: {len(sec)}")
if WARNINGS:
    print("WARNINGS:"); [print(f"  - {x}") for x in sorted(set(WARNINGS))]
if FAILURES:
    print("FAILURES:"); [print(f"  - {x}") for x in FAILURES]; print(f"CONTRACT FAILED: {len(FAILURES)} blocking finding(s)"); sys.exit(1)
print("CONTRACT PASSED")
