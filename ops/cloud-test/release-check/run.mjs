// Hosted Test release check. Signs in and views pages; see README.md.
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { chromium, request } from '@playwright/test';
import { ROLES, TEST_ORIGIN, TEST_PROJECT, administratorsVerdict, beforeTwoStepProblem, dataKey, normalizeConfig, redact, releaseArgument, summarize, totp, verifyGate, verifyRuntime } from './core.mjs';
import { createBoundary } from './boundary.mjs';
import { PLATFORM, assurance, decide } from './policy.mjs';

const API = `https://${TEST_PROJECT}.supabase.co`;
const argument = name => process.argv.find(value => value.startsWith(`--${name}=`))?.slice(name.length + 3);
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const release = releaseArgument(argument('release'));
const worker = argument('worker') || '';
if (worker && !/^[0-9a-f-]{36}$/.test(worker)) throw new Error('--worker must be a full Worker version ID.');
const root = path.dirname(path.resolve(git('rev-parse', '--git-common-dir')));
const file = process.env.BARBER_TEST_CHECK_FILE || path.join(root, '.cloud-test/release-check.json');
if (!fs.existsSync(file)) throw new Error('Private Test file not found. See ops/cloud-test/release-check/README.md.');
if (fs.statSync(file).mode & 0o077) throw new Error('The private Test file must be readable only by its owner (chmod 600).');
const config = normalizeConfig(JSON.parse(fs.readFileSync(file, 'utf8')));
const secrets = [config.accessPassword, ...Object.values(config.accounts).flatMap(account => [account.password, account.totpSecret])];

const results = [];
const refused = {};
const record = (group, status, name, detail = '') => {
  const result = { group, status, name, detail: redact(detail, secrets) };
  results.push(result);
  console.log(`${status.padEnd(7)} ${group}: ${name}${result.detail ? ` (${result.detail})` : ''}`);
};
const at = page => new URL(page.url()).pathname;
async function until(test, timeout = 20000) {
  const end = Date.now() + timeout;
  for (;;) {
    if (await Promise.resolve().then(test).catch(() => false)) return true;
    if (Date.now() > end) return false;
    await new Promise(resolve => { setTimeout(resolve, 150); });
  }
}

// Preflight: everything here must hold before any role signs in.
const closed = await request.newContext();
const closedStatus = (await closed.get(TEST_ORIGIN, { maxRedirects: 0 })).status();
await closed.dispose();
const gate = await request.newContext();
const entry = await gate.get(TEST_ORIGIN, { headers: { Authorization: `Basic ${Buffer.from(`${config.accessUsername}:${config.accessPassword}`).toString('base64')}` }, maxRedirects: 0 });
const cookies = verifyGate({ closedStatus, openStatus: entry.status(), url: entry.url(), cookies: (await gate.storageState()).cookies });
const runtimeSource = async () => (await gate.get(`${TEST_ORIGIN}/runtime-config.js`, { maxRedirects: 0 })).text();
verifyRuntime(await runtimeSource(), release);
const publishableKey = (await runtimeSource()).match(/"supabasePublishableKey":"(sb_publishable_[^"]+)"/)?.[1];
if (!publishableKey) throw new Error('PREFLIGHT: no publishable key.');
record('preflight', 'PASS', 'gate, project and full release match');

const browser = await chromium.launch();

