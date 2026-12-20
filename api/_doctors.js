import { neon } from '@neondatabase/serverless';

const COOKIE = 'azaad_admin_appwrite_session';
const STAFF_ROLES = new Set(['OWNER', 'ADMIN', 'MANAGER', 'SECRETARY', 'RECEPTION', 'CASHIER', 'DOCTOR', 'MARKETING']);
const READ_ROLES = new Set(['OWNER', 'ADMIN', 'MANAGER']);
const WRITE_ROLES = new Set(['OWNER', 'ADMIN', 'MANAGER']);

function json(res, body, status = 200) {
  res.statusCode = status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.end(JSON.stringify(body));
}

function cookieValue(req) {
  const raw = req.headers.cookie || '';
  const match = raw.match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : '';
}

async function authorize(req) {
  const secret = cookieValue(req);
  const endpoint = String(process.env.APPWRITE_ENDPOINT || '').replace(/[/]$/, '');
  const project = String(process.env.APPWRITE_PROJECT_ID || '').trim();
  const databaseUrl = String(process.env.DATABASE_URL || '').trim();
  if (!secret || !endpoint || !project || !databaseUrl) return null;
  const response = await fetch(`${endpoint}/account`, {
    headers: {
      'X-Appwrite-Project': project,
      accept: 'application/json',
      Cookie: `a_session_${project}=${secret}; a_session_${project}_legacy=${secret}`,
    },
  });
  if (!response.ok) return null;
  const user = await response.json();
  if (!user?.$id) return null;
  const sql = neon(databaseUrl);
  const rows = await sql`
    select id, auth_user_id, role, active, account_status
    from public.clinic_staff
    where auth_user_id = ${user.$id} and active = true and account_status = 'active'
    limit 1
  `;
  const staff = rows[0];
  const role = String(staff?.role || '').toUpperCase();
  if (!staff || !STAFF_ROLES.has(role)) return null;
  return { user, staff, role, sql };
}

async function readBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  let raw = '';
  for await (const chunk of req) raw += chunk;
  try { return raw ? JSON.parse(raw) : {}; } catch { return null; }
}

function doctorPayload(body = {}) {
  const name = String(body.name || '').trim();
  const title = String(body.title || '').trim() || 'أخصائي نفسي';
  const bio = String(body.bio || '').trim();
  const nameEn = String(body.name_en || '').trim() || null;
  const titleEn = String(body.title_en || '').trim() || null;
  const bioEn = String(body.bio_en || '').trim() || null;
  const imageUrl = String(body.image_url || '').trim();
  const services = Array.isArray(body.services)
    ? [...new Set(body.services.map(value => String(value || '').trim()).filter(Boolean))]
    : [];
  const sortOrder = Number(body.sort_order ?? 0);
  const active = body.active === undefined ? true : body.active === true;
  if (!name) return { error: 'name_required' };
  if (name.length > 200 || title.length > 200 || bio.length > 10000 || (nameEn && nameEn.length > 200) || (titleEn && titleEn.length > 200) || (bioEn && bioEn.length > 10000)) return { error: 'doctor_field_too_long' };
  const safeImageUrl = (imageUrl.startsWith('/') && !imageUrl.startsWith('//')) || imageUrl.toLowerCase().startsWith('https://') || imageUrl.toLowerCase().startsWith('http://');
  if (imageUrl && !safeImageUrl) return { error: 'invalid_image_url' };
  if (imageUrl.length > 2048) return { error: 'image_url_too_long' };
  if (services.length > 100 || services.some(value => value.length > 200)) return { error: 'invalid_services' };
  if (!Number.isInteger(sortOrder) || sortOrder < 0 || sortOrder > 100000) return { error: 'invalid_sort_order' };
  return { name, title, bio, nameEn, titleEn, bioEn, imageUrl, services, sortOrder, active };
}

const RETURNING = `id, name, title, bio, image_url, services, active, sort_order, created_at, updated_at, name_en, title_en, bio_en`;

