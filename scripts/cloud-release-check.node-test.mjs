import test from 'node:test';
import assert from 'node:assert/strict';
import { RESERVATION, ROLES, TEST_ORIGIN, TEST_PROJECT, administratorsVerdict, beforeTwoStepProblem, dataKey, normalizeConfig, redact, releaseArgument, summarize, totp, verifyGate, verifyRuntime } from '../ops/cloud-test/release-check/core.mjs';
import { createBoundary } from '../ops/cloud-test/release-check/boundary.mjs';
import { assurance, decide } from '../ops/cloud-test/release-check/policy.mjs';

const api = `https://${TEST_PROJECT}.supabase.co`;
const release = 'a'.repeat(40);
const base = { appUrl: TEST_ORIGIN, projectRef: TEST_PROJECT, reservedFor: RESERVATION, accessPassword: 'gate' };
const runtime = changes => `window.__BARBER_CONFIG__ = Object.freeze(${JSON.stringify({ environment: 'cloud-test', appUrl: TEST_ORIGIN, supabaseUrl: api, cloudTestProjectRef: TEST_PROJECT, release, ...changes })});\n`;
const cookie = { name: 'barber_test_access', domain: new URL(TEST_ORIGIN).hostname, httpOnly: true, secure: true, value: 'x' };
const userId = '00000000-0000-4000-8000-000000000001';
const account = role => ({ email: `release-check-${role}-1@example.test`, password: 'x', userId });
const scope = (role, changes = {}) => ({ role, email: account(role).email, signIn: false, aal: ['agent', 'admin'].includes(role) ? 'aal2' : 'aal1', ...changes });
const bearer = aal => `Bearer ${['x', Buffer.from(JSON.stringify({ aal })).toString('base64url'), 'y'].join('.')}`;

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
  assert.throws(() => normalizeConfig({ ...base, accounts: { manager: { ...account('manager'), userId: undefined } } }), /userId/);
  for (const email of ['manager@barber.test', 'owner@gmail.com', account('barber').email, 'release-check-manager-1@example.test.evil.com']) assert.throws(() => normalizeConfig({ ...base, accounts: { manager: { email, password: 'x', userId } } }), /dedicated/);
  assert.equal(normalizeConfig({ ...base, accounts: { manager: account('manager') } }).accounts.manager.password, 'x');
});

test('never infers accounts from a shared password', () => {
  assert.deepEqual(normalizeConfig({ ...base, staffPassword: 'x' }).accounts, {});
});

test('allows each role only its own listed operations', () => {
  const id = '00000000-0000-4000-8000-000000000000';
  for (const [role, method, url, body, changes] of [
    ['public', 'GET', `${TEST_ORIGIN}/book`], ['public', 'POST', `${TEST_ORIGIN}/test-api/customer-booking`, '{"action":"discovery-filters"}'],
    ['manager', 'GET', `${api}/rest/v1/bookings?select=id`], ['manager', 'POST', `${api}/rest/v1/rpc/manager_finances`, '{"p_action":"options"}'],
    ['manager', 'POST', `${TEST_ORIGIN}/test-api/invite-barber`, '{"action":"list"}'], ['manager', 'POST', `${TEST_ORIGIN}/test-api/myfatoorah-subscription`, '{"action":"read"}'],
    ['customer', 'POST', `${TEST_ORIGIN}/test-api/customer-auth`, '{"action":"profile"}'], ['agent', 'HEAD', `${api}/rest/v1/barbers`], ['agent', 'POST', `${api}/rest/v1/rpc/get_managers`, ''],
    ['agent', 'POST', `${api}/auth/v1/factors/${id}/verify`, '{}', { aal: 'aal1' }], ['barber', 'POST', `${api}/auth/v1/logout?scope=local`],
  ]) assert.equal(decide(method, url, body, scope(role, changes)).allowed, true, `${role} ${method} ${url}`);
});