async function open({ language = 'en', theme = 'light', group, role = 'public' }) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' });
  await context.addCookies(cookies);
  await context.addInitScript(([l, t]) => { localStorage.setItem('barber-language', l); localStorage.setItem('barber-theme', t); }, [language, theme]);
  const problems = []; const answered = new Map();
  const scope = { role, email: config.accounts[role]?.email || '', signIn: false };
  const refuse = ({ category, expected }) => {
    const key = `${group}: ${category}${expected ? ' (expected)' : ''}`;
    refused[key] = (refused[key] || 0) + 1;
    if (!expected) problems.push(`refused ${category}`);
  };
  const boundary = createBoundary({
    judge: current => {
      const verdict = decide(current.method(), current.url(), current.postData() || '', { ...scope, aal: assurance(current.headers().authorization), bearer: Boolean(current.headers().authorization) });
      // One password attempt only.
      if (verdict.allowed && verdict.category === 'sign-in') scope.signIn = false;
      return verdict;
    },
    onRefused: refuse,
    onProblem: problem => problems.push(problem),
    onResponse: async (current, response) => {
      const { origin, pathname } = new URL(current.url());
      const status = response.status();
      if (origin === API && pathname.startsWith('/rest/v1/') && PLATFORM.includes(role) && assurance(current.headers().authorization) !== 'aal2') {
        const problem = beforeTwoStepProblem({ method: current.method(), pathname, status, body: await response.json().catch(() => ({})) });
        if (problem) problems.push(problem);
        else refused[`${group}: settings denied before two-step (expected)`] = (refused[`${group}: settings denied before two-step (expected)`] || 0) + 1;
        return;
      }
      if (status >= 400) { const { code } = await response.json().catch(() => ({})); problems.push(`HTTP ${status} ${current.method()} ${pathname} ${code || ''} on ${at(page)}`); return; }
      const key = dataKey(current.url(), current.postData() || '');
      if (key) answered.set(key, (answered.get(key) || 0) + 1);
    },
  });
  await context.route('**/*', boundary);
  // Live updates are not needed to prove a page loaded.
  await context.routeWebSocket(/.*/, socket => { refuse({ category: 'live updates', expected: new URL(socket.url()).host === `${TEST_PROJECT}.supabase.co` }); });
  const page = await context.newPage();
  page.on('pageerror', error => problems.push(`page error ${error.message}`));
  // Count late activity too, so nothing after the last assertion is missed.
  const finish = async () => { await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {}); return problems.slice(); };
  return { context, page, problems, answered, scope, finish };
}

async function load(session, group, { path: target, ready, data, atLeast }) {
  const { page, answered } = session;
  answered.clear();
  await page.goto(TEST_ORIGIN + target, { waitUntil: 'domcontentloaded' });
  const shown = await until(() => page.locator(ready).first().isVisible());
  const missing = [];
  for (const key of data) if (!await until(() => answered.has(key), 10000)) missing.push(key);
  const enough = !atLeast || await until(async () => await page.locator(atLeast[0]).count() >= atLeast[1], 10000);
  // Loading indicators must clear, and no error message may be showing.
  const settled = await until(async () => !await page.locator('main .spinner:visible, main [aria-busy="true"]:visible').count(), 10000);
  // Let this page's own requests finish so the check never overlaps pages.
  await page.waitForLoadState('networkidle', { timeout: 25000 }).catch(() => {});
  // A prompt shown only while loading may clear; one that stays is a failure.
  const alerts = page.locator('main .error-banner:visible, main .error-message:visible, main .cb-alert:visible, main [role="alert"]:visible');
  await until(async () => !await alerts.count(), 10000);
  const errors = (await alerts.allInnerTexts()).map(text => text.trim().slice(0, 60));
  const reasons = [at(page) !== target && `at ${at(page)}`, !shown && 'content not shown', missing.length && `missing ${missing.join(', ')}`, !enough && 'too little content', !settled && 'still loading', errors.length && `error shown: ${errors.join(' / ')}`].filter(Boolean);
  record(group, reasons.length ? 'FAIL' : 'PASS', target, reasons.join('; '));
}

