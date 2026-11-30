// Hosted Test release check. Signs in and views pages; see README.md.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { chromium, request } from '@playwright/test';
import { ROLES, TEST_ORIGIN, TEST_PROJECT, isBlockedWrite, isForbiddenHost, normalizeConfig, redact, summarize, totp } from './core.mjs';

const argument = name => process.argv.find(value => value.startsWith(`--${name}=`))?.slice(name.length + 3);
const root = path.dirname(path.resolve(execFileSync('git', ['rev-parse', '--git-common-dir'], { encoding: 'utf8' }).trim()));
const file = process.env.BARBER_TEST_CHECK_FILE || path.join(root, '.cloud-test/release-check.json');
if (!fs.existsSync(file)) throw new Error('Private Test file not found. Set BARBER_TEST_CHECK_FILE or see ops/cloud-test/release-check/README.md.');
if (fs.statSync(file).mode & 0o077) throw new Error('The private Test file must be readable only by its owner (chmod 600).');
const config = normalizeConfig(JSON.parse(fs.readFileSync(file, 'utf8')));
const secrets = [config.accessPassword, ...Object.values(config.accounts).flatMap(account => [account.password, account.totpSecret])];

const results = [];
const record = (status, name, detail = '') => {
  const result = { status, name, detail: redact(detail, secrets) };
  results.push(result);
  console.log(`${status.padEnd(7)} ${name}${result.detail ? ` (${result.detail})` : ''}`);
};
const check = (name, passed, detail) => record(passed ? 'PASS' : 'FAIL', name, detail);
const at = page => new URL(page.url()).pathname;

const gate = await request.newContext();
const entry = await gate.get(TEST_ORIGIN, { headers: { Authorization: `Basic ${Buffer.from(`${config.accessUsername}:${config.accessPassword}`).toString('base64')}` }, maxRedirects: 0 });
if (!entry.ok()) throw new Error(`The Test access gate answered ${entry.status()}.`);
const cookies = (await gate.storageState()).cookies.filter(cookie => cookie.name === 'barber_test_access');
const browser = await chromium.launch();

async function open() {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await context.addCookies(cookies);
  const problems = [];
  await context.route('**/*', route => {
    const url = route.request().url();
    if (!/^https?:/.test(url)) return route.continue();
    if (isForbiddenHost(url)) { problems.push('request to a production host blocked'); return route.abort(); }
    return isBlockedWrite(route.request().method(), url) ? route.abort() : route.continue();
  });
  const page = await context.newPage();
  page.on('pageerror', error => problems.push(error.message));
  page.on('response', response => { if (response.status() >= 500) problems.push(`HTTP ${response.status()} ${new URL(response.url()).pathname}`); });
  return { context, page, problems };
}
async function visit(page, target) {
  await page.goto(TEST_ORIGIN + target, { waitUntil: 'domcontentloaded' });
  await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(1500);
}

async function publicChecks() {
  const { context, page, problems } = await open();
  const runtime = await (await context.request.get(`${TEST_ORIGIN}/runtime-config.js`)).text();
  const release = runtime.match(/"release":"([0-9a-f]+)"/)?.[1] || 'unknown';
  check('runs on the Test project', runtime.includes(TEST_PROJECT) && runtime.includes('"cloud-test"'));
  const expected = argument('release');
  if (expected) check('expected release', /^[0-9a-f]{7,40}$/.test(expected) && release.startsWith(expected), release.slice(0, 7));
  else console.log(`INFO    release ${release.slice(0, 7)}`);
  for (const language of ['en', 'ar']) for (const theme of ['light', 'dark']) {
    await page.addInitScript(([l, t]) => { localStorage.setItem('barber-language', l); localStorage.setItem('barber-theme', t); }, [language, theme]);
    for (const target of ['/', '/book', '/for-shops', '/support', '/privacy', '/login', '/customer/sign-in']) {
      await visit(page, target);
      const state = await page.evaluate(() => ({ dir: document.documentElement.dir, theme: document.documentElement.dataset.theme, text: document.body.innerText.length }));
      check(`public ${target} ${language}/${theme}`, at(page) === target && state.text > 100 && state.dir === (language === 'ar' ? 'rtl' : 'ltr') && state.theme === theme, `${at(page)} ${state.dir} ${state.theme}`);
    }
    await visit(page, '/book');
    const contacts = await page.$$eval('footer a[href^="mailto:"]', links => links.map(link => link.getAttribute('href')));
    check(`footer contact ${language}/${theme}`, contacts.length === 1 && contacts[0] === 'mailto:support@barberplusplus.com');
  }
  for (const target of ['/agent', '/dashboard', '/barber', '/admin']) {
    await visit(page, target);
    check(`signed-out ${target} is closed`, ['/', '/login'].includes(at(page)), at(page));
  }
  check('public pages have no errors', !problems.length, problems.slice(0, 2).join(' | '));
  await context.close();
}

