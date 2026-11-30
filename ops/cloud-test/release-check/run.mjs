// Hosted Test release check. Signs in and views pages; see README.md.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { chromium, request } from '@playwright/test';
import { ROLES, TEST_ORIGIN, TEST_PROJECT, administratorsVerdict, dataKey, deniedBeforeTwoStep, normalizeConfig, redact, releaseArgument, summarize, totp, verifyGate, verifyRuntime } from './core.mjs';
import { decide } from './policy.mjs';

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

async function open({ language = 'en', theme = 'light', group, mfa = false }) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' });
  await context.addCookies(cookies);
  await context.addInitScript(([l, t]) => { localStorage.setItem('barber-language', l); localStorage.setItem('barber-theme', t); }, [language, theme]);
  const problems = []; const answered = new Map();
  const refuse = ({ category, expected }) => {
    const key = `${group}: ${category}${expected ? ' (expected)' : ''}`;
    refused[key] = (refused[key] || 0) + 1;
    if (!expected) problems.push(`refused ${category}`);
  };
  await context.route('**/*', route => {
    const current = route.request();
    if (!/^https?:/.test(current.url())) return route.continue();
    const verdict = decide(current.method(), current.url(), current.postData() || '');
    if (verdict.allowed) return route.continue();
    refuse(verdict);
    return route.abort('blockedbyclient');
  });
  // Live updates are not needed to prove a page loaded.
  await context.routeWebSocket(/.*/, socket => { refuse({ category: 'live updates', expected: new URL(socket.url()).host === `${TEST_PROJECT}.supabase.co` }); });
  const page = await context.newPage();
  // Redirect targets are not re-routed, so judge them separately.
  page.on('request', current => { if (current.redirectedFrom() && !decide(current.method(), current.url(), current.postData() || '').allowed) problems.push('redirect to an unapproved address'); });
  page.on('pageerror', error => problems.push(`page error ${error.message}`));
  page.on('response', response => {
    const { origin, pathname } = new URL(response.url());
    if (![TEST_ORIGIN, API].includes(origin)) return;
    if (deniedBeforeTwoStep(mfa, response.status(), response.request().headers().authorization || '')) return refuse({ category: 'data before two-step', expected: true });
    if (response.status() >= 400) return problems.push(`HTTP ${response.status()} ${pathname}`);
    const key = dataKey(response.url(), response.request().postData() || '');
    if (key && response.ok()) answered.set(key, (answered.get(key) || 0) + 1);
  });
  return { context, page, problems, answered };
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
  const errors = await page.locator('main .error-banner:visible, main .error-message:visible, main .cb-alert:visible, main [role="alert"]:visible').count();
  const reasons = [at(page) !== target && `at ${at(page)}`, !shown && 'content not shown', missing.length && `missing ${missing.join(', ')}`, !enough && 'too little content', !settled && 'still loading', errors && 'error shown'].filter(Boolean);
  record(group, reasons.length ? 'FAIL' : 'PASS', target, reasons.join('; '));
}

async function publicChecks() {
  const group = 'public';
  for (const language of ['en', 'ar']) for (const theme of ['light', 'dark']) {
    const session = await open({ language, theme, group });
    const { context, page, problems } = session;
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
    record(group, problems.length ? 'FAIL' : 'PASS', `no errors ${language}/${theme}`, problems.slice(0, 2).join(' | '));
    await context.close();
  }
  const { context, page } = await open({ group });
  for (const target of ['/agent', '/dashboard', '/barber', '/admin']) {
    await page.goto(TEST_ORIGIN + target, { waitUntil: 'domcontentloaded' });
    record(group, await until(() => ['/', '/login'].includes(at(page)), 10000) ? 'PASS' : 'FAIL', `signed-out ${target} is closed`, at(page));
  }
  await context.close();
}

const readToken = page => page.evaluate(key => JSON.parse(localStorage.getItem(key) || 'null')?.access_token || '', `sb-${TEST_PROJECT}-auth-token`);
async function api(method, address, token, data) {
  if (!decide(method, API + address, data ? JSON.stringify(data) : '').allowed) throw new Error('The check refused its own request.');
  const response = await gate.fetch(API + address, { method, maxRedirects: 0, headers: { apikey: publishableKey, Authorization: `Bearer ${token}`, ...(data ? { 'Content-Type': 'application/json' } : {}) }, ...(data ? { data } : {}) });
  const body = await response.json().catch(() => ({}));
  return { status: response.status(), body };
}