async function publicChecks() {
  const group = 'public';
  for (const language of ['en', 'ar']) for (const theme of ['light', 'dark']) {
    const session = await open({ language, theme, group });
    const { context, page, finish } = session;
    for (const target of ['/', '/book', '/for-shops', '/support', '/privacy', '/login', '/customer/sign-in']) {
      await page.goto(TEST_ORIGIN + target, { waitUntil: 'domcontentloaded' });
      const shown = await until(async () => at(page) === target && await page.locator('h1:visible').count() > 0);
      const state = await page.evaluate(() => ({ dir: document.documentElement.dir, theme: document.documentElement.dataset.theme }));
      record(group, shown && state.dir === (language === 'ar' ? 'rtl' : 'ltr') && state.theme === theme ? 'PASS' : 'FAIL', `${target} ${language}/${theme}`, shown ? '' : at(page));
    }
    await page.goto(`${TEST_ORIGIN}/book`, { waitUntil: 'domcontentloaded' });
    await until(() => page.locator('footer a[href^="mailto:"]').count());
    const contacts = await page.$$eval('footer a[href^="mailto:"]', links => links.map(link => link.getAttribute('href')));
    record(group, contacts.join() === 'mailto:support@barberplusplus.com' ? 'PASS' : 'FAIL', `footer contact ${language}/${theme}`);
    const problems = await finish();
    record(group, problems.length ? 'FAIL' : 'PASS', `no errors ${language}/${theme}`, problems.slice(0, 2).join(' | '));
    await context.close();
  }
  const { context, page, finish } = await open({ group });
  for (const target of ['/agent', '/dashboard', '/barber', '/admin']) {
    await page.goto(TEST_ORIGIN + target, { waitUntil: 'domcontentloaded' });
    record(group, await until(() => ['/', '/login'].includes(at(page)), 10000) ? 'PASS' : 'FAIL', `signed-out ${target} is closed`, at(page));
  }
  const problems = await finish();
  record(group, problems.length ? 'FAIL' : 'PASS', 'signed-out routes have no errors', problems.slice(0, 2).join(' | '));
  await context.close();
}

const readToken = page => page.evaluate(key => JSON.parse(localStorage.getItem(key) || 'null')?.access_token || '', `sb-${TEST_PROJECT}-auth-token`);
async function send(role, method, address, { token = '', data, signIn = false } = {}) {
  const scope = { role, email: config.accounts[role]?.email || '', signIn, aal: assurance(token) };
  if (!decide(method, address, data ? JSON.stringify(data) : '', scope).allowed) throw new Error('The check refused its own request.');
  const response = await gate.fetch(address, { method, maxRedirects: 0, headers: { apikey: publishableKey, Authorization: `Bearer ${token || publishableKey}`, ...(data ? { 'Content-Type': 'application/json' } : {}) }, ...(data ? { data } : {}) });
  const body = await response.json().catch(() => ({}));
  return { status: response.status(), body };
}
const api = (role, method, address, token, data) => send(role, method, API + address, { token, data });

async function endSession(role, token) {
  const ended = await api(role, 'POST', '/auth/v1/logout?scope=local', token).catch(() => ({ status: 0 }));
  const after = await api(role, 'GET', '/auth/v1/user', token).catch(() => ({ status: 0 }));
  return { passed: ended.status === 204 && [401, 403].includes(after.status), detail: `${ended.status}/${after.status}` };
}
const isReserved = (role, user) => user.status === 200 && user.body.id === config.accounts[role].userId && user.body.email === config.accounts[role].email && user.body.app_metadata?.role === role;

// Customer sign-in can create a missing profile. Prove the reserved profile
// already exists through a read that cannot create one, before using it.
async function customerProfileExists() {
  const { email, password, userId } = config.accounts.customer;
  const signedIn = await send('customer', 'POST', `${API}/auth/v1/token?grant_type=password`, { data: { email, password }, signIn: true });
  const token = signedIn.body.access_token;
  if (!token) return 'sign-in rejected';
  try {
    if (!isReserved('customer', await api('customer', 'GET', '/auth/v1/user', token))) return 'not the reserved identity';
    const { status, body } = await send('customer', 'POST', `${TEST_ORIGIN}/test-api/customer-auth`, { token, data: { action: 'profile' } });
    return status === 200 && body.profile?.id === userId && body.profile?.customerId ? '' : `no existing profile (${status})`;
  } finally { if (!(await endSession('customer', token)).passed) record('Customer', 'FAIL', 'prerequisite session signed out'); }
}