async function roleChecks(role) {
  const account = config.accounts[role];
  const { login, home, pages, mfa } = ROLES[role];
  if (!account) return record('BLOCKED', `${role} checks`, 'no account in the private file');
  const { context, page, problems } = await open();
  try {
    await visit(page, login);
    await page.locator('input[type="email"]').fill(account.email);
    await page.locator('input[type="password"]').fill(account.password);
    await page.locator('form button[type="submit"]').click();
    // One attempt only: never retry a rejected password.
    await page.waitForURL(url => url.pathname !== login, { timeout: 25000 }).catch(() => {});
    await page.waitForTimeout(2500);
    if (at(page) === login) return record('FAIL', `${role} signs in`, 'still on the sign-in page');
    if (at(page) === '/mfa-setup') {
      const code = page.locator('input[autocomplete="one-time-code"]');
      await code.waitFor({ timeout: 10000 }).catch(() => {});
      // Never enrol a factor: that would change the shared account.
      if (!account.totpSecret || !await code.count()) return record('BLOCKED', `${role} two-step`, account.totpSecret ? 'no verified factor to use' : 'no two-step key in the private file');
      if (30000 - Date.now() % 30000 < 4000) await page.waitForTimeout(4500);
      await code.fill(totp(account.totpSecret));
      await page.locator('form button[type="submit"]').click();
      await page.waitForURL(url => url.pathname !== '/mfa-setup', { timeout: 20000 }).catch(() => {});
    } else if (mfa) return record('FAIL', `${role} requires two-step`, at(page));
    // Customers may return to booking; opening the first page proves the session.
    if (role !== 'customer') check(`${role} reaches ${home}`, at(page).startsWith(home), at(page));
    for (const target of pages) {
      await visit(page, target);
      const text = (await page.locator('main').first().innerText().catch(() => '')).trim();
      check(`${role} ${target}`, at(page) === target && text.length > 40, at(page));
    }
    const foreign = role === 'customer' ? '/dashboard' : home === '/admin' ? '/dashboard' : '/admin';
    await visit(page, foreign);
    check(`${role} cannot open ${foreign}`, !at(page).startsWith(foreign), at(page));
    if (role !== 'customer') { await visit(page, '/agent'); check(`${role} /agent is retired`, at(page).startsWith(home), at(page)); }
    check(`${role} pages have no errors`, !problems.length, problems.slice(0, 2).join(' | '));
  } catch (error) { record('FAIL', `${role} checks`, error.message.split('\n')[0]); }
  finally { await context.close(); }
}

try {
  await publicChecks();
  for (const role of Object.keys(ROLES)) await roleChecks(role);
} finally { await browser.close(); await gate.dispose(); }
const { totals, exitCode } = summarize(results);
console.log(`\n${totals.PASS} passed, ${totals.FAIL} failed, ${totals.BLOCKED} blocked`);
const output = path.join(root, '.cloud-test/release-checks');
fs.mkdirSync(output, { recursive: true });
fs.writeFileSync(path.join(output, `${new Date().toISOString().replace(/[:.]/g, '')}.json`), JSON.stringify({ at: new Date().toISOString(), totals, results }, null, 2), { mode: 0o600 });
process.exitCode = exitCode;