async function roleChecks(role) {
  const account = config.accounts[role];
  const { title: group, login, home, label, pages, foreign, mfa, administrators } = ROLES[role];
  if (!account) return record(group, 'BLOCKED', 'all checks', 'no dedicated automation account');
  if (mfa && !account.totpSecret) return record(group, 'BLOCKED', 'all checks', 'no two-step key');
  verifyRuntime(await runtimeSource(), release);
  const session = await open({ group, mfa });
  const { context, page, problems } = session;
  const check = (name, passed, detail = '') => record(group, passed ? 'PASS' : 'FAIL', name, passed ? '' : detail);
  let token = '';
  try {
    await page.goto(TEST_ORIGIN + login, { waitUntil: 'domcontentloaded' });
    await page.locator('input[type="email"]').fill(account.email);
    await page.locator('input[type="password"]').fill(account.password);
    // One attempt only: never retry a rejected password.
    await page.locator('form button[type="submit"]').click();
    if (!await until(async () => Boolean(await readToken(page)), 25000)) return record(group, 'FAIL', 'signs in', 'no session');
    token = await readToken(page);
    if (mfa) {
      const code = page.locator('input[autocomplete="one-time-code"]');
      const asked = await until(async () => at(page) === '/mfa-setup' && await code.isVisible());
      check('two-step is required', asked, at(page));
      // Never enrol a factor: that would change the account.
      if (!asked) return undefined;
      if (30000 - Date.now() % 30000 < 4000) await page.waitForTimeout(4500);
      await code.fill(totp(account.totpSecret));
      await page.locator('form button[type="submit"]').click();
    }
    if (home && !await until(() => at(page) === home, 25000)) return record(group, 'FAIL', `reaches ${home}`, at(page));
    if (mfa) await until(async () => await readToken(page) !== token, 10000);
    token = await readToken(page);
    const user = await api('GET', '/auth/v1/user', token);
    check('session has the expected role', user.status === 200 && user.body.app_metadata?.role === role && user.body.email === account.email, `status ${user.status}`);
    if (mfa) check('session is two-step verified', JSON.parse(Buffer.from(token.split('.')[1], 'base64url')).aal === 'aal2');
    for (const target of pages) await load(session, group, target);
    if (label) check('workspace shows the role', await until(async () => (await page.locator('.sidebar-user-role').first().innerText()).trim().toLowerCase() === label.toLowerCase()), 'label missing');
    // Expected denials below must not count as data failures.
    const clean = problems.length;
    check('pages loaded without errors or refused requests', !clean, problems.slice(0, 3).join(' | '));
    const boundary = { control: 200 };
    if (administrators !== undefined) boundary.control = (await api('POST', '/rest/v1/rpc/admin_manager_statuses', token, {})).status;
    const list = await api('POST', '/rest/v1/rpc/manage_administrators', token, { p_action: 'list', p_data: { page: 1 } });
    const verdict = administratorsVerdict(Boolean(administrators), { ...boundary, list: list.status, code: `${list.body.message || ''} ${list.body.code || ''}` });
    check(administrators ? 'server allows administrator management' : 'server denies administrator management', !verdict, verdict);
    if (!administrators && home === '/admin') {
      await page.goto(`${TEST_ORIGIN}/admin/users/administrators`, { waitUntil: 'domcontentloaded' });
      check('cannot open administrator management', await until(() => at(page) === '/admin', 10000) && !await page.locator('.administrator-invite-form').count(), at(page));
    }
    for (const target of [foreign, ...(home ? ['/agent'] : [])]) {
      await page.goto(TEST_ORIGIN + target, { waitUntil: 'domcontentloaded' });
      check(`cannot open ${target}`, await until(() => !at(page).startsWith(target), 10000), at(page));
    }
  } catch (error) { record(group, 'FAIL', 'checks completed', error.message.split('\n')[0]); }
  finally {
    if (token) {
      // Revoke only this run's session, then prove it is gone.
      const current = await readToken(page).catch(() => '') || token;
      const ended = await api('POST', '/auth/v1/logout?scope=local', current).catch(() => ({ status: 0 }));
      const after = await api('GET', '/auth/v1/user', current).catch(() => ({ status: 0 }));
      check('session signed out', ended.status === 204 && [401, 403].includes(after.status), `${ended.status}/${after.status}`);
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
  runner: git('rev-parse', 'HEAD'), runnerHasLocalChanges: Boolean(git('status', '--porcelain', '--', 'ops/cloud-test/release-check')),
  totals, byGroup, refusedRequests: refused, results,
};
fs.writeFileSync(path.join(output, `${report.at.replace(/[:.]/g, '')}.json`), JSON.stringify(report, null, 2), { mode: 0o600 });
for (const [key, count] of Object.entries(refused)) console.log(`REFUSED ${key} x${count}`);
process.exitCode = exitCode;
