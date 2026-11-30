import test from 'node:test';
import assert from 'node:assert/strict';
import { RESERVATION, ROLES, TEST_ORIGIN, TEST_PROJECT, administratorsVerdict, dataKey, deniedBeforeTwoStep, normalizeConfig, redact, releaseArgument, summarize, totp, verifyGate, verifyRuntime } from '../ops/cloud-test/release-check/core.mjs';
import { decide } from '../ops/cloud-test/release-check/policy.mjs';

const api = `https://${TEST_PROJECT}.supabase.co`;
const release = 'a'.repeat(40);
const base = { appUrl: TEST_ORIGIN, projectRef: TEST_PROJECT, reservedFor: RESERVATION, accessPassword: 'gate' };
const runtime = changes => `window.__BARBER_CONFIG__ = Object.freeze(${JSON.stringify({ environment: 'cloud-test', appUrl: TEST_ORIGIN, supabaseUrl: api, cloudTestProjectRef: TEST_PROJECT, release, ...changes })});\n`;
const cookie = { name: 'barber_test_access', domain: new URL(TEST_ORIGIN).hostname, httpOnly: true, secure: true, value: 'x' };
const account = role => ({ email: `release-check-${role}-1@example.test`, password: 'x' });

test('matches the RFC 6238 SHA-1 vectors', () => {
  // Public RFC 6238 sample: the ASCII digits 1-9,0 twice, encoded as base32.
  const bits = [...Buffer.from('1234567890'.repeat(2))].map(byte => byte.toString(2).padStart(8, '0')).join('');
  const secret = bits.match(/.{5}/g).map(group => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'[parseInt(group, 2)]).join('');
  assert.equal(totp(secret, 59000), '287082');
  assert.equal(totp(secret, 1111111109000), '081804');
  assert.throws(() => totp('not-base32!'));
});

test('requires the full release commit', () => {
  assert.equal(releaseArgument(release), release);
  for (const value of [undefined, '', 'aaaaaaa', 'A'.repeat(40), `${release}a`]) assert.throws(() => releaseArgument(value));
});

test('stops before sign-in on any runtime mismatch', () => {
  verifyRuntime(runtime({}), release);
  for (const changes of [{ environment: 'production' }, { appUrl: 'https://www.barberplusplus.com' }, { supabaseUrl: 'https://other.supabase.co' }, { cloudTestProjectRef: 'other' }, { release: 'b'.repeat(40) }, { release: release.slice(0, 7) }]) assert.throws(() => verifyRuntime(runtime(changes), release), /PREFLIGHT/);
  for (const source of ['', '<!doctype html>', 'window.__BARBER_CONFIG__ = null;']) assert.throws(() => verifyRuntime(source, release), /PREFLIGHT/);
});

test('requires a closed gate and one valid access cookie', () => {
  const valid = { closedStatus: 401, openStatus: 200, url: `${TEST_ORIGIN}/`, cookies: [cookie] };
  assert.equal(verifyGate(valid).length, 1);
  for (const changes of [{ closedStatus: 200 }, { openStatus: 401 }, { openStatus: 302 }, { url: 'https://example.com/' }, { cookies: [] }, { cookies: [cookie, cookie] }, { cookies: [{ ...cookie, httpOnly: false }] }, { cookies: [{ ...cookie, secure: false }] }, { cookies: [{ ...cookie, domain: 'example.com' }] }]) assert.throws(() => verifyGate({ ...valid, ...changes }), /PREFLIGHT/);
});

test('accepts only reserved, complete, dedicated accounts for hosted Test', () => {
  assert.throws(() => normalizeConfig({ ...base, appUrl: 'https://www.barberplusplus.com' }), /not for hosted Test/);
  assert.throws(() => normalizeConfig({ ...base, projectRef: 'other' }), /not for hosted Test/);
  assert.throws(() => normalizeConfig({ ...base, reservedFor: undefined }), /reserved/);
  assert.throws(() => normalizeConfig({ ...base, accounts: { owner: account('owner') } }), /Unknown role/);
  assert.throws(() => normalizeConfig({ ...base, accounts: { manager: { email: account('manager').email } } }), /Incomplete/);
  for (const email of ['manager@barber.test', 'owner@gmail.com', account('barber').email, 'release-check-manager-1@example.test.evil.com']) assert.throws(() => normalizeConfig({ ...base, accounts: { manager: { email, password: 'x' } } }), /dedicated/);
  assert.equal(normalizeConfig({ ...base, accounts: { manager: account('manager') } }).accounts.manager.password, 'x');
});

test('never infers accounts from a shared password', () => {
  assert.deepEqual(normalizeConfig({ ...base, staffPassword: 'x' }).accounts, {});
});

test('allows only listed reads and sign-in effects', () => {
  const id = '00000000-0000-4000-8000-000000000000';
  for (const [method, url, body] of [
    ['GET', `${TEST_ORIGIN}/book`], ['GET', `${api}/rest/v1/bookings?select=id`], ['HEAD', `${api}/rest/v1/barbers`],
    ['POST', `${api}/rest/v1/rpc/manager_finances`, '{"p_action":"options"}'], ['POST', `${api}/rest/v1/rpc/get_managers`, ''],
    ['POST', `${TEST_ORIGIN}/test-api/customer-auth`, '{"action":"profile"}'], ['POST', `${api}/auth/v1/token?grant_type=password`],
    ['POST', `${api}/auth/v1/factors/${id}/verify`], ['POST', `${api}/auth/v1/logout?scope=local`],
  ]) assert.equal(decide(method, url, body).allowed, true, `${method} ${url}`);
});

test('refuses gateway writes and unlisted Functions', () => {
  for (const [method, path, body] of [
    ['POST', '/test-api/customer-booking', '{"action":"book"}'], ['POST', '/test-api/customer-auth', '{"action":"password-change"}'],
    ['POST', '/test-api/customer-auth', ''], ['POST', '/test-api/customer-auth', 'not json'], ['POST', '/test-api/customer-auth', '[]'],
    ['POST', '/test-api/customer-auth', '{"action":["profile"]}'], ['POST', '/test-api/account-tools', '{"action":"revoke-session"}'],
    ['POST', '/test-api/invite-barber', '{"action":"invite"}'], ['POST', '/test-api/admin-accounts', '{"action":"invite"}'],
    ['POST', '/test-api/b-wallet', '{"action":"status"}'], ['POST', '/test-api/constructor', '{}'], ['GET', '/test-api/account-tools'],
    ['GET', '/test-inbox?format=json'], ['POST', '/book'],
  ]) assert.equal(decide(method, TEST_ORIGIN + path, body).allowed, false, `${method} ${path}`);
});

test('refuses unlisted or writing routines, tables and account changes', () => {
  for (const [method, path, body] of [
    ['POST', '/rest/v1/rpc/staff_save_booking', '{}'], ['POST', '/rest/v1/rpc/toString', '{}'], ['POST', '/rest/v1/rpc/manager_finances', '{"p_action":"record"}'],
    ['POST', '/rest/v1/rpc/manager_finances', ''], ['POST', '/rest/v1/rpc/manage_administrators', '{"p_action":"disable"}'], ['POST', '/rest/v1/rpc/get_managers', '{"p_action":"x"}'],
    ['GET', '/rest/v1/rpc/get_managers'], ['POST', '/rest/v1/bookings'], ['PATCH', '/rest/v1/user_settings'], ['DELETE', '/rest/v1/services'], ['GET', '/rest/v1/whatsapp_messages'],
    ['POST', '/storage/v1/object/x'], ['POST', '/functions/v1/customer-booking', '{"action":"discovery-filters"}'], ['PUT', '/auth/v1/user'], ['POST', '/auth/v1/factors'],
    ['DELETE', '/auth/v1/factors/x'], ['POST', '/auth/v1/logout'], ['POST', '/auth/v1/logout?scope=global'], ['POST', '/auth/v1/signup'], ['POST', '/auth/v1/recover'], ['POST', '/auth/v1/token?grant_type=id_token'],
  ]) assert.equal(decide(method, api + path, body).allowed, false, `${method} ${path}`);
});

test('refuses every other host, including lookalikes', () => {
  for (const url of ['https://www.barberplusplus.com/', 'https://supabase.malabdullah.cloud/rest/v1/bookings', 'https://other.supabase.co/rest/v1/bookings', `http://${new URL(TEST_ORIGIN).host}/`, `${TEST_ORIGIN}.evil.com/`, `${api}:8443/rest/v1/bookings`, 'https://example.com/', 'not a url']) {
    const verdict = decide('GET', url);
    assert.equal(verdict.allowed, false, url); assert.ok(!verdict.expected, url);
  }
  assert.deepEqual(decide('GET', 'https://fonts.googleapis.com/css2'), { allowed: false, category: 'web font', expected: true });
});

test('proves the Super Admin boundary in both directions', () => {
  const denied = { control: 200, list: 403, code: 'SUPER_ADMIN_REQUIRED 42501' };
  assert.equal(administratorsVerdict(false, denied), '');
  assert.notEqual(administratorsVerdict(false, { ...denied, list: 200 }), '');
  assert.notEqual(administratorsVerdict(false, { ...denied, code: 'SESSION_ENDED' }), '');
  assert.notEqual(administratorsVerdict(false, { ...denied, list: 500 }), '');
  assert.notEqual(administratorsVerdict(false, { ...denied, control: 401 }), '');
  assert.equal(administratorsVerdict(true, { control: 200, list: 200 }), '');
  assert.notEqual(administratorsVerdict(true, denied), '');
});

test('platform roles need two-step and only Super Admin manages administrators', () => {
  assert.ok(ROLES.admin.mfa && ROLES.agent.mfa);
  assert.equal(ROLES.admin.administrators, true); assert.equal(ROLES.agent.administrators, false);
  for (const { pages } of Object.values(ROLES)) for (const { ready } of pages) assert.ok(ready);
});

test('names responses so page requirements can match them', () => {
  assert.equal(dataKey(`${api}/rest/v1/rpc/staff_reports`), 'rpc:staff_reports');
  assert.equal(dataKey(`${api}/rest/v1/bookings?x=1`), 'table:bookings');
  assert.equal(dataKey(`${TEST_ORIGIN}/test-api/customer-auth`, '{"action":"profile"}'), 'customer-auth:profile');
  assert.equal(dataKey(`${TEST_ORIGIN}/book`), '');
});

test('redacts secrets, emails and tokens from results', () => {
  assert.equal(redact('gate for a@barber.test', ['gate']), '[redacted] for [email]');
  assert.equal(redact(`x ${['eyJhbGci', 'eyJzdWIi', 'sig'].join('.')}`, []), 'x [token]');
});

test('blocked checks never count as a clean pass and roles are counted apart', () => {
  assert.equal(summarize([{ group: 'a', status: 'PASS' }]).exitCode, 0);
  const mixed = summarize([{ group: 'a', status: 'PASS' }, { group: 'b', status: 'BLOCKED' }]);
  assert.equal(mixed.exitCode, 2); assert.deepEqual(mixed.byGroup.b, { PASS: 0, FAIL: 0, BLOCKED: 1 });
  assert.equal(summarize([{ group: 'a', status: 'BLOCKED' }, { group: 'a', status: 'FAIL' }]).exitCode, 1);
  assert.equal(summarize([]).exitCode, 2);
});

test('excuses only a 403 on a platform role request made before two-step', () => {
  const bearer = aal => `Bearer ${['x', Buffer.from(JSON.stringify({ aal })).toString('base64url'), 'y'].join('.')}`;
  assert.equal(deniedBeforeTwoStep(true, 403, bearer('aal1')), true);
  for (const values of [[true, 403, bearer('aal2')], [false, 403, bearer('aal1')], [true, 500, bearer('aal1')], [true, 401, bearer('aal1')], [true, 403, ''], [true, 403, 'Bearer bad']]) assert.equal(deniedBeforeTwoStep(...values), false);
});
