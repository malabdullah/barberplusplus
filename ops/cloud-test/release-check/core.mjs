// Pure helpers for the hosted Test release check. No network or browser access.
import { createHmac } from 'node:crypto';

export const TEST_ORIGIN = 'https://barber-test.alabdullah-cs.workers.dev';
export const TEST_PROJECT = 'qvkucvcjmojjbphlzlks';
export const RESERVATION = 'hosted-test-release-check';

const page = (path, ready, data = [], extra = {}) => ({ path, ready, data, ...extra });

// Keys are stored Auth roles. Stored `agent` is the ordinary Admin and stored
// `admin` is the Super Admin. `data` lists responses that must succeed.
export const ROLES = {
  customer: { title: 'Customer', login: '/customer/sign-in', foreign: '/dashboard', pages: [
    page('/customer/account', '.ca-account-layout', ['customer-auth:profile', 'customer-auth:bookings']),
    page('/customer/favourites', '.ca-account-heading', ['customer-auth:favourites-list', 'customer-booking:catalog']),
    page('/customer/sessions', '.account-session-current', ['account-tools:sessions']),
  ] },
  barber: { title: 'Barber', login: '/login', home: '/barber', label: 'Barber', foreign: '/admin', pages: [
    page('/barber', '.dashboard-metrics', ['table:bookings']),
    page('/barber/bookings', '.barber-bookings-page .calendar-grid', ['table:bookings']),
    page('/barber/availability', '.availability-page .schedule-card', ['rpc:barber_availability']),
    page('/barber/performance', '.reports-page .reports-heading', ['rpc:staff_reports']),
  ] },
  manager: { title: 'Manager', login: '/login', home: '/dashboard', label: 'Manager', foreign: '/admin', pages: [
    page('/dashboard', '.dashboard-metrics', ['table:branches', 'table:bookings']),
    page('/dashboard/bookings', '.manager-bookings-page .calendar-grid', ['table:bookings']),
    page('/dashboard/services', '.services-page .services-toolbar', ['table:services']),
    page('/dashboard/barbers', '.barbers-page .barber-invitations', ['table:barbers', 'invite-barber:list']),
    page('/dashboard/reports', '.reports-page .reports-heading', ['rpc:staff_reports']),
    page('/dashboard/finances', '.finances-page .finance-tabs', ['rpc:manager_finances']),
    page('/dashboard/settlements', '.settlement-page .settlement-toolbar', ['rpc:shop_settlements']),
    page('/dashboard/billing', '.manager-billing .subscription-main', ['rpc:subscription_billing']),
  ] },
  agent: { title: 'Admin', login: '/login', home: '/admin', label: 'Admin', foreign: '/dashboard', mfa: true, administrators: false, pages: [
    page('/admin', '.admin-metrics-grid', ['rpc:count_users_by_role', 'table:user_settings']),
    page('/admin/users', '.admin-cards-grid'),
    page('/admin/users/barbers', '.admin-roster-page .admin-table-container', ['table:barbers']),
    page('/admin/analytics', '.analytics-charts-grid', ['table:bookings'], { atLeast: ['.analytics-metrics-grid > *', 4] }),
    page('/admin/audit/activity', '.audit-page .audit-toolbar', ['table:audit_logs']),
    page('/admin/subscriptions', '.billing-foundation .subscription-main', ['rpc:subscription_billing']),
  ] },
  admin: { title: 'Super Admin', login: '/login', home: '/admin', label: 'Super Admin', foreign: '/dashboard', mfa: true, administrators: true, pages: [
    page('/admin', '.admin-metrics-grid', ['rpc:count_users_by_role', 'table:user_settings']),
    page('/admin/users/administrators', '.administrator-invite-form', ['rpc:manage_administrators']),
  ] },
};

export function releaseArgument(value) {
  if (!/^[0-9a-f]{40}$/.test(value || '')) throw new Error('Pass --release=<full 40-character commit deployed to hosted Test>.');
  return value;
}

// Throws on any mismatch, so no role credential is used on a wrong deployment.
export function verifyRuntime(source, release) {
  let runtime;
  try { runtime = JSON.parse(source.match(/Object\.freeze\((\{.*\})\);?\s*$/s)[1]); } catch { throw new Error('PREFLIGHT: the runtime configuration is unreadable.'); }
  const expected = { environment: 'cloud-test', appUrl: TEST_ORIGIN, supabaseUrl: `https://${TEST_PROJECT}.supabase.co`, cloudTestProjectRef: TEST_PROJECT, release };
  for (const [key, value] of Object.entries(expected)) if (runtime[key] !== value) throw new Error(`PREFLIGHT: ${key} is not the expected hosted Test value.`);
}