test('refuses operations that belong to another role', () => {
  for (const [role, method, url, body] of [
    ['public', 'GET', `${api}/rest/v1/bookings`], ['public', 'POST', `${TEST_ORIGIN}/test-api/customer-auth`, '{"action":"profile"}'], ['public', 'POST', `${api}/auth/v1/token?grant_type=password`, JSON.stringify({ email: account('manager').email })],
    ['customer', 'GET', `${api}/rest/v1/bookings`], ['customer', 'POST', `${TEST_ORIGIN}/test-api/invite-barber`, '{"action":"list"}'], ['customer', 'POST', `${api}/rest/v1/rpc/staff_reports`, '{"p_action":"options"}'],
    ['barber', 'POST', `${TEST_ORIGIN}/test-api/invite-barber`, '{"action":"list"}'], ['barber', 'POST', `${api}/rest/v1/rpc/manager_finances`, '{"p_action":"options"}'],
    ['manager', 'GET', `${api}/rest/v1/audit_logs`], ['manager', 'POST', `${api}/rest/v1/rpc/b_wallet`, '{"p_action":"status"}'], ['agent', 'POST', `${api}/rest/v1/rpc/subscription_billing`, '{"p_action":"detail"}'],
    ['agent', 'POST', `${TEST_ORIGIN}/test-api/customer-auth`, '{"action":"profile"}'], ['owner', 'GET', `${TEST_ORIGIN}/book`], ['constructor', 'GET', `${TEST_ORIGIN}/book`],
  ]) assert.equal(decide(method, url, body, scope(role)).allowed, false, `${role} ${method} ${url}`);
});

test('work-only roles search shops only as guests, without their token', () => {
  const search = action => JSON.stringify({ action });
  for (const role of ['agent', 'admin']) for (const aal of ['', 'aal1', 'aal2']) for (const action of ['discovery-filters', 'discovery-search']) {
    assert.equal(decide('POST', `${TEST_ORIGIN}/test-api/customer-booking`, search(action), scope(role, { aal, bearer: false })).allowed, true, `${role} ${aal} ${action} guest`);
    const sent = decide('POST', `${TEST_ORIGIN}/test-api/customer-booking`, search(action), scope(role, { aal, bearer: true }));
    assert.deepEqual([sent.allowed, sent.category], [false, 'work token on shop search'], `${role} ${aal} ${action} with token`);
  }
  for (const action of ['discovery-selection', 'discovery-entry', 'book', 'online-start', 'phone-confirm']) {
    assert.equal(decide('POST', `${TEST_ORIGIN}/test-api/customer-booking`, search(action), scope('agent', { aal: 'aal2', bearer: false })).allowed, false, action);
  }
  for (const role of ['barber', 'manager']) assert.equal(decide('POST', `${TEST_ORIGIN}/test-api/customer-booking`, search('discovery-search'), scope(role, { bearer: false })).allowed, false, role);
  assert.equal(decide('POST', `${api}/functions/v1/customer-booking`, search('discovery-search'), scope('agent', { aal: 'aal2' })).allowed, false);
});

test('refuses the retired UPayments Function and keeps MyFatoorah reads to managers', () => {
  for (const role of ['public', ...Object.keys(ROLES)]) {
    for (const [url, body] of [
      [`${TEST_ORIGIN}/test-api/upayments-subscription`, '{"action":"read"}'], [`${TEST_ORIGIN}/test-api/upayments-subscription`, '{"action":"start"}'],
      [`${TEST_ORIGIN}/test-api/upayments-subscription`, '{"action":"check"}'], [`${api}/functions/v1/upayments-subscription`, '{"action":"read"}'],
    ]) for (const changes of [{}, { signIn: true }]) assert.equal(decide('POST', url, body, scope(role, changes)).allowed, false, `${role} ${url} ${body}`);
    assert.equal(decide('POST', `${TEST_ORIGIN}/test-api/myfatoorah-subscription`, '{"action":"read"}', scope(role)).allowed, role === 'manager', `${role} myfatoorah read`);
  }
});

test('keeps staff accounts out of customer mode, which can create a profile', () => {
  for (const role of ['manager', 'barber']) for (const action of ['profile', 'favourites-list']) {
    assert.deepEqual(decide('POST', `${TEST_ORIGIN}/test-api/customer-auth`, JSON.stringify({ action }), scope(role)), { allowed: false, category: 'staff customer mode', expected: true });
  }
});

