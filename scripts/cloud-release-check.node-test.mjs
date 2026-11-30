import test from 'node:test';
import assert from 'node:assert/strict';
import { ROLES, TEST_ORIGIN, TEST_PROJECT, isBlockedWrite, isForbiddenHost, normalizeConfig, redact, summarize, totp } from '../ops/cloud-test/release-check/core.mjs';

const base = { appUrl: TEST_ORIGIN, projectRef: TEST_PROJECT, accessPassword: 'gate' };
const api = `https://${TEST_PROJECT}.supabase.co`;

test('matches the RFC 6238 SHA-1 vectors', () => {
  // Public RFC 6238 sample: the ASCII digits 1-9,0 twice, encoded as base32.
  const bits = [...Buffer.from('1234567890'.repeat(2))].map(byte => byte.toString(2).padStart(8, '0')).join('');
  const secret = bits.match(/.{5}/g).map(group => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'[parseInt(group, 2)]).join('');
  assert.equal(totp(secret, 59000), '287082');
  assert.equal(totp(secret, 1111111109000), '081804');
  assert.throws(() => totp('not-base32!'));
});

test('refuses any target except hosted Test', () => {
  assert.throws(() => normalizeConfig({ ...base, appUrl: 'https://www.barberplusplus.com' }), /not for hosted Test/);
  assert.throws(() => normalizeConfig({ ...base, projectRef: 'other' }), /not for hosted Test/);
});

test('accepts only complete synthetic accounts with known roles', () => {
  assert.throws(() => normalizeConfig({ ...base, accounts: { manager: { email: 'owner@gmail.com', password: 'x' } } }), /synthetic/);
  assert.throws(() => normalizeConfig({ ...base, accounts: { owner: { email: 'a@barber.test', password: 'x' } } }), /Unknown role/);
  assert.throws(() => normalizeConfig({ ...base, accounts: { manager: { email: 'a@barber.test' } } }), /Incomplete/);
  assert.equal(normalizeConfig({ ...base, staffPassword: 'x' }).accounts.agent.email, 'agent@barber.test');
});

test('blocks direct writes but allows reading and signing in', () => {
  for (const [method, path] of [['POST', '/rest/v1/bookings'], ['PATCH', '/rest/v1/user_settings'], ['DELETE', '/rest/v1/logs'], ['POST', '/storage/v1/object/x'], ['POST', '/auth/v1/factors'], ['PUT', '/auth/v1/user'], ['POST', '/auth/v1/logout']]) assert.equal(isBlockedWrite(method, api + path), true, path);
  for (const [method, path] of [['GET', '/rest/v1/bookings'], ['POST', '/rest/v1/rpc/read'], ['POST', '/auth/v1/token?grant_type=password'], ['POST', '/auth/v1/factors/id/verify']]) assert.equal(isBlockedWrite(method, api + path), false, path);
});

test('recognises production hosts', () => {
  assert.equal(isForbiddenHost('https://www.barberplusplus.com/x'), true);
  assert.equal(isForbiddenHost('https://supabase.malabdullah.cloud'), true);
  assert.equal(isForbiddenHost(TEST_ORIGIN), false);
});

test('redacts secrets and emails from results', () => {
  assert.equal(redact('gate for a@barber.test', ['gate']), '[redacted] for [email]');
});

test('blocked checks never count as a clean pass', () => {
  assert.equal(summarize([{ status: 'PASS' }]).exitCode, 0);
  assert.equal(summarize([{ status: 'PASS' }, { status: 'BLOCKED' }]).exitCode, 2);
  assert.equal(summarize([{ status: 'BLOCKED' }, { status: 'FAIL' }]).exitCode, 1);
  assert.equal(summarize([]).exitCode, 2);
});

test('both platform roles must pass two-step', () => {
  assert.ok(ROLES.admin.mfa && ROLES.agent.mfa);
});
