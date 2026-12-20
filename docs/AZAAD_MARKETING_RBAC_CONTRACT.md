# AZAAD Marketing Role and Channel RBAC Contract

## Canonical runtime

Marketing Studio remains the existing `marketing-studio-v4.js` surface under the Admin Posts panel. Its only production API owner is `/api/marketing` through the existing Vercel API gateway. Appwrite remains the identity/session authority and Neon remains the data authority. Do not add a second Marketing controller, API, or schema.

## Role matrix

| Capability | OWNER | ADMIN | MANAGER | MARKETING |
|---|---:|---:|---:|---:|
| Use active social channels in campaigns/posts | Yes | Yes | Yes | Yes |
| Create/manage campaigns | Yes | Yes | Yes | Yes |
| Create/edit/schedule/track marketing posts | Yes | Yes | Yes | Yes |
| Follow up marketing leads | Yes | Yes | Yes | Yes |
| View marketing analytics | Yes | Yes | Yes | Yes |
| Add/edit central social accounts | Yes | Yes | No | No |
| Activate/deactivate central social accounts | Yes | Yes | No | No |
| Archive/restore central social accounts | Yes | Yes | No | No |
| Permanently delete an unused channel | Yes | No | No | No |
| Permanently delete a channel linked to campaign/publication history | No | No | No | No |
| Change global system settings from Marketing Studio | No | No | No | No |

MANAGER retains the pre-existing Marketing Studio workspace and management-approval capability, but does not gain central social-account configuration rights. MARKETING is restricted to the Posts/Marketing Studio navigation surface and does not see unrelated appointment KPIs or global Admin controls.

## Enforcement

- API authentication resolves the active Appwrite session to the canonical `clinic_staff` record. Unknown or inactive staff fail closed.
- `/api/marketing` authorizes only OWNER, ADMIN, MANAGER, and MARKETING for the Marketing workspace.
- Central channel mutations are separately restricted to OWNER and ADMIN; permanent deletion of an unused channel is OWNER-only.
- MARKETING and MANAGER can read only active, non-archived channels. OWNER and ADMIN can inspect the full channel registry.
- Campaign/post creation validates that every selected channel is active. Inactive or archived channels cannot be attached to new work.
- RLS policies repeat the role boundary for authenticated database access; they are not replaced by UI visibility.
- `content_approve` and `content_publish` remain management-only; MARKETING can prepare and schedule but cannot approve/publish its own content.
- No Marketing API action exposes `clinic_system_settings` or global system configuration.

## Channel lifecycle and historical integrity

- Deactivation preserves the channel record and only changes its active state.
- Archiving sets `active=false`, `archived_at`, and `archived_by`; restoring clears the archive metadata and reactivates the channel.
- Permanent deletion is refused while a channel is referenced by `clinic_marketing_campaign_channels` or `clinic_marketing_publications`. PostgreSQL foreign keys and a database trigger both protect the historical links.
- The additive Neon migration must be applied before archive/restore controls become available. Until then the API reports archive as unavailable and keeps the rest of the existing channel reads working.

## Audit

Channel create/update/activation/deactivation/archive/restore/delete, campaign/post changes, lead follow-up, and media uploads write canonical `clinic_audit_events` entries. Do not store social provider secrets or access tokens in browser state or public channel metadata.