test('binds sign-in to the reserved identity and an unused attempt', () => {
  const staff = `${api}/auth/v1/token?grant_type=password`; const customer = `${TEST_ORIGIN}/test-api/customer-auth`;
  const body = (email, extra = {}) => JSON.stringify({ email, password: 'x', ...extra });
  const own = account('manager').email;
  assert.equal(decide('POST', staff, body(own), scope('manager', { signIn: true })).category, 'sign-in');
  assert.equal(decide('POST', customer, body(account('customer').email, { action: 'email-login' }), scope('customer', { signIn: true })).category, 'sign-in');
  for (const [role, url, data, changes] of [
    ['manager', staff, body(own), {}], ['manager', staff, body('manager@barber.test'), { signIn: true }], ['manager', staff, body(''), { signIn: true, email: '' }], ['manager', staff, '', { signIn: true }],
    ['manager', customer, body(own, { action: 'email-login' }), { signIn: true }], ['customer', customer, body('other@example.test', { action: 'email-login' }), { signIn: true }], ['customer', customer, body(account('customer').email, { action: 'email-login' }), {}],
    ['manager', `${api}/auth/v1/token?grant_type=id_token`, body(own), { signIn: true }],
  ]) assert.equal(decide('POST', url, data, scope(role, changes)).allowed, false, `${role} ${url} ${data}`);
});

test('before two-step a platform role may only verify and be refused its settings', () => {
  for (const role of ['agent', 'admin']) for (const aal of ['aal1', '']) {
    const early = scope(role, { aal });
    assert.equal(decide('GET', `${api}/rest/v1/user_settings`, '', early).allowed, true);
    for (const [method, url, body] of [['GET', `${api}/rest/v1/bookings`], ['POST', `${api}/rest/v1/rpc/get_managers`, ''], ['POST', `${api}/rest/v1/rpc/manage_administrators`, '{"p_action":"list"}']]) assert.equal(decide(method, url, body, early).allowed, false, url);
  }
  const factor = `${api}/auth/v1/factors/00000000-0000-4000-8000-000000000000/challenge`;
  assert.equal(decide('POST', factor, '', scope('agent', { aal: 'aal2' })).allowed, false);
  assert.equal(decide('POST', factor, '', scope('manager')).allowed, false);
  assert.equal(assurance(bearer('aal2')), 'aal2');
  for (const value of ['', 'Bearer bad', undefined]) assert.equal(assurance(value), '');
});

test('excuses only the named settings denial before two-step', () => {
  const named = { method: 'GET', pathname: '/rest/v1/user_settings', status: 403, body: { code: '42501', message: 'ADMIN_MFA_REQUIRED' } };
  assert.equal(beforeTwoStepProblem(named), '');
  assert.match(beforeTwoStepProblem({ ...named, status: 200 }), /answered before two-step/);
  for (const changes of [{ pathname: '/rest/v1/bookings' }, { method: 'HEAD' }, { status: 401 }, { status: 500 }, { body: {} }, { body: { code: '42501', message: 'SESSION_ENDED' } }, { body: { code: 'PT401', message: 'ADMIN_MFA_REQUIRED' } }]) assert.notEqual(beforeTwoStepProblem({ ...named, ...changes }), '');
});

