/**
 * Server-side AI capability registry.
 *
 * Capabilities are explicit allowlists. Scoped roles require server-derived
 * assignments; browser-supplied scope values must never be trusted.
 */
const ROLE_CAPABILITIES = Object.freeze({
  OWNER: Object.freeze([
    'ai:global:insights:read',
    'ai:finance:overview:read',
    'ai:clinical:overview:read',
    'ai:marketing:overview:read',
    'ai:security:overview:read',
    'ai:engineering:repair:code',
  ]),
  ADMIN: Object.freeze([
    'ai:global:insights:read',
    'ai:finance:overview:read',
    'ai:clinical:overview:read',
    'ai:marketing:overview:read',
  ]),
  MANAGER: Object.freeze(['ai:department:insights:read']),
  SECRETARY: Object.freeze(['ai:appointments:availability:read']),
  RECEPTION: Object.freeze(['ai:appointments:availability:read']),
  DOCTOR: Object.freeze(['ai:own-clinical:summary:read']),
  CASHIER: Object.freeze(['ai:own-finance:summary:read']),
  MARKETING: Object.freeze(['ai:marketing:overview:read']),
});

const SENSITIVE_CAPABILITIES = new Set([
  'ai:patient-records:read',
  'ai:invoices:download',
  'ai:clinical:diagnose',
  'ai:prescriptions:write',
  'ai:patient-data:export',
]);

function normalizedRole(role) {
  return String(role || '').trim().toUpperCase();
}

function scopeMatches(role, capability, scope) {
  const value = scope && typeof scope === 'object' ? scope : {};
  if (capability === 'ai:department:insights:read') {
    return role === 'MANAGER'
      && Boolean(value.departmentId)
      && Boolean(value.branchId)
      && value.departmentId === value.assignedDepartmentId
      && value.branchId === value.assignedBranchId;
  }
  if (capability === 'ai:appointments:availability:read') {
    return (role === 'SECRETARY' || role === 'RECEPTION')
      && value.appointmentScope === true;
  }
  if (capability === 'ai:own-clinical:summary:read') {
    return role === 'DOCTOR'
      && Boolean(value.assignedDoctorId)
      && value.assignedDoctorId === value.doctorId;
  }
  if (capability === 'ai:own-finance:summary:read') {
    return role === 'CASHIER' && value.financeScope === true;
  }
  if (capability === 'ai:marketing:overview:read' && role === 'MARKETING') {
    return value.marketingScope === true;
  }
  return true;
}

export function hasCapability(role, capability, scope = {}) {
  const normalized = normalizedRole(role);
  if (!normalized || SENSITIVE_CAPABILITIES.has(String(capability || ''))) return false;
  const allowed = ROLE_CAPABILITIES[normalized];
  if (!allowed || !allowed.includes(capability)) return false;
  return scopeMatches(normalized, capability, scope);
}

export function getCapabilities(role, scope = {}) {
  const normalized = normalizedRole(role);
  const allowed = ROLE_CAPABILITIES[normalized] || [];
  return allowed.filter((capability) => hasCapability(normalized, capability, scope));
}

export function getCapabilityPolicy() {
  return Object.fromEntries(
    Object.entries(ROLE_CAPABILITIES).map(([role, capabilities]) => [role, [...capabilities]]),
  );
}
