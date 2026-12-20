-- AZAAD Marketing RBAC and social-channel lifecycle.
-- Additive, idempotent schema change. Apply to a controlled Neon branch first.
-- MARKETING may use active channels and manage marketing work; only OWNER/ADMIN
-- may mutate central channel configuration. Historical channel links are retained.

ALTER TABLE public.clinic_marketing_channels
  ADD COLUMN IF NOT EXISTS archived_at timestamptz,
  ADD COLUMN IF NOT EXISTS archived_by uuid REFERENCES public.clinic_staff(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS clinic_marketing_channels_active_archive_idx
  ON public.clinic_marketing_channels (active, archived_at, display_name_en);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'clinic_marketing_channels_archive_inactive_check'
      AND conrelid = 'public.clinic_marketing_channels'::regclass
  ) THEN
    ALTER TABLE public.clinic_marketing_channels
      ADD CONSTRAINT clinic_marketing_channels_archive_inactive_check
      CHECK (archived_at IS NULL OR active = false);
  END IF;
END $$;

CREATE OR REPLACE FUNCTION private.guard_marketing_channel_hard_delete()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'pg_catalog', 'public'
AS $function$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.clinic_marketing_campaign_channels WHERE channel_id = OLD.id
  ) OR EXISTS (
    SELECT 1 FROM public.clinic_marketing_publications WHERE channel_id = OLD.id
  ) THEN
    RAISE EXCEPTION USING
      ERRCODE = '23503',
      MESSAGE = 'MARKETING_CHANNEL_HAS_HISTORY: archive the channel instead of deleting it';
  END IF;
  RETURN OLD;
END;
$function$;

DROP TRIGGER IF EXISTS clinic_marketing_channels_history_guard ON public.clinic_marketing_channels;
CREATE TRIGGER clinic_marketing_channels_history_guard
  BEFORE DELETE ON public.clinic_marketing_channels
  FOR EACH ROW EXECUTE FUNCTION private.guard_marketing_channel_hard_delete();

-- Retire broad legacy policies before creating least-privilege role boundaries.
DROP POLICY IF EXISTS clinic_marketing_channels_staff ON public.clinic_marketing_channels;
DROP POLICY IF EXISTS clinic_marketing_channels_select ON public.clinic_marketing_channels;
DROP POLICY IF EXISTS clinic_marketing_channels_insert ON public.clinic_marketing_channels;
DROP POLICY IF EXISTS clinic_marketing_channels_update ON public.clinic_marketing_channels;
DROP POLICY IF EXISTS clinic_marketing_channels_delete ON public.clinic_marketing_channels;

CREATE POLICY clinic_marketing_channels_select
ON public.clinic_marketing_channels FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.clinic_staff s
    WHERE s.auth_user_id = (SELECT auth.uid())
      AND s.active = true AND s.account_status = 'active'
      AND (
        upper(s.role) IN ('OWNER', 'ADMIN')
        OR (upper(s.role) IN ('MANAGER', 'MARKETING') AND public.clinic_marketing_channels.active = true AND public.clinic_marketing_channels.archived_at IS NULL)
      )
  )
);
CREATE POLICY clinic_marketing_channels_insert
ON public.clinic_marketing_channels FOR INSERT TO authenticated
WITH CHECK (
  EXISTS (SELECT 1 FROM public.clinic_staff s
    WHERE s.auth_user_id = (SELECT auth.uid()) AND s.active = true
      AND s.account_status = 'active' AND upper(s.role) IN ('OWNER', 'ADMIN'))
);
CREATE POLICY clinic_marketing_channels_update
ON public.clinic_marketing_channels FOR UPDATE TO authenticated
USING (
  EXISTS (SELECT 1 FROM public.clinic_staff s
    WHERE s.auth_user_id = (SELECT auth.uid()) AND s.active = true
      AND s.account_status = 'active' AND upper(s.role) IN ('OWNER', 'ADMIN'))
)
WITH CHECK (
  EXISTS (SELECT 1 FROM public.clinic_staff s
    WHERE s.auth_user_id = (SELECT auth.uid()) AND s.active = true
      AND s.account_status = 'active' AND upper(s.role) IN ('OWNER', 'ADMIN'))
);
CREATE POLICY clinic_marketing_channels_delete
ON public.clinic_marketing_channels FOR DELETE TO authenticated
USING (
  EXISTS (SELECT 1 FROM public.clinic_staff s
    WHERE s.auth_user_id = (SELECT auth.uid()) AND s.active = true
      AND s.account_status = 'active' AND upper(s.role) = 'OWNER')
);