export function verifyGate({ closedStatus, openStatus, url, cookies }) {
  if (closedStatus !== 401) throw new Error('PREFLIGHT: the Test access gate is not closed to anonymous visitors.');
  if (openStatus !== 200 || new URL(url).origin !== TEST_ORIGIN) throw new Error('PREFLIGHT: the Test access gate did not accept the private credential.');
  const host = new URL(TEST_ORIGIN).hostname;
  const gate = cookies.filter(cookie => cookie.name === 'barber_test_access');
  if (gate.length !== 1 || gate[0].domain !== host || !gate[0].httpOnly || !gate[0].secure || !gate[0].value) throw new Error('PREFLIGHT: the Test access cookie is invalid.');
  return gate;
}

export function normalizeConfig(raw) {
  if (raw?.appUrl !== TEST_ORIGIN || raw?.projectRef !== TEST_PROJECT) throw new Error('Refusing to run: the private file is not for hosted Test.');
  if (raw.reservedFor !== RESERVATION) throw new Error(`The private file must be reserved for ${RESERVATION}.`);
  if (!raw.accessPassword) throw new Error('The private file has no Test access password.');
  const accounts = raw.accounts || {};
  for (const [role, account] of Object.entries(accounts)) {
    if (!Object.hasOwn(ROLES, role)) throw new Error(`Unknown role in the private file: ${role}`);
    if (!account?.email || !account?.password) throw new Error(`Incomplete account for role: ${role}`);
    // Dedicated identities only; a shared or owner login never matches.
    if (!new RegExp(`^release-check-${role}-\\d+@example\\.test$`).test(account.email)) throw new Error(`Not a dedicated automation account: ${role}`);
    if (!/^[0-9a-f-]{36}$/.test(account.userId || '')) throw new Error(`Missing reserved userId for role: ${role}`);
  }
  return { accessUsername: raw.accessUsername || 'tester', accessPassword: raw.accessPassword, accounts };
}

export function totp(secret, now = Date.now()) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const clean = secret.replace(/[\s=]/g, '').toUpperCase();
  if (!clean || [...clean].some(char => !alphabet.includes(char))) throw new Error('Invalid two-step key.');
  const bits = [...clean].map(char => alphabet.indexOf(char).toString(2).padStart(5, '0')).join('');
  const key = Buffer.from(bits.match(/.{8}/g).map(byte => parseInt(byte, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(now / 30000)));
  const hash = createHmac('sha1', key).update(counter).digest();
  return String((hash.readUInt32BE(hash[19] & 15) & 0x7fffffff) % 1000000).padStart(6, '0');
}

// Name a response the way page requirements refer to it.
export function dataKey(address, body = '') {
  const { pathname } = new URL(address);
  if (pathname.startsWith('/rest/v1/rpc/')) return `rpc:${pathname.slice(13)}`;
  if (pathname.startsWith('/rest/v1/')) return `table:${pathname.slice(9)}`;
  if (!pathname.startsWith('/test-api/')) return '';
  let action = '';
  try { action = JSON.parse(body).action || ''; } catch { /* Unnamed calls never satisfy a requirement. */ }
  return `${pathname.slice(10)}:${action}`;
}

// The only excused refusal: a platform role's settings read before two-step,
// answered with the documented denial. Returns a problem, or '' when correct.
export function beforeTwoStepProblem({ method, pathname, status, body }) {
  if (status >= 200 && status < 300) return `protected data answered before two-step: ${pathname}`;
  const named = method === 'GET' && pathname === '/rest/v1/user_settings' && status === 403 && body?.code === '42501' && body?.message === 'ADMIN_MFA_REQUIRED';
  return named ? '' : `unexpected answer before two-step: HTTP ${status} ${pathname}`;
}

// The Super Admin boundary, judged from server answers for one live session.
export function administratorsVerdict(allowed, { control, list, body }) {
  if (control !== 200) return 'control request failed, so the boundary is unproven';
  if (allowed) return list === 200 && Array.isArray(body?.users) ? '' : `expected access, got ${list}`;
  return list === 403 && body?.code === '42501' && body?.message === 'SUPER_ADMIN_REQUIRED' ? '' : `expected SUPER_ADMIN_REQUIRED, got ${list}`;
}

export function redact(text, secrets) {
  return secrets.filter(Boolean).reduce((value, secret) => value.split(secret).join('[redacted]'), String(text))
    .replace(/[\w.+-]+@[\w.-]+/g, '[email]').replace(/eyJ[\w-]+\.[\w-]+\.[\w-]+/g, '[token]').slice(0, 160);
}

export function summarize(results) {
  const empty = () => ({ PASS: 0, FAIL: 0, BLOCKED: 0 });
  const totals = empty(); const byGroup = {};
  for (const { group, status } of results) { totals[status] += 1; (byGroup[group] ||= empty())[status] += 1; }
  return { totals, byGroup, exitCode: totals.FAIL ? 1 : totals.BLOCKED || !totals.PASS ? 2 : 0 };
}