test('refuses gateway writes, unlisted Functions, routines, tables and account changes for every role', () => {
  for (const role of Object.keys(ROLES)) for (const [method, url, body] of [
    ['POST', `${TEST_ORIGIN}/test-api/customer-booking`, '{"action":"book"}'], ['POST', `${TEST_ORIGIN}/test-api/customer-auth`, '{"action":"password-change"}'], ['POST', `${TEST_ORIGIN}/test-api/customer-auth`, ''],
    ['POST', `${TEST_ORIGIN}/test-api/customer-auth`, 'not json'], ['POST', `${TEST_ORIGIN}/test-api/customer-auth`, '[]'], ['POST', `${TEST_ORIGIN}/test-api/customer-auth`, '{"action":["profile"]}'],
    ['POST', `${TEST_ORIGIN}/test-api/account-tools`, '{"action":"revoke-session"}'], ['POST', `${TEST_ORIGIN}/test-api/invite-barber`, '{"action":"send"}'],
    ['POST', `${TEST_ORIGIN}/test-api/myfatoorah-subscription`, '{"action":"check"}'], ['POST', `${TEST_ORIGIN}/test-api/admin-accounts`, '{"action":"invite"}'], ['POST', `${TEST_ORIGIN}/test-api/b-wallet`, '{"action":"status"}'],
    ['POST', `${TEST_ORIGIN}/test-api/constructor`, '{}'], ['GET', `${TEST_ORIGIN}/test-api/account-tools`], ['GET', `${TEST_ORIGIN}/test-inbox?format=json`], ['POST', `${TEST_ORIGIN}/book`],
    ['POST', `${api}/rest/v1/rpc/staff_save_booking`, '{}'], ['POST', `${api}/rest/v1/rpc/toString`, '{}'], ['POST', `${api}/rest/v1/rpc/manager_finances`, '{"p_action":"record"}'], ['POST', `${api}/rest/v1/rpc/manage_administrators`, '{"p_action":"disable"}'],
    ['POST', `${api}/rest/v1/rpc/get_managers`, '{"p_action":"x"}'], ['GET', `${api}/rest/v1/rpc/get_managers`], ['POST', `${api}/rest/v1/bookings`], ['PATCH', `${api}/rest/v1/user_settings`], ['DELETE', `${api}/rest/v1/services`], ['GET', `${api}/rest/v1/whatsapp_messages`],
    ['POST', `${api}/storage/v1/object/x`], ['POST', `${api}/functions/v1/customer-booking`, '{"action":"discovery-filters"}'], ['PUT', `${api}/auth/v1/user`], ['POST', `${api}/auth/v1/factors`], ['DELETE', `${api}/auth/v1/factors/x`],
    ['POST', `${api}/auth/v1/logout`], ['POST', `${api}/auth/v1/logout?scope=global`], ['POST', `${api}/auth/v1/signup`], ['POST', `${api}/auth/v1/recover`],
  ]) assert.equal(decide(method, url, body, scope(role, { signIn: true })).allowed, false, `${role} ${method} ${url}`);
});

test('refuses every other host, including lookalikes', () => {
  for (const url of ['https://www.barberplusplus.com/', 'https://supabase.malabdullah.cloud/rest/v1/bookings', 'https://other.supabase.co/rest/v1/bookings', `http://${new URL(TEST_ORIGIN).host}/`, `${TEST_ORIGIN}.evil.com/`, `${api}:8443/rest/v1/bookings`, 'https://example.com/', 'not a url']) {
    const verdict = decide('GET', url, '', scope('manager'));
    assert.equal(verdict.allowed, false, url); assert.ok(!verdict.expected, url);
  }
  assert.deepEqual(decide('GET', 'https://fonts.googleapis.com/css2'), { allowed: false, category: 'web font', expected: true });
});

test('the boundary forwards only allowed requests and never follows a redirect', async () => {
  const run = async (allowed, status) => {
    const calls = []; const notes = [];
    const boundary = createBoundary({ judge: () => ({ allowed, category: 'x' }), onRefused: () => notes.push('refused'), onProblem: problem => notes.push(problem), onResponse: async () => notes.push('response') });
    await boundary({ request: () => ({ url: () => `${TEST_ORIGIN}/x` }), fetch: async options => { calls.push(['fetch', options.maxRedirects]); return { status: () => status }; }, abort: async () => calls.push(['abort']), fulfill: async () => calls.push(['fulfill']), continue: async () => calls.push(['continue']) });
    return { calls, notes };
  };
  assert.deepEqual(await run(false, 200), { calls: [['abort']], notes: ['refused'] });
  assert.deepEqual(await run(true, 200), { calls: [['fetch', 0], ['fulfill']], notes: ['response'] });
  for (const status of [301, 302, 303, 307, 308]) assert.deepEqual(await run(true, status), { calls: [['fetch', 0], ['abort']], notes: ['redirect refused'] });
});

test('proves the Super Admin boundary in both directions', () => {
  const denied = { control: 200, list: 403, body: { code: '42501', message: 'SUPER_ADMIN_REQUIRED' } };
  assert.equal(administratorsVerdict(false, denied), '');
  for (const changes of [{ list: 200 }, { list: 401 }, { list: 500 }, { control: 401 }, { body: {} }, { body: { code: '42501', message: 'FORBIDDEN' } }, { body: { code: '42501', message: 'ADMIN_MFA_REQUIRED' } }, { body: { code: 'P0001', message: 'SUPER_ADMIN_REQUIRED' } }]) assert.notEqual(administratorsVerdict(false, { ...denied, ...changes }), '');
  assert.equal(administratorsVerdict(true, { control: 200, list: 200, body: { users: [] } }), '');
  assert.notEqual(administratorsVerdict(true, { control: 200, list: 200, body: {} }), '');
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
