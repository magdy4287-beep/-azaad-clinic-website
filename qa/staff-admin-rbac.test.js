import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const policyPath = new URL('../api/_staff-admin-policy.js', import.meta.url);
assert.ok(existsSync(fileURLToPath(policyPath)), 'canonical staff-admin policy module must exist before authorization tests run');
const { authorizeStaffAdmin, resolveStaffScope } = await import('../api/_staff-admin-policy.js');

const owner = { id:'owner-1', role:'OWNER', department:null, branch_id:null };
const admin = { id:'admin-1', role:'ADMIN', department:'Cardiology', branch_id:'branch-a' };
const manager = { id:'manager-1', role:'MANAGER', department:'Cardiology', branch_id:'branch-a' };
const doctor = { id:'doctor-1', role:'DOCTOR', department:'Cardiology', branch_id:'branch-a' };
const sameScopeDoctor = { id:'doctor-2', role:'DOCTOR', department:'Cardiology', branch_id:'branch-a' };
const otherDepartment = { id:'doctor-3', role:'DOCTOR', department:'Neurology', branch_id:'branch-a' };
const otherBranch = { id:'doctor-4', role:'DOCTOR', department:'Cardiology', branch_id:'branch-b' };
const peerManager = { id:'manager-2', role:'MANAGER', department:'Cardiology', branch_id:'branch-a' };

test('OWNER retains full staff administration including security operations', () => {
  for (const action of ['list','list_branches','create','update','disable','reactivate','suspend','archive','reset_password','revoke_sessions','change_username','request_phone_otp','verify_phone_otp','create_branch']) {
    assert.equal(authorizeStaffAdmin({actor:owner,action,target:doctor,input:{role:'DOCTOR'}}).allowed, true, action);
  }
});

test('ADMIN manages operational staff and managers but cannot touch OWNER or ADMIN accounts', () => {
  assert.equal(authorizeStaffAdmin({actor:admin,action:'list'}).allowed, true);
  assert.equal(authorizeStaffAdmin({actor:admin,action:'update',target:peerManager,input:{full_name:'Updated'}}).allowed, true);
  assert.equal(authorizeStaffAdmin({actor:admin,action:'disable',target:doctor}).allowed, true);
  for (const target of [owner,{...admin,id:'admin-2'}]) {
    assert.equal(authorizeStaffAdmin({actor:admin,action:'disable',target}).allowed, false);
    assert.equal(authorizeStaffAdmin({actor:admin,action:'update',target,input:{full_name:'No'}}).allowed, false);
  }
  for (const action of ['reset_password','revoke_sessions','change_username']) {
    assert.equal(authorizeStaffAdmin({actor:admin,action,target:doctor}).allowed, false, action);
  }
  assert.equal(authorizeStaffAdmin({actor:admin,action:'create',input:{role:'OWNER',department:'Cardiology',branch_id:'branch-a'}}).allowed, false);
  assert.equal(authorizeStaffAdmin({actor:admin,action:'create',input:{role:'ADMIN',department:'Cardiology',branch_id:'branch-a'}}).allowed, false);
  assert.equal(authorizeStaffAdmin({actor:admin,action:'create',input:{role:'MANAGER',department:'Cardiology',branch_id:'branch-a'}}).allowed, true);
  assert.equal(authorizeStaffAdmin({actor:admin,action:'create',input:{role:'MANAGER',department:'Cardiology'}}).allowed, false);
  for (const action of ['request_phone_otp','verify_phone_otp','suspend','archive']) assert.equal(authorizeStaffAdmin({actor:admin,action}).allowed, false, action);
});

test('MANAGER can manage only operational staff matching both department and branch', () => {
  assert.equal(authorizeStaffAdmin({actor:manager,action:'list'}).allowed, true);
  assert.equal(authorizeStaffAdmin({actor:manager,action:'update',target:sameScopeDoctor,input:{full_name:'Updated'}}).allowed, true);
  assert.equal(authorizeStaffAdmin({actor:manager,action:'disable',target:sameScopeDoctor}).allowed, true);
  assert.equal(authorizeStaffAdmin({actor:manager,action:'update',target:otherDepartment,input:{full_name:'No'}}).allowed, false);
  assert.equal(authorizeStaffAdmin({actor:manager,action:'update',target:otherBranch,input:{full_name:'No'}}).allowed, false);
  assert.equal(authorizeStaffAdmin({actor:manager,action:'update',target:peerManager,input:{full_name:'No'}}).allowed, false);
});

test('MANAGER scope is server-derived and cannot be reassigned through create/update payloads', () => {
  assert.deepEqual(resolveStaffScope(manager,{department:'Neurology',branch_id:'branch-b'}), {
    department:'Cardiology', branch_id:'branch-a'
  });
  assert.equal(authorizeStaffAdmin({actor:manager,action:'update',target:sameScopeDoctor,input:{department:'Neurology'}}).allowed, false);
  assert.equal(authorizeStaffAdmin({actor:manager,action:'update',target:sameScopeDoctor,input:{branch_id:'branch-b'}}).allowed, false);
  assert.equal(authorizeStaffAdmin({actor:manager,action:'create',input:{role:'MANAGER'}}).allowed, false);
  assert.equal(authorizeStaffAdmin({actor:manager,action:'create',input:{role:'DOCTOR'}}).allowed, true);
  assert.equal(authorizeStaffAdmin({actor:manager,action:'create_branch'}).allowed, false);
  for (const action of ['reset_password','revoke_sessions','change_username','request_phone_otp','verify_phone_otp']) assert.equal(authorizeStaffAdmin({actor:manager,action,target:sameScopeDoctor}).allowed, false, action);
});

test('MANAGER without both assigned dimensions fails closed', () => {
  assert.equal(authorizeStaffAdmin({actor:{...manager,department:null},action:'list'}).allowed, false);
  assert.equal(authorizeStaffAdmin({actor:{...manager,branch_id:null},action:'list'}).allowed, false);
  assert.equal(authorizeStaffAdmin({actor:{...manager,department:'  '},action:'list'}).allowed, false);
});

test('self-disable and unknown roles/actions fail closed', () => {
  assert.equal(authorizeStaffAdmin({actor:manager,action:'disable',target:manager}).allowed, false);
  assert.equal(authorizeStaffAdmin({actor:admin,action:'disable',target:admin}).allowed, false);
  assert.equal(authorizeStaffAdmin({actor:admin,action:'reactivate',target:admin}).allowed, false);
  assert.equal(authorizeStaffAdmin({actor:owner,action:'disable',target:owner}).allowed, false);
  assert.equal(authorizeStaffAdmin({actor:owner,action:'archive',target:owner}).allowed, false);
  assert.equal(authorizeStaffAdmin({actor:{id:'x',role:'UNKNOWN'},action:'list'}).allowed, false);
  assert.equal(authorizeStaffAdmin({actor:manager,action:'unknown_action'}).allowed, false);
  assert.equal(authorizeStaffAdmin({actor:{...manager,role:'SECRETARY'},action:'list'}).allowed, false);
  assert.equal(authorizeStaffAdmin({actor:owner,action:'create',input:{role:'NURSE'}}).allowed, false);
});
