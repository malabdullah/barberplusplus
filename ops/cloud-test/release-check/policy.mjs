// Default-deny request policy for the hosted Test release check.
// Anything not listed here is refused. Add only reviewed read operations.
import { TEST_ORIGIN, TEST_PROJECT } from './core.mjs';

const API = `https://${TEST_PROJECT}.supabase.co`;
const TABLES = new Set(['audit_logs', 'barbers', 'bookings', 'branches', 'notifications', 'services', 'user_notification_preferences', 'user_settings']);
// Routine -> allowed p_action values; null means the routine takes no action.
const RPCS = {
  admin_manager_statuses: null, count_users_by_role: null, get_managers: null,
  b_wallet: ['status'], barber_availability: ['get'], manager_finances: ['options'],
  shop_settlements: ['shops'], staff_reports: ['options'], subscription_billing: ['businesses', 'detail'],
  manage_administrators: ['list'],
};
const FUNCTIONS = {
  'account-tools': ['sessions', 'status'],
  'customer-auth': ['bookings', 'email-login', 'favourites-list', 'profile'],
  'customer-booking': ['discovery-filters'],
  'invite-barber': ['list'],
  'myfatoorah-subscription': ['read'],
  'upayments-subscription': ['read'],
};
const allow = category => ({ allowed: true, category });
// `expected` refusals are normal app traffic the check deliberately suppresses.
const refuse = (category, expected = false) => ({ allowed: false, category, expected });
const has = (map, key) => Object.hasOwn(map, key);

function parse(body) {
  try { const value = JSON.parse(body || '{}'); return value && typeof value === 'object' && !Array.isArray(value) ? value : null; } catch { return null; }
}

export function decide(method, address, body = '') {
  let url;
  try { url = new URL(address); } catch { return refuse('invalid address'); }
  const read = method === 'GET' || method === 'HEAD';
  if (url.origin === TEST_ORIGIN) {
    if (url.pathname.startsWith('/test-inbox')) return refuse('test inbox');
    if (!url.pathname.startsWith('/test-api/')) return read ? allow('site') : refuse('site write');
    const name = url.pathname.slice('/test-api/'.length);
    if (name === 'get-kuwait-governorates' && method === 'GET') return allow('function read');
    if (method !== 'POST' || !has(FUNCTIONS, name)) return refuse('function');
    const data = parse(body);
    return data && FUNCTIONS[name].includes(data.action) ? allow(data.action === 'email-login' ? 'sign-in' : 'function read') : refuse('function action');
  }
  if (url.origin === API) {
    const { pathname } = url;
    if (method === 'OPTIONS') return allow('preflight');
    if (pathname.startsWith('/auth/v1/')) {
      if (read && ['/auth/v1/settings', '/auth/v1/user'].includes(pathname)) return allow('auth read');
      if (method === 'POST' && pathname === '/auth/v1/token' && ['password', 'refresh_token'].includes(url.searchParams.get('grant_type'))) return allow('sign-in');
      if (method === 'POST' && /^\/auth\/v1\/factors\/[0-9a-f-]{36}\/(challenge|verify)$/.test(pathname)) return allow('two-step');
      if (method === 'POST' && pathname === '/auth/v1/logout' && url.searchParams.get('scope') === 'local') return allow('sign-out');
      return refuse('auth');
    }
    if (pathname.startsWith('/rest/v1/rpc/')) {
      const name = pathname.slice('/rest/v1/rpc/'.length);
      if (method !== 'POST' || !has(RPCS, name)) return refuse('routine');
      const data = parse(body);
      if (!data) return refuse('routine');
      return RPCS[name] === null ? (has(data, 'p_action') ? refuse('routine action') : allow('routine read'))
        : RPCS[name].includes(data.p_action) ? allow('routine read') : refuse('routine action');
    }
    if (pathname.startsWith('/rest/v1/')) {
      const table = pathname.slice('/rest/v1/'.length);
      if (method === 'POST' && table === 'logs') return refuse('activity log', true);
      return read && TABLES.has(table) ? allow('table read') : refuse(read ? 'table' : 'table write');
    }
    if (read && pathname.startsWith('/storage/v1/object/public/')) return allow('image');
    return refuse('backend');
  }
  if (read && ['https://fonts.googleapis.com', 'https://fonts.gstatic.com'].includes(url.origin)) return refuse('web font', true);
  return refuse('other host');
}
