// Pure helpers for the hosted Test release check. No network or browser access.
import { createHmac } from 'node:crypto';

export const TEST_ORIGIN = 'https://barber-test.alabdullah-cs.workers.dev';
export const TEST_PROJECT = 'qvkucvcjmojjbphlzlks';

// Stored Auth role -> workspace. Stored `agent` is the ordinary Admin.
export const ROLES = {
  customer: { login: '/customer/sign-in', home: '/customer', pages: ['/customer/account', '/customer/favourites', '/customer/sessions'] },
  barber: { login: '/login', home: '/barber', pages: ['/barber', '/barber/bookings', '/barber/availability', '/barber/performance'] },
  manager: { login: '/login', home: '/dashboard', pages: ['/dashboard', '/dashboard/bookings', '/dashboard/services', '/dashboard/barbers', '/dashboard/reports', '/dashboard/finances', '/dashboard/settlements', '/dashboard/billing'] },
  agent: { login: '/login', home: '/admin', mfa: true, pages: ['/admin', '/admin/users', '/admin/users/barbers', '/admin/analytics', '/admin/audit/activity', '/admin/subscriptions'] },
  admin: { login: '/login', home: '/admin', mfa: true, pages: ['/admin', '/admin/users/administrators', '/admin/settlements', '/admin/configuration/locations'] },
};

export function normalizeConfig(raw) {
  if (raw?.appUrl !== TEST_ORIGIN || raw?.projectRef !== TEST_PROJECT) throw new Error('Refusing to run: the private file is not for hosted Test.');
  if (!raw.accessPassword) throw new Error('The private file has no Test access password.');
  const accounts = { ...raw.accounts };
  // Older credentials.json files hold one shared staff password.
  if (!raw.accounts && raw.staffPassword) {
    for (const role of ['barber', 'manager', 'agent', 'admin']) accounts[role] = { email: `${role}@barber.test`, password: raw.staffPassword };
  }
  for (const [role, account] of Object.entries(accounts)) {
    if (!Object.hasOwn(ROLES, role)) throw new Error(`Unknown role in the private file: ${role}`);
    if (!account?.email || !account?.password) throw new Error(`Incomplete account for role: ${role}`);
    if (!account.email.endsWith('.test')) throw new Error(`Only synthetic .test accounts are allowed: ${role}`);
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

// Blocks direct table, storage and account writes. RPCs and Functions stay
// reachable because the pages read through them.
export function isBlockedWrite(method, url) {
  const { hostname, pathname } = new URL(url);
  if (hostname !== `${TEST_PROJECT}.supabase.co` || ['GET', 'HEAD', 'OPTIONS'].includes(method)) return false;
  if (pathname.startsWith('/storage/v1/')) return true;
  if (pathname.startsWith('/rest/v1/')) return !pathname.startsWith('/rest/v1/rpc/');
  if (pathname.startsWith('/auth/v1/')) return !/^\/auth\/v1\/(token|factors\/[^/]+\/(challenge|verify))$/.test(pathname);
  return false;
}

export const isForbiddenHost = url => {
  const { hostname } = new URL(url);
  return /(^|\.)(barberplusplus\.com|malabdullah\.cloud)$/.test(hostname);
};

export function redact(text, secrets) {
  return secrets.filter(Boolean).reduce((value, secret) => value.split(secret).join('[redacted]'), String(text)).replace(/[\w.+-]+@[\w.-]+/g, '[email]').slice(0, 160);
}

export function summarize(results) {
  const count = status => results.filter(result => result.status === status).length;
  const totals = { PASS: count('PASS'), FAIL: count('FAIL'), BLOCKED: count('BLOCKED') };
  return { totals, exitCode: totals.FAIL ? 1 : totals.BLOCKED || !totals.PASS ? 2 : 0 };
}