DROP POLICY IF EXISTS clinic_marketing_campaigns_staff ON public.clinic_marketing_campaigns;
DROP POLICY IF EXISTS clinic_marketing_campaigns_marketing_roles ON public.clinic_marketing_campaigns;
CREATE POLICY clinic_marketing_campaigns_marketing_roles
ON public.clinic_marketing_campaigns FOR ALL TO authenticated
USING (
  EXISTS (SELECT 1 FROM public.clinic_staff s
    WHERE s.auth_user_id = (SELECT auth.uid()) AND s.active = true
      AND s.account_status = 'active' AND upper(s.role) IN ('OWNER', 'ADMIN', 'MANAGER', 'MARKETING'))
)
WITH CHECK (
  EXISTS (SELECT 1 FROM public.clinic_staff s
    WHERE s.auth_user_id = (SELECT auth.uid()) AND s.active = true
      AND s.account_status = 'active' AND upper(s.role) IN ('OWNER', 'ADMIN', 'MANAGER', 'MARKETING'))
);

DROP POLICY IF EXISTS clinic_marketing_campaign_channels_staff ON public.clinic_marketing_campaign_channels;
DROP POLICY IF EXISTS clinic_marketing_campaign_channels_marketing_roles ON public.clinic_marketing_campaign_channels;
CREATE POLICY clinic_marketing_campaign_channels_marketing_roles
ON public.clinic_marketing_campaign_channels FOR ALL TO authenticated
USING (
  EXISTS (SELECT 1 FROM public.clinic_staff s
    WHERE s.auth_user_id = (SELECT auth.uid()) AND s.active = true
      AND s.account_status = 'active' AND upper(s.role) IN ('OWNER', 'ADMIN', 'MANAGER', 'MARKETING'))
)
WITH CHECK (
  EXISTS (SELECT 1 FROM public.clinic_staff s
    WHERE s.auth_user_id = (SELECT auth.uid()) AND s.active = true
      AND s.account_status = 'active' AND upper(s.role) IN ('OWNER', 'ADMIN', 'MANAGER', 'MARKETING'))
);

DROP POLICY IF EXISTS clinic_marketing_campaign_posts_staff ON public.clinic_marketing_campaign_posts;
DROP POLICY IF EXISTS clinic_marketing_campaign_posts_marketing_roles ON public.clinic_marketing_campaign_posts;
CREATE POLICY clinic_marketing_campaign_posts_marketing_roles
ON public.clinic_marketing_campaign_posts FOR ALL TO authenticated
USING (
  EXISTS (SELECT 1 FROM public.clinic_staff s
    WHERE s.auth_user_id = (SELECT auth.uid()) AND s.active = true
      AND s.account_status = 'active' AND upper(s.role) IN ('OWNER', 'ADMIN', 'MANAGER', 'MARKETING'))
)
WITH CHECK (
  EXISTS (SELECT 1 FROM public.clinic_staff s
    WHERE s.auth_user_id = (SELECT auth.uid()) AND s.active = true
      AND s.account_status = 'active' AND upper(s.role) IN ('OWNER', 'ADMIN', 'MANAGER', 'MARKETING'))
);

DROP POLICY IF EXISTS marketing_posts_management_insert ON public.clinic_marketing_posts;
DROP POLICY IF EXISTS marketing_posts_management_update ON public.clinic_marketing_posts;
DROP POLICY IF EXISTS marketing_posts_staff_select ON public.clinic_marketing_posts;
DROP POLICY IF EXISTS clinic_marketing_posts_marketing_roles ON public.clinic_marketing_posts;
CREATE POLICY clinic_marketing_posts_marketing_roles
ON public.clinic_marketing_posts FOR ALL TO authenticated
USING (
  EXISTS (SELECT 1 FROM public.clinic_staff s
    WHERE s.auth_user_id = (SELECT auth.uid()) AND s.active = true
      AND s.account_status = 'active' AND upper(s.role) IN ('OWNER', 'ADMIN', 'MANAGER', 'MARKETING'))
)
WITH CHECK (
  EXISTS (SELECT 1 FROM public.clinic_staff s
    WHERE s.auth_user_id = (SELECT auth.uid()) AND s.active = true
      AND s.account_status = 'active' AND upper(s.role) IN ('OWNER', 'ADMIN', 'MANAGER', 'MARKETING'))
);

DROP POLICY IF EXISTS clinic_marketing_publications_staff ON public.clinic_marketing_publications;
DROP POLICY IF EXISTS clinic_marketing_publications_marketing_roles ON public.clinic_marketing_publications;
CREATE POLICY clinic_marketing_publications_marketing_roles
ON public.clinic_marketing_publications FOR ALL TO authenticated
USING (
  EXISTS (SELECT 1 FROM public.clinic_staff s
    WHERE s.auth_user_id = (SELECT auth.uid()) AND s.active = true
      AND s.account_status = 'active' AND upper(s.role) IN ('OWNER', 'ADMIN', 'MANAGER', 'MARKETING'))
)
WITH CHECK (
  EXISTS (SELECT 1 FROM public.clinic_staff s
    WHERE s.auth_user_id = (SELECT auth.uid()) AND s.active = true
      AND s.account_status = 'active' AND upper(s.role) IN ('OWNER', 'ADMIN', 'MANAGER', 'MARKETING'))
);