export default async function handler(req, res) {
  try {
    const identity = await authorize(req);
    if (!identity) return json(res, { error: 'authentication_required' }, 401);
    if (!READ_ROLES.has(identity.role)) return json(res, { error: 'forbidden' }, 403);
    const url = new URL(req.url || '/', `https://${req.headers.host || 'localhost'}`);
    if (req.method === 'GET') {
      const rows = await identity.sql`
        select id, name, title, bio, image_url, services, active, sort_order,
               created_at, updated_at, name_en, title_en, bio_en
        from public.clinic_doctors
        order by sort_order asc, lower(name) asc
      `;
      return json(res, { doctors: rows, can_manage: WRITE_ROLES.has(identity.role), provider: 'appwrite-neon' });
    }
    if (!WRITE_ROLES.has(identity.role)) return json(res, { error: 'forbidden' }, 403);
    if (!['POST', 'PATCH'].includes(req.method)) return json(res, { error: 'method_not_allowed' }, 405);
    const body = await readBody(req);
    if (!body) return json(res, { error: 'invalid_json' }, 400);
    const payload = doctorPayload(body);
    if (payload.error) return json(res, { error: payload.error }, 422);

    if (req.method === 'POST') {
      const rows = await identity.sql`
        with created as (
          insert into public.clinic_doctors
            (name, title, bio, image_url, services, active, sort_order, name_en, title_en, bio_en, created_at, updated_at)
          values
            (${payload.name}, ${payload.title}, ${payload.bio}, ${payload.imageUrl}, ${payload.services},
             ${payload.active}, ${payload.sortOrder}, ${payload.nameEn}, ${payload.titleEn}, ${payload.bioEn}, now(), now())
          returning id, name, title, bio, image_url, services, active, sort_order, created_at, updated_at, name_en, title_en, bio_en
        ), logged as (
          insert into public.clinic_audit_events
            (actor_user_id, actor_staff_id, actor_role, action, entity_type, entity_id, details)
          select ${identity.user.$id}, ${identity.staff.id}, ${identity.role}, 'DOCTOR_CREATED',
                 'clinic_doctors', created.id, jsonb_build_object('after', to_jsonb(created))
          from created returning id
        )
        select created.* from created cross join logged
      `;
      if (!rows[0]) throw new Error('DOCTOR_CREATE_OR_AUDIT_FAILED');
      return json(res, { doctor: rows[0], provider: 'appwrite-neon' }, 201);
    }

    const id = String(url.searchParams.get('id') || body.id || '').trim();
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) return json(res, { error: 'valid_doctor_id_required' }, 400);
    const beforeRows = await identity.sql`
      select id, name, title, bio, image_url, services, active, sort_order,
             created_at, updated_at, name_en, title_en, bio_en
      from public.clinic_doctors where id = ${id}::uuid limit 1
    `;
    if (!beforeRows[0]) return json(res, { error: 'doctor_not_found' }, 404);

    if (payload.active === false && beforeRows[0].active === true) {
      const [staffRows, bookingRows] = await Promise.all([
        identity.sql`select count(*)::int as count from public.clinic_staff where doctor_id = ${id}::uuid and active = true and account_status = 'active'`,
        identity.sql`select count(*)::int as count from public.clinic_bookings where doctor_id = ${id}::uuid and appointment_date >= current_date and upper(coalesce(status, '')) not in ('CANCELLED', 'CANCELED') and coalesce(booking_code, '') not ilike 'E2E-%'`,
      ]);
      if (Number(staffRows[0]?.count || 0) > 0) return json(res, { error: 'doctor_has_active_staff_binding' }, 409);
      if (Number(bookingRows[0]?.count || 0) > 0) return json(res, { error: 'doctor_has_future_bookings', future_bookings: Number(bookingRows[0].count) }, 409);
    }

    const rows = await identity.sql`
      with changed as (
        update public.clinic_doctors
        set name = ${payload.name}, title = ${payload.title}, bio = ${payload.bio},
            image_url = ${payload.imageUrl}, services = ${payload.services}, active = ${payload.active},
            sort_order = ${payload.sortOrder}, name_en = ${payload.nameEn}, title_en = ${payload.titleEn},
            bio_en = ${payload.bioEn}, updated_at = now()
        where id = ${id}::uuid
          and (
            ${payload.active} = true
            or (
              not exists (select 1 from public.clinic_staff s where s.doctor_id = ${id}::uuid and s.active = true and s.account_status = 'active')
              and not exists (select 1 from public.clinic_bookings b where b.doctor_id = ${id}::uuid and b.appointment_date >= current_date and upper(coalesce(b.status, '')) not in ('CANCELLED', 'CANCELED') and coalesce(b.booking_code, '') not ilike 'E2E-%')
            )
          )
        returning id, name, title, bio, image_url, services, active, sort_order, created_at, updated_at, name_en, title_en, bio_en
      ), logged as (
        insert into public.clinic_audit_events
          (actor_user_id, actor_staff_id, actor_role, action, entity_type, entity_id, details)
        select ${identity.user.$id}, ${identity.staff.id}, ${identity.role},
               case when changed.active then 'DOCTOR_UPDATED' else 'DOCTOR_DEACTIVATED' end,
               'clinic_doctors', changed.id,
               jsonb_build_object('before', ${JSON.stringify(beforeRows[0])}::jsonb, 'after', to_jsonb(changed))
        from changed returning id
      )
      select changed.* from changed cross join logged
    `;
    if (!rows[0]) return json(res, { error: 'doctor_update_conflict' }, 409);
    return json(res, { doctor: rows[0], provider: 'appwrite-neon' });
  } catch (error) {
    console.error('doctors boundary failure', { name: error?.name, message: error?.message });
    if (error?.code === '23503') return json(res, { error: 'doctor_relation_conflict' }, 409);
    return json(res, { error: 'doctors_boundary_unavailable' }, 503);
  }
}
