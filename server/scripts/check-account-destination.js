import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultAccountPath, loginDestination } from '../../client/src/utils/accountDestination.js';
const doctor = { roles: ['user', 'doctor'] };
test('Default landing follows approved professional and administrator roles', () => {
  assert.equal(defaultAccountPath(doctor), '/doctor/dashboard');
  assert.equal(defaultAccountPath({ roles: ['user'] }), '/account');
  assert.equal(defaultAccountPath({ roles: ['user', 'doctor', 'admin'] }), '/admin');
});
test('Authorized local return paths work and external or forbidden destinations fail closed', () => {
  assert.equal(loginDestination(doctor, '/doctor/availability?page=2'), '/doctor/availability?page=2');
  assert.equal(loginDestination(doctor, '/my-health'), '/my-health');
  for (const path of ['https://example.com', '//example.com', '/admin', '/doctor/../admin', '/account\\evil']) assert.equal(loginDestination(doctor, path), '/doctor/dashboard');
  assert.equal(loginDestination({ roles: ['user'] }, '/doctor/dashboard'), '/account');
  assert.equal(loginDestination(doctor, '/doctor/reports'), '/doctor/reports');
  assert.equal(loginDestination({ roles: ['user'] }, '/doctor/reports'), '/account');
  assert.equal(loginDestination({ roles: ['user'] }, '/doctors-seen'), '/doctors-seen');
});