// A work-only (Admin) session can still choose a shop: the booking page sends shop
// search without its token (the policy refuses it otherwise) and shows guest guidance.
async function guestShopSearch({ page, answered }, check) {
  answered.clear();
  await page.goto(`${TEST_ORIGIN}/book`, { waitUntil: 'domcontentloaded' });
  await page.locator('[data-booking-mode="shop"]').click();
  const city = page.locator('.cb-city-check-row input[type="checkbox"]').first();
  check('shop search lists cities', await until(() => city.isVisible()) && await until(() => answered.has('customer-booking:discovery-filters'), 10000));
  await city.check();
  await page.locator('.cb-city-selection button[type="submit"]').click();
  // Cities come from shops that are listed, so a chosen city must show at least one shop.
  const listed = await until(async () => answered.has('customer-booking:discovery-search') && await page.locator('.bf-result').count() > 0, 15000);
  const alerts = await page.locator('main .cb-alert:visible, main [role="alert"]:visible').allInnerTexts();
  check('shop search shows shops as a guest', listed && !alerts.length, alerts.map(text => text.trim().slice(0, 60)).join(' / ') || 'no shop list');
  check('shop search explains guest booking', await page.locator('[data-work-only-notice]:visible').count() > 0, 'notice missing');
}

async function roleChecks(role) {
  const account = config.accounts[role];
  const { title: group, login, home, label, pages, foreign, mfa, administrators } = ROLES[role];
  if (!account) return record(group, 'BLOCKED', 'all checks', 'no dedicated automation account');
  if (mfa && !account.totpSecret) return record(group, 'BLOCKED', 'all checks', 'no two-step key');
  verifyRuntime(await runtimeSource(), release);
  if (role === 'customer') {
    const missing = await customerProfileExists();
    if (missing) return record(group, 'BLOCKED', 'all checks', missing);
    record(group, 'PASS', 'reserved profile already exists');
  }
  const session = await open({ group, role });
  const { context, page, scope, finish } = session;
  const check = (name, passed, detail = '') => record(group, passed ? 'PASS' : 'FAIL', name, passed ? '' : detail);
  let token = '';
  try {
    await page.goto(TEST_ORIGIN + login, { waitUntil: 'domcontentloaded' });
    await page.locator('input[type="email"]').fill(account.email);
    await page.locator('input[type="password"]').fill(account.password);
    // The boundary allows exactly one attempt, for this identity only.
    scope.signIn = true;
    await page.locator('form button[type="submit"]').click();
    if (!await until(async () => Boolean(await readToken(page)), 25000)) return record(group, 'FAIL', 'signs in', 'no session');
    token = await readToken(page);
    if (mfa) {
      const code = page.locator('input[autocomplete="one-time-code"]');
      const asked = await until(async () => at(page) === '/mfa-setup' && await code.isVisible());
      check('two-step is required', asked, at(page));
      // Never enrol a factor: that would change the account.
      if (!asked) return undefined;
      const early = await api(role, 'POST', '/rest/v1/rpc/admin_manager_statuses', token, {});
      check('server denies admin data before two-step', early.status === 403 && early.body.code === '42501' && early.body.message === 'ADMIN_MFA_REQUIRED', `status ${early.status}`);
      if (30000 - Date.now() % 30000 < 4000) await page.waitForTimeout(4500);
      await code.fill(totp(account.totpSecret));
      await page.locator('form button[type="submit"]').click();
    }
    if (home && !await until(() => at(page) === home, 25000)) return record(group, 'FAIL', `reaches ${home}`, at(page));
    if (mfa) await until(async () => await readToken(page) !== token, 10000);
    token = await readToken(page);
    const matches = isReserved(role, await api(role, 'GET', '/auth/v1/user', token));
    check('session is the reserved identity and role', matches);
    if (!matches) return undefined;
    if (mfa) check('session is two-step verified', assurance(token) === 'aal2');
    for (const target of pages) await load(session, group, target);
    if (label) check('workspace shows the role', await until(async () => (await page.locator('.sidebar-user-role').first().innerText()).trim().toLowerCase() === label.toLowerCase()), 'label missing');
    if (PLATFORM.includes(role)) await guestShopSearch(session, check);
    const boundary = { control: 200 };
    if (administrators !== undefined) boundary.control = (await api(role, 'POST', '/rest/v1/rpc/admin_manager_statuses', token, {})).status;
    const list = await api(role, 'POST', '/rest/v1/rpc/manage_administrators', token, { p_action: 'list', p_data: { page: 1 } });
    const verdict = administratorsVerdict(Boolean(administrators), { ...boundary, list: list.status, body: list.body });
    check(administrators ? 'server allows administrator management' : 'server denies administrator management', !verdict, verdict);
    if (!administrators && home === '/admin') {
      await page.goto(`${TEST_ORIGIN}/admin/users/administrators`, { waitUntil: 'domcontentloaded' });
      check('cannot open administrator management', await until(() => at(page) === '/admin', 10000) && !await page.locator('.administrator-invite-form').count(), at(page));
    }
    for (const target of [foreign, ...(home ? ['/agent'] : [])]) {
      await page.goto(TEST_ORIGIN + target, { waitUntil: 'domcontentloaded' });
      check(`cannot open ${target}`, await until(() => !at(page).startsWith(target), 10000), at(page));
    }
    const problems = await finish();
    check('no errors or unexpected refused requests', !problems.length, problems.slice(0, 3).join(' | '));
  } catch (error) { record(group, 'FAIL', 'checks completed', error.message.split('\n')[0]); }
  finally {
    if (token) {
      // Revoke only this run's session, then prove it is gone.
      const current = await readToken(page).catch(() => '') || token;
      const { passed, detail } = await endSession(role, current);
      check('session signed out', passed, detail);
    }
    await context.close();
  }
  return undefined;
}

