#!/usr/bin/env python3
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
api = (ROOT / "server/api/marketing.js").read_text(encoding="utf-8")
migration = (ROOT / "migrations/20261220_marketing_rbac_channel_lifecycle.sql").read_text(encoding="utf-8")
studio = (ROOT / "marketing-studio-v4.js").read_text(encoding="utf-8")
roles = (ROOT / "azaad-role-experience.js").read_text(encoding="utf-8")
registry = (ROOT / "docs/AZAAD_WORKFLOW_OWNERSHIP_REGISTRY.md").read_text(encoding="utf-8")

checks = {
    "marketing API allowlist excludes unrelated roles": "new Set(['OWNER', 'ADMIN', 'MANAGER', 'MARKETING'])" in api,
    "only OWNER and ADMIN can manage central channels": "new Set(['OWNER', 'ADMIN'])" in api and "requireChannelManager(auth)" in api,
    "channel delete is OWNER-only": "auth.role !== 'OWNER'" in api and "owner_only_channel_delete" in api,
    "linked channels cannot be permanently deleted": "clinic_marketing_campaign_channels where channel_id" in api and "clinic_marketing_publications where channel_id" in api,
    "marketing can only select active channels": "upper(s.role) IN ('MANAGER', 'MARKETING') AND public.clinic_marketing_channels.active = true AND public.clinic_marketing_channels.archived_at IS NULL" in migration,
    "API supports channel archive lifecycle": all(x in api for x in ("archive_channel", "restore_channel", "set_channel_status", "update_channel", "add_channel")),
    "API validates active channels before campaign/post use": "assertActiveChannels(sql, ids)" in api and "channel_inactive_or_unavailable" in api,
    "campaign and post writes are supported": all(x in api for x in ("create_campaign", "update_campaign", "create_post", "update_post", "schedule_post")),
    "lead follow-up and analytics endpoints exist": "type === 'leads'" in api and "type === 'analytics'" in api and "updateLead" in api,
    "marketing cannot access global system settings through this API": "clinic_system_settings" not in api and "system_settings" not in api,
    "database archive metadata is additive": "ADD COLUMN IF NOT EXISTS archived_at" in migration and "ADD COLUMN IF NOT EXISTS archived_by" in migration,
    "campaign-post history links cannot be retargeted": "table_name || '_marketing_no_update'" in migration,
    "database prevents direct deletion of marketing work history": "AS RESTRICTIVE FOR DELETE TO authenticated USING (false)" in migration and "table_name || '_marketing_no_delete'" in migration,
    "historical channel associations cannot be retargeted": "MARKETING_CHANNEL_HISTORY_IMMUTABLE" in migration and "MARKETING_PUBLICATION_HISTORY_IMMUTABLE" in migration,
    "database prevents deletion of channels with historical links": "MARKETING_CHANNEL_HAS_HISTORY" in migration and "clinic_marketing_channels_history_guard" in migration,
    "RLS separates central channel read from mutation": all(x in migration for x in ("clinic_marketing_channels_select", "clinic_marketing_channels_insert", "clinic_marketing_channels_update", "clinic_marketing_channels_delete")),
    "RLS grants marketing work to OWNER ADMIN MANAGER MARKETING": "upper(s.role) IN ('OWNER', 'ADMIN', 'MANAGER', 'MARKETING')" in migration,
    "RLS restricts central channel writes to OWNER ADMIN": "upper(s.role) IN ('OWNER', 'ADMIN')" in migration,
    "role permissions reserve social media and approval for management": "WHEN action_key = 'social_media'" in migration and "THEN role IN ('OWNER', 'ADMIN')" in migration,
    "role contract is documented": (ROOT / 'docs/AZAAD_MARKETING_RBAC_CONTRACT.md').is_file(),
    "new workflow is registered in canonical ownership map": "azaad-marketing-rbac-gate.yml" in registry,
    "marketing studio consumes server capabilities": "get('capabilities')" in studio and "state.capabilities.channels" in studio,
    "campaign management is available in the studio UI": "data-m4-campaign-edit" in studio,\n    "central account URL edits are available only in manager UI": "account_url:url" in studio,\n    "marketing studio hides channel management without capability": "canManage?'<div class=\"m4-actions\"" in studio,
    "management approval remains separate from marketing publishing": "WHEN action_key IN ('content_approve', 'content_publish')" in migration and "THEN role IN ('OWNER', 'ADMIN', 'MANAGER')" in migration,
    "marketing role receives only the Posts workspace": "MARKETING:['posts']" in roles,
    "marketing role does not see global admin KPIs": "stats.hidden = marketingOnly" in roles,
}

for name, ok in checks.items():
    print(f"{'PASS' if ok else 'FAIL'} | {name}")
failed = [name for name, ok in checks.items() if not ok]
if failed:
    raise SystemExit("Marketing RBAC contract failed: " + ", ".join(failed))
print(f"PASS | {len(checks)} Marketing RBAC contract checks")
