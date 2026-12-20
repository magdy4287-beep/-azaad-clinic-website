import { neon } from '@neondatabase/serverless';

const COOKIE = 'azaad_admin_appwrite_session';
const MARKETING_ROLES = new Set(['OWNER', 'ADMIN', 'MANAGER', 'MARKETING']);
const CHANNEL_MANAGERS = new Set(['OWNER', 'ADMIN']);
const MAX_MEDIA = 50 * 1024 * 1024;
const LEAD_STATUSES = new Set(['new', 'contacted', 'qualified', 'booked', 'converted', 'lost', 'do_not_contact']);
const CAMPAIGN_STATUSES = new Set(['draft', 'planned', 'active', 'paused', 'completed', 'archived']);

function json(res, body, status = 200) {
  res.status(status);
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  return res.json(body);
}
function header(req, name) {
  const h = req?.headers;
  if (typeof h?.get === 'function') return String(h.get(name) || '');
  const key = String(name).toLowerCase();
  for (const [nameKey, value] of Object.entries(h || {})) {
    if (String(nameKey).toLowerCase() === key) return Array.isArray(value) ? String(value[0] || '') : String(value || '');
  }
  return '';
}
function cookie(req) {
  const match = header(req, 'cookie').match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : '';
}
async function body(req) {
  if (typeof req?.json === 'function') {
    const value = await req.json();
    return value && typeof value === 'object' ? value : {};
  }
  if (req?.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) return req.body;
  if (typeof req?.body === 'string') {
    try { return JSON.parse(req.body); } catch {}
  }
  return {};
}
async function rawBody(req) {
  if (Buffer.isBuffer(req?.body)) return req.body;
  if (req?.body instanceof Uint8Array) return Buffer.from(req.body);
  if (typeof req?.body === 'string') return Buffer.from(req.body, 'binary');
  const chunks = [];
  for await (const chunk of req) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  return Buffer.concat(chunks);
}
async function identity(req, sql) {
  const endpoint = String(process.env.APPWRITE_ENDPOINT || '').replace(/\/$/, '');
  const project = String(process.env.APPWRITE_PROJECT_ID || '').trim();
  const secret = cookie(req);
  if (!endpoint || !project || !secret) return null;
  const sessionCookie = `a_session_${project}=${secret}; a_session_${project}_legacy=${secret}`;
  const response = await fetch(`${endpoint}/account`, {
    headers: { 'X-Appwrite-Project': project, accept: 'application/json', Cookie: sessionCookie },
  });
  if (!response.ok) return null;
  const user = await response.json();
  const rows = await sql`select id, auth_user_id, full_name, username, email, phone, role, active, account_status
    from public.clinic_staff
    where auth_user_id = ${user.$id} and active = true and account_status = 'active' limit 1`;
  const staff = rows[0];
  if (!staff) return null;
  return { user, staff, role: String(staff.role || '').toUpperCase() };
}
async function appwrite(path, options = {}) {
  const endpoint = String(process.env.APPWRITE_ENDPOINT || '').replace(/\/$/, '');
  const project = String(process.env.APPWRITE_PROJECT_ID || '').trim();
  const key = String(process.env.APPWRITE_API_KEY || '').trim();
  if (!endpoint || !project || !key) throw new Error('APPWRITE_RUNTIME_NOT_CONFIGURED');
  return fetch(`${endpoint}${path}`, {
    ...options,
    headers: { 'X-Appwrite-Project': project, 'X-Appwrite-Key': key, accept: 'application/json', ...(options.headers || {}) },
  });
}
async function bucketId() {
  const configured = String(process.env.AZAAD_APPWRITE_MEDIA_BUCKET_ID || '').trim();
  if (configured) return configured;
  const response = await appwrite('/storage/buckets?limit=100');
  if (!response.ok) throw new Error(`APPWRITE_STORAGE_BUCKETS_${response.status}`);
  const data = await response.json();
  const bucket = (data.buckets || []).find(value => value.enabled !== false);
  if (!bucket?.$id) throw new Error('APPWRITE_STORAGE_BUCKET_NOT_FOUND');
  return bucket.$id;
}
function queryType(req) {
  const fromHeader = header(req, 'x-azaad-query').trim().toLowerCase();
  if (fromHeader) return fromHeader;
  try { return new URL(String(req.url || '/'), 'http://localhost').searchParams.get('type') || 'channels'; }
  catch { return 'channels'; }
}
function queryParam(req, key) {
  try { return new URL(String(req.url || '/'), 'http://localhost').searchParams.get(key) || ''; }
  catch { return ''; }
}
function validUuid(value) { return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(value || '')); }
function channelIds(input) {
  if (input === undefined || input === null) return [];
  if (!Array.isArray(input) || input.length > 20 || input.some(value => !validUuid(value))) return null;
  return [...new Set(input.map(String))];
}
function requireChannelManager(auth) { return CHANNEL_MANAGERS.has(auth.role); }
async function audit(sql, auth, action, entityType, entityId, details = {}) {
  await sql`insert into public.clinic_audit_events
    (actor_user_id, actor_staff_id, actor_role, action, entity_type, entity_id, details)
    values (${auth.user.$id}, ${auth.staff.id}, ${auth.role}, ${action}, ${entityType}, ${entityId || null}, ${JSON.stringify(details)}::jsonb)`;
}
async function assertActiveChannels(sql, ids) {
  if (!ids.length) return true;
  const ready = await channelSchemaReady(sql);
  const rows = ready
    ? await sql`select id from public.clinic_marketing_channels
        where id = any(${ids}::uuid[]) and active = true and archived_at is null`
    : await sql`select id from public.clinic_marketing_channels
        where id = any(${ids}::uuid[]) and active = true`;
  return rows.length === ids.length;
}
async function channelSchemaReady(sql) {
  const rows = await sql`select exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'clinic_marketing_channels' and column_name = 'archived_at'
  ) as ready`;
  return rows[0]?.ready === true;
}
async function handleMedia(req, res) {
  const id = String(queryParam(req, 'file')).trim();
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,64}$/.test(id)) return json(res, { error: 'file_required' }, 400);
  const bucket = await bucketId();
  const response = await appwrite(`/storage/buckets/${encodeURIComponent(bucket)}/files/${encodeURIComponent(id)}/view`);
  if (!response.ok) return json(res, { error: 'media_unavailable' }, response.status);
  res.status(response.status);
  res.setHeader('cache-control', 'private, max-age=300');
  res.setHeader('content-type', response.headers.get('content-type') || 'application/octet-stream');
  return res.send(Buffer.from(await response.arrayBuffer()));
}
async function uploadMedia(req, res, sql, auth) {
  const length = Number(header(req, 'content-length') || 0);
  if (length > MAX_MEDIA) return json(res, { error: 'file_too_large' }, 413);
  const data = await rawBody(req);
  if (!data.length || data.length > MAX_MEDIA) return json(res, { error: 'invalid_file_size' }, 413);
  const contentType = (header(req, 'content-type') || 'application/octet-stream').split(';')[0].trim();
  if (!/^(image|video)\//.test(contentType)) return json(res, { error: 'unsupported_media_type' }, 415);
  const rawName = decodeURIComponent(header(req, 'x-file-name') || 'upload');
  const name = rawName.toLowerCase().replace(/[^a-z0-9._-]/g, '-').slice(-120) || 'upload';
  const fileId = `m-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  const form = new FormData();
  form.append('file', new Blob([data], { type: contentType }), name);
  form.append('fileId', fileId);
  const bucket = await bucketId();
  const response = await appwrite(`/storage/buckets/${encodeURIComponent(bucket)}/files`, { method: 'POST', body: form });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) return json(res, { error: 'media_upload_failed' }, 503);
  const storedId = result.$id || fileId;
  await audit(sql, auth, 'MARKETING_MEDIA_UPLOADED', 'clinic_media_uploads', null, { file_id: storedId, content_type: contentType, bytes: data.length });
  return json(res, { fileId: storedId, mediaUrl: `/api/marketing?type=media&file=${encodeURIComponent(storedId)}`, mediaType: contentType.startsWith('video/') ? 'video' : 'image' }, 201);
}
async function getData(req, res, sql, auth, type) {
  if (type === 'capabilities') {
    return json(res, { role: auth.role, capabilities: {
      channels: { view: true, manage: requireChannelManager(auth), deleteUnused: auth.role === 'OWNER' },
      campaigns: { manage: true }, posts: { manage: true, schedule: true },
      leads: { view: true, manage: true }, analytics: { view: true }, globalSettings: false,
    }});
  }
  if (type === 'channels') {
    const ready = await channelSchemaReady(sql);
    const rows = requireChannelManager(auth)
      ? await sql`select * from public.clinic_marketing_channels order by active desc, display_name_en`
      : ready
        ? await sql`select * from public.clinic_marketing_channels where active = true and archived_at is null order by is_builtin desc, display_name_en`
        : await sql`select * from public.clinic_marketing_channels where active = true order by is_builtin desc, display_name_en`;
    return json(res, { channels: rows, archiveAvailable: ready });
  }
  if (type === 'campaigns') {
    const rows = await sql`select * from public.clinic_marketing_campaigns order by created_at desc limit 100`;
    return json(res, { campaigns: rows });
  }
  if (type === 'posts') {
    const rows = await sql`select * from public.clinic_marketing_posts order by created_at desc limit 100`;
    return json(res, { posts: rows });
  }
  if (type === 'leads') {
    const rows = await sql`select id, full_name, phone, email, source, status, first_contact_at, converted_at, assigned_staff_id, notes, created_at, updated_at
      from public.clinic_marketing_leads order by created_at desc limit 100`;
    return json(res, { leads: rows });
  }
  if (type === 'analytics') {
    const [funnel, sources, campaigns, posts] = await Promise.all([
      sql`select * from public.clinic_marketing_funnel`,
      sql`select * from public.clinic_marketing_source_performance order by leads desc`,
      sql`select status, count(*)::int as count from public.clinic_marketing_campaigns group by status`,
      sql`select status, count(*)::int as count from public.clinic_marketing_posts group by status`,
    ]);
    return json(res, { funnel: funnel[0] || null, sources, campaigns, posts });
  }
  if (type === 'media') return handleMedia(req, res);
  return json(res, { error: 'unsupported_resource' }, 400);
}
async function createPost(req, res, sql, auth, input) {
  const title = String(input.title || '').trim().slice(0, 200);
  const content = String(input.content || '').trim().slice(0, 20000);
  if (!title && !content) return json(res, { error: 'content_required' }, 400);
  const ids = channelIds(input.channel_ids);
  if (ids === null) return json(res, { error: 'invalid_channel_ids' }, 400);
  if (!(await assertActiveChannels(sql, ids))) return json(res, { error: 'channel_inactive_or_unavailable' }, 409);
  const status = String(input.status || '').toUpperCase() === 'READY' ? 'ready' : 'draft';
  const mediaUrl = String(input.media_url || '').trim().slice(0, 1000) || null;
  const mediaType = String(input.media_type || 'none').slice(0, 20);
  const rows = await sql`insert into public.clinic_marketing_posts
    (title, content, media_url, media_type, platform, status, ai_caption, created_by)
    values (${title}, ${content}, ${mediaUrl}, ${mediaType}, 'multi', ${status}, ${content}, ${auth.staff.id})
    returning id, title, content, media_url, media_type, platform, status, created_at`;
  const post = rows[0];
  if (status === 'ready') {
    for (const channelId of ids) {
      await sql`insert into public.clinic_marketing_publications(post_id, channel_id, status, created_by)
        values (${post.id}, ${channelId}, 'ready', ${auth.staff.id})
        on conflict (post_id, channel_id, campaign_id) do update set status = 'ready', updated_at = now()`;
    }
  }
  await audit(sql, auth, 'MARKETING_POST_CREATED', 'clinic_marketing_posts', post.id, { status, channel_count: ids.length });
  return json(res, { post }, 201);
}
async function createCampaign(res, sql, auth, input) {
  const name = String(input.name || '').trim().slice(0, 200);
  if (!name) return json(res, { error: 'name_required' }, 400);
  const ids = channelIds(input.channel_ids);
  if (ids === null) return json(res, { error: 'invalid_channel_ids' }, 400);
  if (!(await assertActiveChannels(sql, ids))) return json(res, { error: 'channel_inactive_or_unavailable' }, 409);
  const objective = String(input.objective || 'awareness').slice(0, 40);
  const rows = await sql`insert into public.clinic_marketing_campaigns
    (name, objective, status, start_at, end_at, budget, budget_currency, created_by)
    values (${name}, ${objective}, 'draft', ${input.start_at || null}, ${input.end_at || null}, ${input.budget || null}, 'EGP', ${auth.staff.id})
    returning *`;
  const campaign = rows[0];
  for (const channelId of ids) {
    await sql`insert into public.clinic_marketing_campaign_channels(campaign_id, channel_id, status)
      values (${campaign.id}, ${channelId}, 'planned') on conflict (campaign_id, channel_id) do nothing`;
  }
  await audit(sql, auth, 'MARKETING_CAMPAIGN_CREATED', 'clinic_marketing_campaigns', campaign.id, { channel_count: ids.length });
  return json(res, { campaign }, 201);
}
async function updatePost(res, sql, auth, input, scheduleOnly = false) {
  const id = String(input.id || '').trim();
  if (!validUuid(id)) return json(res, { error: 'post_id_required' }, 400);
  const scheduledAt = input.scheduled_at ? new Date(input.scheduled_at) : null;
  if (scheduleOnly && (!scheduledAt || Number.isNaN(scheduledAt.getTime()) || scheduledAt.getTime() <= Date.now())) {
    return json(res, { error: 'future_schedule_required' }, 400);
  }
  const title = input.title === undefined ? null : String(input.title || '').trim().slice(0, 200);
  const content = input.content === undefined ? null : String(input.content || '').trim().slice(0, 20000);
  const rows = scheduleOnly
    ? await sql`update public.clinic_marketing_posts set scheduled_at = ${scheduledAt.toISOString()}, status = 'scheduled', updated_at = now()
        where id = ${id} returning id, title, status, scheduled_at, updated_at`
    : await sql`update public.clinic_marketing_posts set
        title = coalesce(${title}, title), content = coalesce(${content}, content),
        ai_caption = coalesce(${content}, ai_caption), updated_at = now()
        where id = ${id} returning id, title, content, status, scheduled_at, updated_at`;
  if (!rows[0]) return json(res, { error: 'post_not_found' }, 404);
  await audit(sql, auth, scheduleOnly ? 'MARKETING_POST_SCHEDULED' : 'MARKETING_POST_UPDATED', 'clinic_marketing_posts', id,
    scheduleOnly ? { scheduled_at: scheduledAt.toISOString() } : { fields: Object.keys(input).filter(key => ['title', 'content'].includes(key)) });
  return json(res, { post: rows[0] });
}
async function updateCampaign(res, sql, auth, input) {
  const id = String(input.id || '').trim();
  if (!validUuid(id)) return json(res, { error: 'campaign_id_required' }, 400);
  const name = input.name === undefined ? null : String(input.name || '').trim().slice(0, 200);
  if (input.status !== undefined && !CAMPAIGN_STATUSES.has(String(input.status).toLowerCase())) return json(res, { error: 'invalid_campaign_status' }, 400);
  const status = input.status === undefined ? null : String(input.status).toLowerCase();
  const rows = await sql`update public.clinic_marketing_campaigns set
    name = coalesce(${name}, name), objective = coalesce(${input.objective === undefined ? null : String(input.objective).slice(0, 40)}, objective),
    status = coalesce(${status}, status), start_at = coalesce(${input.start_at || null}, start_at),
    end_at = coalesce(${input.end_at || null}, end_at), updated_at = now()
    where id = ${id} returning id, name, objective, status, start_at, end_at, updated_at`;
  if (!rows[0]) return json(res, { error: 'campaign_not_found' }, 404);
  await audit(sql, auth, 'MARKETING_CAMPAIGN_UPDATED', 'clinic_marketing_campaigns', id, { fields: Object.keys(input) });
  return json(res, { campaign: rows[0] });
}
async function updateLead(res, sql, auth, input) {
  const id = String(input.id || '').trim();
  if (!validUuid(id)) return json(res, { error: 'lead_id_required' }, 400);
  const status = input.status === undefined ? null : String(input.status).toLowerCase();
  if (status && !LEAD_STATUSES.has(status)) return json(res, { error: 'invalid_lead_status' }, 400);
  const notes = input.notes === undefined ? null : String(input.notes || '').trim().slice(0, 4000);
  const rows = await sql`update public.clinic_marketing_leads set
    status = coalesce(${status}, status), notes = coalesce(${notes}, notes),
    first_contact_at = case when ${status} = 'contacted' and first_contact_at is null then now() else first_contact_at end,
    converted_at = case when ${status} = 'converted' and converted_at is null then now() else converted_at end,
    updated_at = now()
    where id = ${id} returning id, full_name, phone, email, source, status, first_contact_at, converted_at, notes, updated_at`;
  if (!rows[0]) return json(res, { error: 'lead_not_found' }, 404);
  await audit(sql, auth, 'MARKETING_LEAD_UPDATED', 'clinic_marketing_leads', id, { status });
  return json(res, { lead: rows[0] });
}
async function manageChannel(res, sql, auth, action, input) {
  if (!requireChannelManager(auth)) return json(res, { error: 'channel_management_forbidden' }, 403);
  const id = String(input.id || '').trim();
  if (action !== 'add_channel' && !validUuid(id)) return json(res, { error: 'channel_id_required' }, 400);
  if (action === 'add_channel') {
    const platform = String(input.platform_key || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 50);
    const ar = String(input.display_name_ar || '').trim().slice(0, 100);
    const en = String(input.display_name_en || '').trim().slice(0, 100);
    if (!platform || !en) return json(res, { error: 'channel_required' }, 400);
    const rows = await sql`insert into public.clinic_marketing_channels
      (platform_key, display_name_ar, display_name_en, icon, account_url, active, is_builtin, created_by)
      values (${platform}, ${ar || en}, ${en}, ${String(input.icon || '🌐').slice(0, 8)}, ${String(input.account_url || '').trim().slice(0, 500) || null}, true, false, ${auth.staff.id})
      on conflict (platform_key) do nothing returning *`;
    if (!rows[0]) return json(res, { error: 'channel_already_exists' }, 409);
    await audit(sql, auth, 'MARKETING_CHANNEL_CREATED', 'clinic_marketing_channels', rows[0].id, { platform_key: platform });
    return json(res, { channel: rows[0] }, 201);
  }
  if (action === 'delete_channel') {
    if (auth.role !== 'OWNER') return json(res, { error: 'owner_only_channel_delete' }, 403);
    const used = await sql`select
      exists(select 1 from public.clinic_marketing_campaign_channels where channel_id = ${id}) or
      exists(select 1 from public.clinic_marketing_publications where channel_id = ${id}) as linked`;
    if (used[0]?.linked) return json(res, { error: 'channel_in_use_archive_instead' }, 409);
    const deleted = await sql`delete from public.clinic_marketing_channels where id = ${id} returning id, platform_key`;
    if (!deleted[0]) return json(res, { error: 'channel_not_found' }, 404);
    await audit(sql, auth, 'MARKETING_CHANNEL_DELETED', 'clinic_marketing_channels', id, { platform_key: deleted[0].platform_key });
    return json(res, { ok: true });
  }
  if (action === 'update_channel') {
    const ar = input.display_name_ar === undefined ? null : String(input.display_name_ar || '').trim().slice(0, 100);
    const en = input.display_name_en === undefined ? null : String(input.display_name_en || '').trim().slice(0, 100);
    const accountUrl = input.account_url === undefined ? null : String(input.account_url || '').trim().slice(0, 500);
    if (accountUrl) {
      try { const url = new URL(accountUrl); if (!['https:', 'http:'].includes(url.protocol)) throw new Error(); }
      catch { return json(res, { error: 'invalid_account_url' }, 400); }
    }
    const rows = await sql`update public.clinic_marketing_channels set
      display_name_ar = coalesce(${ar}, display_name_ar), display_name_en = coalesce(${en}, display_name_en),
      account_url = case when ${input.account_url === undefined} then account_url else ${accountUrl || null} end,
      icon = coalesce(${input.icon === undefined ? null : String(input.icon).slice(0, 8)}, icon), updated_at = now()
      where id = ${id} returning *`;
    if (!rows[0]) return json(res, { error: 'channel_not_found' }, 404);
    await audit(sql, auth, 'MARKETING_CHANNEL_UPDATED', 'clinic_marketing_channels', id, { fields: Object.keys(input) });
    return json(res, { channel: rows[0] });
  }
  if (action === 'set_channel_status') {
    if (typeof input.active !== 'boolean') return json(res, { error: 'active_boolean_required' }, 400);
    const ready = await channelSchemaReady(sql);
    const rows = ready
      ? await sql`update public.clinic_marketing_channels set active = ${input.active}, updated_at = now()
          where id = ${id} and archived_at is null returning *`
      : await sql`update public.clinic_marketing_channels set active = ${input.active}, updated_at = now()
          where id = ${id} returning *`;
    if (!rows[0]) return json(res, { error: 'channel_not_found_or_archived' }, 404);
    await audit(sql, auth, input.active ? 'MARKETING_CHANNEL_ACTIVATED' : 'MARKETING_CHANNEL_DEACTIVATED', 'clinic_marketing_channels', id);
    return json(res, { channel: rows[0] });
  }
  if (action === 'archive_channel') {
    const ready = await channelSchemaReady(sql);
    if (!ready) return json(res, { error: 'channel_archive_migration_required' }, 503);
    const rows = await sql`update public.clinic_marketing_channels
      set active = false, archived_at = coalesce(archived_at, now()), archived_by = coalesce(archived_by, ${auth.staff.id}), updated_at = now()
      where id = ${id} returning *`;
    if (!rows[0]) return json(res, { error: 'channel_not_found' }, 404);
    await audit(sql, auth, 'MARKETING_CHANNEL_ARCHIVED', 'clinic_marketing_channels', id);
    return json(res, { channel: rows[0] });
  }
  if (action === 'restore_channel') {
    const ready = await channelSchemaReady(sql);
    if (!ready) return json(res, { error: 'channel_archive_migration_required' }, 503);
    const rows = await sql`update public.clinic_marketing_channels
      set active = true, archived_at = null, archived_by = null, updated_at = now()
      where id = ${id} returning *`;
    if (!rows[0]) return json(res, { error: 'channel_not_found' }, 404);
    await audit(sql, auth, 'MARKETING_CHANNEL_RESTORED', 'clinic_marketing_channels', id);
    return json(res, { channel: rows[0] });
  }
  return json(res, { error: 'unsupported_action' }, 400);
}
export default async function handler(req, res) {
  try {
    const databaseUrl = String(process.env.DATABASE_URL || '').trim();
    if (!databaseUrl) return json(res, { error: 'database_not_configured' }, 503);
    const sql = neon(databaseUrl);
    const auth = await identity(req, sql);
    if (!auth) return json(res, { error: 'authentication_required' }, 401);
    if (!MARKETING_ROLES.has(auth.role)) return json(res, { error: 'marketing_access_forbidden' }, 403);
    const type = queryType(req);
    if (req.method === 'GET') {
      if (type === 'media') return await handleMedia(req, res);
      return await getData(req, res, sql, auth, type);
    }
    if (req.method === 'POST' && type === 'upload_media') return await uploadMedia(req, res, sql, auth);
    if (req.method === 'DELETE' && type === 'channels') {
      return await manageChannel(res, sql, auth, 'delete_channel', { id: queryParam(req, 'id') });
    }
    if (req.method !== 'POST') return json(res, { error: 'method_not_allowed' }, 405);
    const input = await body(req);
    const action = String(input.action || '').trim();
    if (action === 'create_post') return await createPost(req, res, sql, auth, input);
    if (action === 'update_post') return await updatePost(res, sql, auth, input, false);
    if (action === 'schedule_post') return await updatePost(res, sql, auth, input, true);
    if (action === 'create_campaign') return await createCampaign(res, sql, auth, input);
    if (action === 'update_campaign') return await updateCampaign(res, sql, auth, input);
    if (action === 'update_lead') return await updateLead(res, sql, auth, input);
    if (['add_channel', 'update_channel', 'set_channel_status', 'archive_channel', 'restore_channel'].includes(action)) {
      return await manageChannel(res, sql, auth, action, input);
    }
    return json(res, { error: 'unsupported_action' }, 400);
  } catch (error) {
    console.error('marketing boundary failure', { name: error?.name, message: error?.message });
    return json(res, { error: 'marketing_unavailable' }, 503);
  }
}