let stopped = '';
try {
  await publicChecks();
  for (const role of Object.keys(ROLES)) await roleChecks(role);
  verifyRuntime(await runtimeSource(), release);
} catch (error) { stopped = error.message.split('\n')[0]; record('preflight', 'FAIL', 'stopped', stopped); }
finally { await browser.close(); await gate.dispose(); }
const { totals, byGroup, exitCode } = summarize(results);
for (const [group, counts] of Object.entries(byGroup)) console.log(`SUMMARY ${group}: ${counts.PASS} passed, ${counts.FAIL} failed, ${counts.BLOCKED} blocked`);
console.log(`TOTAL   ${totals.PASS} passed, ${totals.FAIL} failed, ${totals.BLOCKED} blocked`);
const output = path.join(root, '.cloud-test/release-checks');
fs.mkdirSync(output, { recursive: true });
const report = {
  at: new Date().toISOString(), testedRelease: release, workerVersion: worker ? `${worker} (supplied by operator)` : 'not supplied',
  runner: git('rev-parse', 'HEAD'),
  runnerFiles: Object.fromEntries(['run', 'core', 'policy', 'boundary'].map(name => [name, createHash('sha256').update(fs.readFileSync(new URL(`./${name}.mjs`, import.meta.url))).digest('hex')])), runnerHasLocalChanges: Boolean(git('status', '--porcelain', '--', 'ops/cloud-test/release-check')),
  totals, byGroup, refusedRequests: refused, results,
};
fs.writeFileSync(path.join(output, `${report.at.replace(/[:.]/g, '')}.json`), JSON.stringify(report, null, 2), { mode: 0o600 });
for (const [key, count] of Object.entries(refused)) console.log(`REFUSED ${key} x${count}`);
process.exitCode = exitCode;
