import { neon } from '@neondatabase/serverless';
import { randomUUID } from 'node:crypto';
import { authorizeStaffAdmin, resolveStaffScope } from './_staff-admin-policy.js';

const COOKIE = 'azaad_admin_appwrite_session';
const STAFF_ROLES = new Set(['OWNER', 'ADMIN', 'MANAGER', 'SECRETARY', 'RECEPTION', 'CASHIER', 'DOCTOR', 'MARKETING']);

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
async function readJson(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  return new Promise((resolve) => {
    let raw = '';
    req.on('data', (chunk) => { raw += chunk; });
    req.on('end', () => { try { resolve(raw ? JSON.parse(raw) : {}); } catch { resolve({}); } });
    req.on('error', () => resolve({}));
  });
}
async function appwriteRequest(path, options = {}) {
  const endpoint = String(process.env.APPWRITE_ENDPOINT || '').replace(/\/$/, '');
  const project = String(process.env.APPWRITE_PROJECT_ID || '').trim();
  const apiKey = String(process.env.APPWRITE_API_KEY || '').trim();
  if (!endpoint || !project || !apiKey) throw new Error('APPWRITE_RUNTIME_NOT_CONFIGURED');
  return fetch(`${endpoint}${path}`, { ...options, headers: { 'X-Appwrite-Project': project, 'X-Appwrite-Key': apiKey, accept: 'application/json', ...(options.headers || {}) } });
}
async function appwriteAccount(secret) {
  const endpoint = String(process.env.APPWRITE_ENDPOINT || '').replace(/\/$/, '');
  const project = String(process.env.APPWRITE_PROJECT_ID || '').trim();
  if (!endpoint || !project || !secret) return null;
  const cookie = `a_session_${project}=${secret}; a_session_${project}_legacy=${secret}`;
  const response = await fetch(`${endpoint}/account`, { headers: { 'X-Appwrite-Project': project, accept: 'application/json', Cookie: cookie } });
  return response.ok ? response.json() : null;
}
async function authorizeStaffAdminIdentity(req) {
  const secret = cookieValue(req);
  const user = await appwriteAccount(secret);
  if (!user?.$id) return null;
  const databaseUrl = String(process.env.DATABASE_URL || '').trim();
  if (!databaseUrl) throw new Error('DATABASE_RUNTIME_NOT_CONFIGURED');
  const sql = neon(databaseUrl);
  const rows = await sql`
    select s.id, s.auth_user_id, s.full_name, s.username, s.email, s.phone, s.role,
           s.active, s.account_status, s.department, s.branch_id, b.name as branch_name,
           s.doctor_id, s.notes
    from public.clinic_staff s
    left join public.clinic_branches b on b.id = s.branch_id
    where s.auth_user_id = ${user.$id} and s.active = true and s.account_status = 'active'
    limit 1
  `;
  const staff = rows[0];
  if (!staff || !STAFF_ROLES.has(String(staff.role || '').toUpperCase())) return null;
  return { user, staff, sql };
}
function cleanRole(value) {
  const role = String(value || '').trim().toUpperCase();
  return STAFF_ROLES.has(role) ? role : null;
}
async function audit(sql, identity, action, entityType, entityId, details = {}) {
  const rows = await sql`
    insert into public.clinic_audit_events
      (actor_user_id, actor_staff_id, actor_role, action, entity_type, entity_id, details)
    values
      (${identity.user.$id}, ${identity.staff.id}, ${identity.staff.role}, ${action}, ${entityType}, ${entityId}, ${JSON.stringify(details)}::jsonb)
    returning id
  `;
  if (!rows[0]?.id) throw new Error('STAFF_ADMIN_AUDIT_WRITE_FAILED');
  return rows[0].id;
}
async function updateAppwriteUserStatus(userId, enabled) {
  const response = await appwriteRequest(`/users/${encodeURIComponent(userId)}/status`, {
    method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ status: enabled }),
  });
  return response.ok;
}
async function createUser(staff, identity, res) {
  const { sql } = identity;
  const email = String(staff.email || '').trim().toLowerCase();
  const password = String(staff.password || '');
  const fullName = String(staff.full_name || '').trim();
  if (!email || !fullName || !password || password.length < 8) return json(res, { error: 'valid_name_email_and_password_required' }, 400);
  const role = cleanRole(staff.role);
  if (!role) return json(res, { error: 'invalid_role' }, 400);
  const scope = resolveStaffScope(identity.staff, staff);
  const department = scope.department || null;
  const branchId = scope.branch_id || null;
  if (!['OWNER', 'ADMIN'].includes(role) && (!department || !branchId)) return json(res, { error: 'department_and_branch_required' }, 400);
  const doctorId = role === 'DOCTOR' ? String(staff.doctor_id || '').trim() : null;
  if (role === 'DOCTOR' && !doctorId) return json(res, { error: 'doctor_binding_required' }, 400);
  if (role !== 'DOCTOR' && staff.doctor_id) return json(res, { error: 'doctor_binding_not_allowed_for_role' }, 400);

  const response = await appwriteRequest('/users', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ userId: randomUUID(), email, password, name: fullName }),
  });
  if (!response.ok) {
    const detail = await response.json().catch(() => ({}));
    return json(res, { error: detail?.message || detail?.type || 'appwrite_user_create_failed' }, response.status >= 400 && response.status < 500 ? response.status : 503);
  }
  const user = await response.json();
  try {
    const rows = await sql`
      with identity_anchor as (
        -- auth.users is an ID-only compatibility anchor; Appwrite remains the authentication provider.
        insert into auth.users (id) values (${user.$id})
        on conflict (id) do update set id = excluded.id
        returning id
      ), created as (
        insert into public.clinic_staff
          (auth_user_id, full_name, username, email, phone, role, active, account_status, department, branch_id, doctor_id, created_by)
        select identity_anchor.id, ${fullName}, ${String(staff.username || '').trim().toLowerCase() || null}, ${email},
               ${String(staff.phone || '').trim() || null}, ${role}, true, 'active', ${department}, ${branchId}, ${doctorId}, ${identity.staff.id}
        from identity_anchor
        returning id, auth_user_id, full_name, username, email, phone, role, active, account_status, department, branch_id, doctor_id
      ), logged as (
        insert into public.clinic_audit_events
          (actor_user_id, actor_staff_id, actor_role, action, entity_type, entity_id, details)
        select ${identity.user.$id}, ${identity.staff.id}, ${identity.staff.role}, 'STAFF_CREATED', 'clinic_staff', created.id,
               jsonb_build_object('after', to_jsonb(created))
        from created returning id
      )
      select created.*, logged.id as audit_event_id from created cross join logged
    `;
    if (!rows[0]) throw new Error('STAFF_CREATE_OR_AUDIT_FAILED');
    const { audit_event_id, ...createdStaff } = rows[0];
    return json(res, { staff: createdStaff, provider: 'appwrite-neon' }, 201);
  } catch (error) {
    await appwriteRequest(`/users/${encodeURIComponent(user.$id)}`, { method: 'DELETE' }).catch(() => {});
    throw error;
  }
}
async function createBranch(body, identity, res) {
  const code = String(body.branch_code || '').trim();
  const name = String(body.name || '').trim();
  const nameEn = String(body.name_en || '').trim() || null;
  if (!/^[a-z0-9][a-z0-9_-]{1,31}$/i.test(code) || !name) return json(res, { error: 'valid_branch_code_and_name_required' }, 400);
  const rows = await identity.sql`
    with created as (
      insert into public.clinic_branches (branch_code, name, name_en)
      values (${code}, ${name}, ${nameEn})
      returning id, branch_code, name, name_en, active, created_at
    ), logged as (
      insert into public.clinic_audit_events
        (actor_user_id, actor_staff_id, actor_role, action, entity_type, entity_id, details)
      select ${identity.user.$id}, ${identity.staff.id}, ${identity.staff.role}, 'BRANCH_CREATED', 'clinic_branch', created.id,
             jsonb_build_object('after', to_jsonb(created))
      from created returning id
    )
    select created.*, logged.id as audit_event_id from created cross join logged
  `;
  if (!rows[0]) throw new Error('BRANCH_CREATE_OR_AUDIT_FAILED');
  const { audit_event_id, ...branch } = rows[0];
  return json(res, { branch, provider: 'neon' }, 201);
}
async function listBranches(identity) {
  if (identity.staff.role === 'MANAGER') {
    return identity.sql`
      select id, branch_code, name, name_en, active
      from public.clinic_branches where id = ${identity.staff.branch_id} and active = true
      order by lower(name)
    `;
  }
  return identity.sql`
    select id, branch_code, name, name_en, active
    from public.clinic_branches where active = true order by lower(name)
  `;
}
async function listStaff(identity) {
  if (identity.staff.role === 'OWNER') {
    return identity.sql`
      select s.id, s.auth_user_id, s.full_name, s.username, s.email, s.phone, s.role, s.active,
             s.account_status, s.department, s.branch_id, b.name as branch_name, s.doctor_id
      from public.clinic_staff s left join public.clinic_branches b on b.id = s.branch_id
      order by lower(coalesce(s.full_name, s.username, s.email, '')) asc
    `;
  }
  if (identity.staff.role === 'ADMIN') {
    return identity.sql`
      select s.id, s.auth_user_id, s.full_name, s.username, s.email, s.phone, s.role, s.active,
             s.account_status, s.department, s.branch_id, b.name as branch_name, s.doctor_id
      from public.clinic_staff s left join public.clinic_branches b on b.id = s.branch_id
      where upper(s.role) not in ('OWNER','ADMIN')
      order by lower(coalesce(s.full_name, s.username, s.email, '')) asc
    `;
  }
  return identity.sql`
    select s.id, s.auth_user_id, s.full_name, s.username, s.email, s.phone, s.role, s.active,
           s.account_status, s.department, s.branch_id, b.name as branch_name, s.doctor_id
    from public.clinic_staff s left join public.clinic_branches b on b.id = s.branch_id
    where lower(btrim(coalesce(s.department,''))) = lower(btrim(${identity.staff.department}))
      and s.branch_id = ${identity.staff.branch_id}
      and upper(s.role) in ('SECRETARY','RECEPTION','CASHIER','DOCTOR','MARKETING')
    order by lower(coalesce(s.full_name, s.username, s.email, '')) asc
  `;
}
async function updateStaff(body, identity, target, res) {
  const decision = authorizeStaffAdmin({ actor: identity.staff, action: 'update', target, input: body });
  if (!decision.allowed) return json(res, { error: decision.reason }, 403);
  const role = cleanRole(body.role == null ? target.role : body.role);
  if (!role) return json(res, { error: 'invalid_role' }, 400);
  const scope = resolveStaffScope(identity.staff, body);
  const department = body.department == null ? target.department : scope.department;
  const branchId = body.branch_id == null ? target.branch_id : scope.branch_id;
  if (!['OWNER', 'ADMIN'].includes(role) && (!department || !branchId)) return json(res, { error: 'department_and_branch_required' }, 400);
  const doctorId = role === 'DOCTOR' ? String(body.doctor_id || target.doctor_id || '').trim() : null;
  if (role === 'DOCTOR' && !doctorId) return json(res, { error: 'doctor_binding_required' }, 400);
  if (identity.staff.role === 'MANAGER' && (body.department != null || body.branch_id != null || body.role != null || body.doctor_id != null)) {
    return json(res, { error: 'manager_profile_scope_and_role_are_immutable' }, 403);
  }
  const fullName = body.full_name == null ? target.full_name : String(body.full_name).trim();
  if (!fullName) return json(res, { error: 'full_name_required' }, 400);
  const phone = body.phone == null ? target.phone : (String(body.phone).trim() || null);
  const notes = body.notes == null ? target.notes : (String(body.notes).trim() || null);
  const rows = await identity.sql`
    with updated as (
      update public.clinic_staff
      set full_name=${fullName}, phone=${phone}, notes=${notes}, role=${role},
          department=${department}, branch_id=${branchId}, doctor_id=${doctorId}, updated_at=now()
      where id::text=${String(target.id)}
      returning id, auth_user_id, full_name, username, email, phone, role, active, account_status, department, branch_id, doctor_id
    ), logged as (
      insert into public.clinic_audit_events
        (actor_user_id, actor_staff_id, actor_role, action, entity_type, entity_id, details)
      select ${identity.user.$id}, ${identity.staff.id}, ${identity.staff.role}, 'STAFF_UPDATED', 'clinic_staff', updated.id,
             jsonb_build_object('before', ${JSON.stringify(target)}::jsonb, 'after', to_jsonb(updated))
      from updated returning id
    )
    select updated.*, logged.id as audit_event_id from updated cross join logged
  `;
  if (!rows[0]) throw new Error('STAFF_UPDATE_OR_AUDIT_FAILED');
  const { audit_event_id, ...updatedStaff } = rows[0];
  return json(res, { staff: updatedStaff, provider: 'appwrite-neon' });
}
export default async function handler(req, res) {
  if (req.method !== 'POST') return json(res, { error: 'method_not_allowed' }, 405);
  try {
    const identity = await authorizeStaffAdminIdentity(req);
    if (!identity) return json(res, { error: 'staff_admin_forbidden' }, 403);
    const body = await readJson(req);
    const action = String(body.action || '').trim().toLowerCase();
    const decision = authorizeStaffAdmin({ actor: identity.staff, action, input: body });
    if (['list','list_branches','create','create_branch','request_phone_otp','verify_phone_otp'].includes(action)) {
      if (!decision.allowed) return json(res, { error: decision.reason }, 403);
    }
    const sql = identity.sql;

    if (action === 'list') {
      const [staff, branches, doctors] = await Promise.all([
        listStaff(identity),
        listBranches(identity),
        sql`select id, name, name_en, title, title_en, active from public.clinic_doctors where active = true order by sort_order asc, lower(name) asc`
      ]);
      return json(res, { staff, branches, doctors, provider: 'appwrite-neon', scope: identity.staff.role === 'MANAGER' ? { department: identity.staff.department, branch_id: identity.staff.branch_id } : 'role-boundary' });
    }
    if (action === 'list_branches') return json(res, { branches: await listBranches(identity), provider: 'neon' });
    if (action === 'create_branch') return createBranch(body, identity, res);
    if (action === 'create') return createUser(body, identity, res);

    if (action === 'request_phone_otp') {
      const username = String(body.username || '').trim().toLowerCase();
      const phone = String(body.phone || '').trim();
      if (!username || !phone) return json(res, { error: 'invalid_recovery_request' }, 400);
      const rows = await sql`select id, auth_user_id, username, phone, active, account_status from public.clinic_staff where lower(username)=${username} limit 1`;
      const target = rows[0];
      if (!target?.auth_user_id || target.active !== true || target.account_status !== 'active' || String(target.phone || '') !== phone) return json(res, { ok: true, message: 'إذا كانت البيانات صحيحة فسيتم إرسال رمز التحقق.' });
      await audit(sql, identity, 'PASSWORD_RESET_REQUESTED', 'clinic_staff', target.id, { channel: 'sms', stage: 'request_phone_otp' });
      const userResponse = await appwriteRequest(`/users/${encodeURIComponent(target.auth_user_id)}`);
      const appwriteUser = userResponse.ok ? await userResponse.json() : null;
      if (!appwriteUser?.$id || String(appwriteUser.phone || '') !== phone) return json(res, { error: 'phone_not_bound_to_auth' }, 409);
      const endpoint = String(process.env.APPWRITE_ENDPOINT || '').replace(/\/$/, '');
      const tokenResponse = await fetch(`${endpoint}/account/tokens/phone`, { method: 'POST', headers: { 'X-Appwrite-Project': String(process.env.APPWRITE_PROJECT_ID || '').trim(), 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify({ userId: appwriteUser.$id, phone }) });
      if (!tokenResponse.ok) return json(res, { error: 'otp_send_failed' }, 502);
      await audit(sql, identity, 'PASSWORD_RESET_OTP_SENT', 'clinic_staff', target.id, { channel: 'sms' });
      return json(res, { ok: true, message: 'تم إرسال رمز التحقق إلى رقم الهاتف المسجل.' });
    }
    if (action === 'verify_phone_otp') {
      const username = String(body.username || '').trim().toLowerCase();
      const phone = String(body.phone || '').trim();
      const secret = String(body.otp || '').trim();
      const password = String(body.password || '');
      if (!username || !phone || !secret || password.length < 12) return json(res, { error: 'invalid_recovery_request' }, 400);
      const rows = await sql`select id, auth_user_id, username, phone, active, account_status from public.clinic_staff where lower(username)=${username} limit 1`;
      const target = rows[0];
      if (!target?.auth_user_id || target.active !== true || target.account_status !== 'active' || String(target.phone || '') !== phone) return json(res, { error: 'recovery_not_allowed' }, 403);
      const userResponse = await appwriteRequest(`/users/${encodeURIComponent(target.auth_user_id)}`);
      const appwriteUser = userResponse.ok ? await userResponse.json() : null;
      if (!appwriteUser?.$id || String(appwriteUser.phone || '') !== phone) return json(res, { error: 'phone_not_bound_to_auth' }, 409);
      const endpoint = String(process.env.APPWRITE_ENDPOINT || '').replace(/\/$/, '');
      const project = String(process.env.APPWRITE_PROJECT_ID || '').trim();
      await audit(sql, identity, 'PASSWORD_RESET_OTP_VERIFICATION_REQUESTED', 'clinic_staff', target.id, { channel: 'sms' });
      const sessionResponse = await fetch(`${endpoint}/account/sessions/phone`, { method: 'PUT', headers: { 'X-Appwrite-Project': project, 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify({ userId: appwriteUser.$id, secret }) });
      if (!sessionResponse.ok) return json(res, { error: 'otp_invalid_or_expired' }, 401);
      const passwordResponse = await appwriteRequest(`/users/${encodeURIComponent(target.auth_user_id)}/password`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password }) });
      await fetch(`${endpoint}/users/${encodeURIComponent(target.auth_user_id)}/sessions`, { method: 'DELETE', headers: { 'X-Appwrite-Project': project, 'X-Appwrite-Key': String(process.env.APPWRITE_API_KEY || '').trim(), accept: 'application/json' } }).catch(() => {});
      if (!passwordResponse.ok) return json(res, { error: 'password_update_failed' }, 502);
      await audit(sql, identity, 'PASSWORD_CHANGED', 'clinic_staff', target.id, { recovery: true, channel: 'verified_phone_otp' });
      return json(res, { ok: true, message: 'تم تغيير كلمة المرور بنجاح.' });
    }

    const staffId = String(body.staff_id || '').trim();
    if (!staffId) return json(res, { error: 'staff_id_required' }, 400);
    const rows = await sql`
      select s.id, s.auth_user_id, s.full_name, s.username, s.email, s.phone, s.role, s.active,
             s.account_status, s.department, s.branch_id, s.doctor_id, s.notes
      from public.clinic_staff s where s.id::text=${staffId} limit 1
    `;
    const target = rows[0];
    if (!target) return json(res, { error: 'staff_not_found' }, 404);
    const targetDecision = authorizeStaffAdmin({ actor: identity.staff, action, target, input: body });
    if (!targetDecision.allowed) return json(res, { error: targetDecision.reason }, 403);

    if (action === 'update') return updateStaff(body, identity, target, res);
    if (['suspend', 'disable', 'reactivate', 'archive'].includes(action)) {
      if (['suspend', 'archive'].includes(action) && identity.staff.role !== 'OWNER') return json(res, { error: 'owner_only_status_action' }, 403);
      if (String(target.role).toUpperCase() === 'OWNER' && ['suspend', 'disable', 'archive'].includes(action)) {
        const ownerRows = await sql`select count(*)::int as count from public.clinic_staff where upper(role)='OWNER' and active=true and account_status='active'`;
        if (Number(ownerRows[0]?.count || 0) <= 1) return json(res, { error: 'last_owner_protected' }, 409);
      }
      const status = action === 'suspend' ? 'suspended' : action === 'disable' ? 'disabled' : action === 'archive' ? 'archived' : 'active';
      const active = status === 'active';
      if (target.auth_user_id && !(await updateAppwriteUserStatus(target.auth_user_id, active))) return json(res, { error: 'auth_status_update_failed' }, 502);
      try {
        const updated = await sql`
          with changed as (
            update public.clinic_staff
            set account_status=${status}, active=${active}, account_status_changed_at=now(),
                account_status_changed_by=${identity.staff.id},
                terminated_at=${['disabled','archived'].includes(status) ? new Date().toISOString() : null}, updated_at=now()
            where id::text=${staffId}
            returning id, auth_user_id, full_name, username, email, phone, role, active, account_status, department, branch_id, doctor_id
          ), logged as (
            insert into public.clinic_audit_events
              (actor_user_id, actor_staff_id, actor_role, action, entity_type, entity_id, details)
            select ${identity.user.$id}, ${identity.staff.id}, ${identity.staff.role}, ${action.toUpperCase()}, 'clinic_staff', changed.id,
                   jsonb_build_object('before', ${JSON.stringify(target)}::jsonb, 'after', to_jsonb(changed))
            from changed returning id
          )
          select changed.*, logged.id as audit_event_id from changed cross join logged
        `;
        if (!updated[0]) throw new Error('STAFF_STATUS_OR_AUDIT_FAILED');
        const { audit_event_id, ...staff } = updated[0];
        return json(res, { ok: true, staff, provider: 'appwrite-neon' });
      } catch (error) {
        if (target.auth_user_id) {
          const restored = await updateAppwriteUserStatus(target.auth_user_id, target.active === true).catch(() => false);
          if (!restored) console.error('staff-admin Appwrite status compensation failed', { staff_id: target.id });
        }
        throw error;
      }
    }
    if (action === 'revoke_sessions') {
      if (!target.auth_user_id) return json(res, { error: 'auth_identity_missing' }, 409);
      await audit(sql, identity, 'SESSION_REVOKE_REQUESTED', 'clinic_staff', target.id, { reason: String(body.reason || '') });
      const response = await appwriteRequest(`/users/${encodeURIComponent(target.auth_user_id)}/sessions`, { method: 'DELETE' });
      if (!response.ok) {
        await audit(sql, identity, 'SESSION_REVOKE_FAILED', 'clinic_staff', target.id, { status: response.status });
        return json(res, { error: 'session_revoke_failed' }, 502);
      }
      await audit(sql, identity, 'SESSION_REVOKED', 'clinic_staff', target.id, { reason: String(body.reason || '') });
      return json(res, { ok: true, provider: 'appwrite' });
    }
    if (action === 'change_username') {
      const username = String(body.username || '').trim().toLowerCase();
      if (!/^[a-z0-9._-]{3,40}$/.test(username)) return json(res, { error: 'invalid_username' }, 400);
      const conflict = await sql`select id from public.clinic_staff where lower(username)=${username} and id::text<>${target.id} limit 1`;
      if (conflict[0]) return json(res, { error: 'username_already_exists' }, 409);
      const updated = await sql`
        with changed as (
          update public.clinic_staff set username=${username}, updated_at=now()
          where id::text=${String(target.id)}
          returning id, username, full_name, role, phone, active, account_status
        ), logged as (
          insert into public.clinic_audit_events
            (actor_user_id, actor_staff_id, actor_role, action, entity_type, entity_id, details)
          select ${identity.user.$id}, ${identity.staff.id}, ${identity.staff.role}, 'USERNAME_CHANGE', 'clinic_staff', changed.id,
                 jsonb_build_object('before', ${JSON.stringify({ username: target.username })}::jsonb, 'after', to_jsonb(changed))
          from changed returning id
        )
        select changed.*, logged.id as audit_event_id from changed cross join logged
      `;
      if (!updated[0]) throw new Error('USERNAME_CHANGE_OR_AUDIT_FAILED');
      const { audit_event_id, ...changedStaff } = updated[0];
      return json(res, { ok: true, username, staff: changedStaff, provider: 'neon' });
    }
    if (action === 'reset_password') {
      const password = String(body.password || '');
      if (password.length < 12 || password.length > 256) return json(res, { error: 'invalid_password' }, 400);
      if (!target.auth_user_id) return json(res, { error: 'auth_identity_missing' }, 409);
      await audit(sql, identity, 'PASSWORD_RESET_REQUESTED', 'clinic_staff', target.id, { reason: String(body.reason || '') });
      const response = await appwriteRequest(`/users/${encodeURIComponent(target.auth_user_id)}/password`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password }) });
      if (!response.ok) {
        await audit(sql, identity, 'PASSWORD_RESET_FAILED', 'clinic_staff', target.id, { status: response.status });
        return json(res, { error: 'password_reset_failed' }, 502);
      }
      await audit(sql, identity, 'PASSWORD_RESET', 'clinic_staff', target.id, { reason: String(body.reason || '') });
      return json(res, { ok: true, provider: 'appwrite' });
    }
    return json(res, { error: 'unsupported_action' }, 400);
  } catch (error) {
    console.error('staff-admin boundary failure', { name: error?.name, message: error?.message });
    return json(res, { error: 'staff_admin_unavailable' }, 503);
  }
}
