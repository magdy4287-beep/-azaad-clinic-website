import test from 'node:test';
import assert from 'node:assert/strict';
import { hasCapability, getCapabilities } from '../server/ai/capability-registry.js';

test('OWNER and ADMIN can read clinic-wide aggregate AI insights', () => {
  assert.equal(hasCapability('OWNER', 'ai:global:insights:read'), true);
  assert.equal(hasCapability('ADMIN', 'ai:global:insights:read'), true);
});

test('MANAGER requires matching server-derived department and branch scope', () => {
  assert.equal(hasCapability('MANAGER', 'ai:department:insights:read', {
    departmentId: 'dept-1',
    branchId: 'branch-1',
    assignedDepartmentId: 'dept-1',
    assignedBranchId: 'branch-1',
  }), true);
  assert.equal(hasCapability('MANAGER', 'ai:department:insights:read', {
    departmentId: 'dept-1',
    branchId: 'branch-2',
    assignedDepartmentId: 'dept-1',
    assignedBranchId: 'branch-1',
  }), false);
  assert.equal(hasCapability('MANAGER', 'ai:global:insights:read'), false);
});

test('SECRETARY and RECEPTION can access only scoped public appointment availability', () => {
  assert.equal(hasCapability('SECRETARY', 'ai:appointments:availability:read', { appointmentScope: true }), true);
  assert.equal(hasCapability('RECEPTION', 'ai:appointments:availability:read', { appointmentScope: true }), true);
  assert.equal(hasCapability('SECRETARY', 'ai:global:insights:read'), false);
  assert.equal(hasCapability('SECRETARY', 'ai:appointments:availability:read'), false);
});

test('DOCTOR and CASHIER are limited to their own assigned operational scope', () => {
  assert.equal(hasCapability('DOCTOR', 'ai:own-clinical:summary:read', {
    assignedDoctorId: 'doctor-1',
    doctorId: 'doctor-1',
  }), true);
  assert.equal(hasCapability('DOCTOR', 'ai:own-clinical:summary:read', {
    assignedDoctorId: 'doctor-1',
    doctorId: 'doctor-2',
  }), false);
  assert.equal(hasCapability('CASHIER', 'ai:own-finance:summary:read', { financeScope: true }), true);
  assert.equal(hasCapability('CASHIER', 'ai:global:insights:read'), false);
});

test('MARKETING can read marketing-scoped insights but not clinic-wide booking metrics', () => {
  assert.equal(hasCapability('MARKETING', 'ai:marketing:overview:read', { marketingScope: true }), true);
  assert.equal(hasCapability('MARKETING', 'ai:marketing:overview:read', { marketingScope: false }), false);
  assert.equal(hasCapability('MARKETING', 'ai:global:insights:read'), false);
});

test('unknown roles and unsupported sensitive capabilities fail closed', () => {
  for (const role of ['UNKNOWN', '', null]) {
    assert.equal(hasCapability(role, 'ai:global:insights:read'), false);
  }
  for (const capability of ['ai:patient-records:read', 'ai:invoices:download', 'ai:clinical:diagnose']) {
    assert.equal(hasCapability('OWNER', capability), false);
  }
});

test('getCapabilities returns only capabilities valid for the supplied server scope', () => {
  const result = getCapabilities('MANAGER', {
    departmentId: 'dept-1',
    branchId: 'branch-1',
    assignedDepartmentId: 'dept-1',
    assignedBranchId: 'branch-1',
  });
  assert.deepEqual(result, ['ai:department:insights:read']);
});
