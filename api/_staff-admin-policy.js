const OPERATIONAL_ROLES = new Set([
  'SECRETARY', 'CASHIER', 'RECEPTION', 'DOCTOR', 'NURSE', 'MARKETING',
]);
const VALID_ROLES = new Set(['OWNER', 'ADMIN', 'MANAGER', ...OPERATIONAL_ROLES]);
const OWNER_ONLY_ACTIONS = new Set(['reset_password', 'revoke_sessions', 'change_username', 'request_phone_otp', 'verify_phone_otp', 'suspend', 'archive']);
const ADMIN_ACTIONS = new Set(['list', 'list_branches', 'create', 'update', 'disable', 'reactivate', 'create_branch']);
const MANAGER_ACTIONS = new Set(['list', 'list_branches', 'create', 'update', 'disable', 'reactivate']);

const roleOf = (value) => String(value?.role || '').trim().toUpperCase();
const idOf = (value) => String(value?.id || value?.staff_id || '').trim();
const departmentOf = (value) => String(value?.department || '').trim();
const branchOf = (value) => String(value?.branch_id || '').trim().toLowerCase();
const sameDepartment = (a, b) => departmentOf(a).toLocaleLowerCase('en') === departmentOf(b).toLocaleLowerCase('en');
const sameBranch = (a, b) => Boolean(branchOf(a)) && branchOf(a) === branchOf(b);
const hasScope = (staff) => Boolean(departmentOf(staff) && branchOf(staff));
const deny = (reason) => ({ allowed: false, reason });
const allow = (reason = 'allowed') => ({ allowed: true, reason });

export function resolveStaffScope(actor, input = {}) {
  if (roleOf(actor) === 'MANAGER') {
    return { department: departmentOf(actor), branch_id: branchOf(actor) };
  }
  return {
    department: departmentOf(input) || null,
    branch_id: branchOf(input) || null,
  };
}

export function authorizeStaffAdmin({ actor, action, target = null, input = {} } = {}) {
  const actorRole = roleOf(actor);
  const normalizedAction = String(action || '').trim().toLowerCase();
  if (!idOf(actor) || !VALID_ROLES.has(actorRole)) return deny('invalid_actor');

  if (actorRole === 'OWNER') {
    if (!new Set(['list', 'list_branches', 'create', 'update', 'disable', 'reactivate', ...OWNER_ONLY_ACTIONS, 'create_branch']).has(normalizedAction)) return deny('unsupported_action');
    if (normalizedAction === 'create' && !VALID_ROLES.has(String(input.role || '').trim().toUpperCase())) return deny('invalid_role');
    if (normalizedAction === 'disable' && target && idOf(actor) === idOf(target)) return deny('cannot_change_own_account_status');
    return allow('owner_full_access');
  }

  if (actorRole === 'ADMIN') {
    if (!ADMIN_ACTIONS.has(normalizedAction)) return deny('admin_action_forbidden');
    if (normalizedAction === 'create_branch') return allow('admin_branch_management');
    if (normalizedAction === 'create') {
      const requestedRole = String(input.role || '').trim().toUpperCase();
      if (!VALID_ROLES.has(requestedRole) || requestedRole === 'OWNER' || requestedRole === 'ADMIN') return deny('admin_cannot_grant_privileged_role');
      if (!departmentOf(input) || !branchOf(input)) return deny('department_and_branch_required');
      return allow('admin_staff_create');
    }
    if (normalizedAction === 'list' || normalizedAction === 'list_branches') return allow('admin_operational_scope');
    if (!target) return deny('target_required');
    const targetRole = roleOf(target);
    if (targetRole === 'OWNER' || targetRole === 'ADMIN') return deny('admin_cannot_manage_owner_or_admin');
    if (normalizedAction === 'update') {
      const requestedRole = input.role == null ? targetRole : String(input.role).trim().toUpperCase();
      if (!VALID_ROLES.has(requestedRole) || requestedRole === 'OWNER' || requestedRole === 'ADMIN') return deny('admin_cannot_grant_privileged_role');
      if (requestedRole === 'MANAGER' && !(departmentOf(input) || departmentOf(target))) return deny('manager_department_required');
      if (requestedRole === 'MANAGER' && !(branchOf(input) || branchOf(target))) return deny('manager_branch_required');
    }
    if (['disable', 'reactivate'].includes(normalizedAction) && idOf(actor) === idOf(target)) return deny('cannot_change_own_account_status');
    return allow('admin_manages_non_privileged_staff');
  }

  if (actorRole === 'MANAGER') {
    if (!MANAGER_ACTIONS.has(normalizedAction)) return deny('manager_action_forbidden');
    if (!hasScope(actor)) return deny('manager_scope_unassigned');
    if (normalizedAction === 'list' || normalizedAction === 'list_branches') return allow('manager_scoped_read');
    if (normalizedAction === 'create') {
      const requestedRole = String(input.role || '').trim().toUpperCase();
      if (!OPERATIONAL_ROLES.has(requestedRole)) return deny('manager_cannot_create_privileged_role');
      return allow('manager_create_in_own_scope');
    }
    if (!target) return deny('target_required');
    if (idOf(actor) === idOf(target)) return deny('manager_cannot_manage_self');
    if (!sameDepartment(actor, target) || !sameBranch(actor, target)) return deny('outside_department_branch_scope');
    if (!OPERATIONAL_ROLES.has(roleOf(target))) return deny('manager_cannot_manage_privileged_staff');
    if (normalizedAction === 'update') {
      if (input.role != null && String(input.role).trim().toUpperCase() !== roleOf(target)) return deny('manager_cannot_change_roles');
      if (input.department != null && !sameDepartment(actor, { department: input.department })) return deny('manager_cannot_change_department');
      if (input.branch_id != null && !sameBranch(actor, { branch_id: input.branch_id })) return deny('manager_cannot_change_branch');
    }
    return allow('manager_manages_same_department_and_branch');
  }

  return deny('role_not_authorized');
}
