// Default-deny request policy for the hosted Test release check.
// Anything not listed for the role is refused. Add only reviewed operations.
import { TEST_ORIGIN, TEST_PROJECT } from './core.mjs';

const API = `https://${TEST_PROJECT}.supabase.co`;
const STAFF_TABLES = ['barbers', 'bookings', 'branches', 'notifications', 'services', 'user_notification_preferences', 'user_settings'];
const DENIAL = { manage_administrators: ['list'] };
// Routine -> allowed p_action values; null means the routine takes no action.
// Function -> allowed actions. invite-barber:list also counts against a rate limit.
const SCOPES = {
  public: { tables: [], rpcs: {}, functions: { 'customer-booking': ['discovery-filters'] } },
  // For a stored customer these reads never create a profile.
  customer: { tables: [], rpcs: { ...DENIAL, b_wallet: ['status'] }, functions: { 'account-tools': ['sessions', 'status'], 'customer-auth': ['bookings', 'favourites-list', 'profile'], 'customer-booking': ['discovery-filters'] } },
  barber: { tables: STAFF_TABLES, rpcs: { ...DENIAL, barber_availability: ['get'], staff_reports: ['options'] }, functions: {} },
  manager: { tables: STAFF_TABLES, rpcs: { ...DENIAL, manager_finances: ['options'], shop_settlements: ['shops'], staff_reports: ['options'], subscription_billing: ['businesses', 'detail'] }, functions: { 'invite-barber': ['list'], 'myfatoorah-subscription': ['read'] } },
  agent: { tables: [...STAFF_TABLES, 'audit_logs'], rpcs: { ...DENIAL, admin_manager_statuses: null, count_users_by_role: null, get_managers: null, subscription_billing: ['businesses'] }, functions: {} },
  admin: { tables: [...STAFF_TABLES, 'audit_logs'], rpcs: { ...DENIAL, admin_manager_statuses: null, count_users_by_role: null, get_managers: null }, functions: {} },
};
export const PLATFORM = ['agent', 'admin'];
const PUBLIC_SEARCH = ['discovery-filters', 'discovery-search'];
const allow = category => ({ allowed: true, category });
// `expected` refusals are normal app traffic the check deliberately suppresses.
const refuse = (category, expected = false) => ({ allowed: false, category, expected });
const has = (map, key) => Object.hasOwn(map, key);

function parse(body) {
  try { const value = JSON.parse(body || '{}'); return value && typeof value === 'object' && !Array.isArray(value) ? value : null; } catch { return null; }
}

// The assurance level comes from the request's own token, never from timing.
export function assurance(authorization = '') {
  try { return JSON.parse(Buffer.from(authorization.replace(/^Bearer /i, '').split('.')[1], 'base64url')).aal || ''; } catch { return ''; }
}

// scope: { role, email, signIn, aal }. `signIn` is true only while the one
// permitted password attempt for the reserved identity is still unused.
export function decide(method, address, body = '', { role = 'public', email = '', signIn = false, aal = '', bearer = false } = {}) {
  let url;
  try { url = new URL(address); } catch { return refuse('invalid address'); }
  if (!has(SCOPES, role)) return refuse('unknown role');
  const scope = SCOPES[role];
  const read = method === 'GET' || method === 'HEAD';
  const platform = PLATFORM.includes(role);
  const beforeTwoStep = platform && aal !== 'aal2';
  const reserved = data => Boolean(signIn && email && data && typeof data.email === 'string' && data.email.trim().toLowerCase() === email);
  if (url.origin === TEST_ORIGIN) {
    if (url.pathname.startsWith('/test-inbox')) return refuse('test inbox');
    if (!url.pathname.startsWith('/test-api/')) return read ? allow('site') : refuse('site write');
    const name = url.pathname.slice('/test-api/'.length);
    const data = parse(body);
    if (method !== 'POST' || !data) return refuse('function');
    if (name === 'customer-auth' && data.action === 'email-login') return role === 'customer' && reserved(data) ? allow('sign-in') : refuse('sign-in');
    // Customer mode can create a profile for a staff account on first read.
    if (['barber', 'manager'].includes(role) && name === 'customer-auth' && ['profile', 'favourites-list'].includes(data.action)) return refuse('staff customer mode', true);
    // Work-only roles browse shops as guests: shop search must go without their token.
    if (platform && name === 'customer-booking' && PUBLIC_SEARCH.includes(data.action)) return bearer ? refuse('work token on shop search') : allow('guest shop search');
    if (beforeTwoStep) return refuse('function before two-step');
    return has(scope.functions, name) && scope.functions[name].includes(data.action) ? allow('function read') : refuse('function action');
  }
  if (url.origin === API) {
    const { pathname } = url;
    if (pathname.startsWith('/auth/v1/')) {
      if (read && ['/auth/v1/settings', '/auth/v1/user'].includes(pathname)) return allow('auth read');
      if (method !== 'POST' || role === 'public') return refuse('auth');
      if (pathname === '/auth/v1/token') {
        const grant = url.searchParams.get('grant_type');
        if (grant === 'refresh_token') return allow('session refresh');
        return grant === 'password' && reserved(parse(body)) ? allow('sign-in') : refuse('sign-in');
      }
      if (/^\/auth\/v1\/factors\/[0-9a-f-]{36}\/(challenge|verify)$/.test(pathname)) return platform && aal === 'aal1' ? allow('two-step') : refuse('two-step');
      return pathname === '/auth/v1/logout' && url.searchParams.get('scope') === 'local' ? allow('sign-out') : refuse('auth');
    }
    if (pathname.startsWith('/rest/v1/rpc/')) {
      const name = pathname.slice('/rest/v1/rpc/'.length);
      const data = parse(body);
      if (beforeTwoStep && name !== 'admin_manager_statuses') return refuse('routine before two-step');
      if (method !== 'POST' || !data || !has(scope.rpcs, name)) return refuse('routine');
      return scope.rpcs[name] === null ? (has(data, 'p_action') ? refuse('routine action') : allow('routine read'))
        : scope.rpcs[name].includes(data.p_action) ? allow('routine read') : refuse('routine action');
    }
    if (pathname.startsWith('/rest/v1/')) {
      const table = pathname.slice('/rest/v1/'.length);
      if (method === 'POST' && table === 'logs') return refuse('activity log', true);
      if (beforeTwoStep && table !== 'user_settings') return refuse('table before two-step');
      return read && scope.tables.includes(table) ? allow('table read') : refuse(read ? 'table' : 'table write');
    }
    if (read && pathname.startsWith('/storage/v1/object/public/')) return allow('image');
    return refuse('backend');
  }
  if (read && ['https://fonts.googleapis.com', 'https://fonts.gstatic.com'].includes(url.origin)) return refuse('web font', true);
  return refuse('other host');
}