DROP POLICY IF EXISTS clinic_leads_permission ON public.clinic_marketing_leads;
DROP POLICY IF EXISTS clinic_marketing_leads_marketing_roles ON public.clinic_marketing_leads;
CREATE POLICY clinic_marketing_leads_marketing_roles
ON public.clinic_marketing_leads FOR ALL TO authenticated
USING (
  EXISTS (SELECT 1 FROM public.clinic_staff s
    WHERE s.auth_user_id = (SELECT auth.uid()) AND s.active = true
      AND s.account_status = 'active' AND upper(s.role) IN ('OWNER', 'ADMIN', 'MANAGER', 'MARKETING'))
)
WITH CHECK (
  EXISTS (SELECT 1 FROM public.clinic_staff s
    WHERE s.auth_user_id = (SELECT auth.uid()) AND s.active = true
      AND s.account_status = 'active' AND upper(s.role) IN ('OWNER', 'ADMIN', 'MANAGER', 'MARKETING'))
);

-- A historical channel association is an immutable identity. Operational status and
-- publication metadata may change, but a campaign/publication cannot be retargeted
-- to a different channel to evade the delete guard.
CREATE OR REPLACE FUNCTION private.guard_marketing_campaign_channel_link_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'pg_catalog', 'public'
AS $function$
BEGIN
  IF NEW.channel_id IS DISTINCT FROM OLD.channel_id
     OR NEW.campaign_id IS DISTINCT FROM OLD.campaign_id THEN
    RAISE EXCEPTION USING
      ERRCODE = '23514',
      MESSAGE = 'MARKETING_CHANNEL_HISTORY_IMMUTABLE: channel/campaign link cannot be changed';
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS clinic_marketing_campaign_channel_link_guard
  ON public.clinic_marketing_campaign_channels;
CREATE TRIGGER clinic_marketing_campaign_channel_link_guard
  BEFORE UPDATE OF channel_id, campaign_id
  ON public.clinic_marketing_campaign_channels
  FOR EACH ROW EXECUTE FUNCTION private.guard_marketing_campaign_channel_link_update();

CREATE OR REPLACE FUNCTION private.guard_marketing_publication_channel_link_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'pg_catalog', 'public'
AS $function$
BEGIN
  IF NEW.channel_id IS DISTINCT FROM OLD.channel_id
     OR NEW.post_id IS DISTINCT FROM OLD.post_id
     OR NEW.campaign_id IS DISTINCT FROM OLD.campaign_id THEN
    RAISE EXCEPTION USING
      ERRCODE = '23514',
      MESSAGE = 'MARKETING_PUBLICATION_HISTORY_IMMUTABLE: publication link cannot be changed';
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS clinic_marketing_publication_channel_link_guard
  ON public.clinic_marketing_publications;
CREATE TRIGGER clinic_marketing_publication_channel_link_guard
  BEFORE UPDATE OF channel_id, post_id, campaign_id
  ON public.clinic_marketing_publications
  FOR EACH ROW EXECUTE FUNCTION private.guard_marketing_publication_channel_link_update();

-- Preserve historical marketing records: authenticated staff may read/create/update,
-- but the API and database do not expose permanent deletion for marketing work items.
DO $$
DECLARE
  table_name text;
  policy_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'clinic_marketing_campaigns',
    'clinic_marketing_campaign_channels',
    'clinic_marketing_campaign_posts',
    'clinic_marketing_posts',
    'clinic_marketing_publications',
    'clinic_marketing_leads'
  ] LOOP
    policy_name := table_name || '_marketing_no_delete';
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', policy_name, table_name);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I AS RESTRICTIVE FOR DELETE TO authenticated USING (false)',
      policy_name, table_name
    );
    IF table_name = 'clinic_marketing_campaign_posts' THEN
      policy_name := table_name || '_marketing_no_update';
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', policy_name, table_name);
      EXECUTE format(
        'CREATE POLICY %I ON public.%I AS RESTRICTIVE FOR UPDATE TO authenticated USING (false) WITH CHECK (false)',
        policy_name, table_name
      );
    END IF;
  END LOOP;
END $$;

-- Keep the central role-permission catalogue aligned with the server policy.
UPDATE public.clinic_role_permissions
SET allowed = CASE
  WHEN action_key IN ('marketing', 'marketing_analytics', 'campaign', 'campaigns', 'lead', 'content_create', 'content_review')
    THEN role IN ('OWNER', 'ADMIN', 'MANAGER', 'MARKETING')
  WHEN action_key = 'social_media'
    THEN role IN ('OWNER', 'ADMIN')
  WHEN action_key IN ('content_approve', 'content_publish')
    THEN role IN ('OWNER', 'ADMIN', 'MANAGER')
  ELSE allowed
END
WHERE action_key IN ('marketing', 'marketing_analytics', 'campaign', 'campaigns', 'lead',
                     'content_create', 'content_review', 'social_media', 'content_approve', 'content_publish');
