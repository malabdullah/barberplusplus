const encoder = new TextEncoder();
// iOS installs icons outside Safari's authenticated cookie context. Only these
// public branding files may bypass the Test gate; application assets never do.
const installAssets = new Map([
  ['/apple-touch-icon.png', 'image/png'],
  ['/apple-touch-icon-v2.png', 'image/png'],
  ['/icon-192.png', 'image/png'],
  ['/icon-512.png', 'image/png'],
  ['/site.webmanifest', 'application/manifest+json'],
]);
const functions = new Set(['admin-accounts', 'customer-account-deletion', 'staff-reports', 'account-tools', 'admin-push', 'customer-announcements', 'booking-share', 'customer-auth', 'customer-booking', 'admin-password-reset', 'auth-rate-limiter', 'invite-barber', 'get-kuwait-governorates', 'cloud-test-inbox', 'myfatoorah-subscription', 'b-wallet']);

async function digest(value) {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value)));
}
async function equal(a, b) {
  const [left, right] = await Promise.all([digest(a), digest(b)]);
  let difference = 0;
  for (let i = 0; i < left.length; i++) difference |= left[i] ^ right[i];
  return difference === 0;
}

// Test-only error reports from the website. The browser sends them here, behind
// the Test gate, and this relay forwards them only to the configured Sentry
// project, so visitors' addresses never reach Sentry and nobody can use the
// gateway to send anything else.
const SENTRY_DSN = /^https:\/\/([0-9a-f]{32})@(o\d+\.ingest(?:\.[a-z]{2})?\.sentry\.io)\/(\d+)$/;
const MAX_REPORT_BYTES = 256 * 1024;
async function readLimited(request) {
  if (Number(request.headers.get('content-length') || 0) > MAX_REPORT_BYTES || !request.body) return null;
  const reader = request.body.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const {done, value} = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MAX_REPORT_BYTES) { await reader.cancel(); return null; }
    chunks.push(value);
  }
  const body = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { body.set(chunk, offset); offset += chunk.length; }
  return body;
}
async function relayErrorReport(request, env) {
  const dsn = (env.SENTRY_DSN_WEB || '').trim();
  const target = SENTRY_DSN.exec(dsn);
  if (!target || request.method !== 'POST') return new Response('Not found', {status:404});
  const body = await readLimited(request);
  if (!body) return new Response('Too large', {status:413});
  let header;
  try {
    const end = body.indexOf(10);
    header = JSON.parse(new TextDecoder().decode(end === -1 ? body : body.subarray(0, end)));
  } catch { return new Response('Bad report', {status:400}); }
  if (header?.dsn !== dsn) return new Response('Unknown project', {status:403});
  const [, , host, project] = target;
  const upstream = await fetch(`https://${host}/api/${project}/envelope/`, {
    method:'POST', body, headers:{'Content-Type':'application/x-sentry-envelope'}, signal:AbortSignal.timeout(10000),
  }).catch(() => null);
  if (!upstream) return new Response(null, {status:502});
  // Pass Sentry's rate limits back so the browser SDK backs off.
  const headers = new Headers();
  for (const name of ['x-sentry-rate-limits', 'retry-after']) {
    const value = upstream.headers.get(name);
    if (value) headers.set(name, value);
  }
  return new Response(null, {status:upstream.status, headers});
}

export default {
  async fetch(request, env) {
    if (!env.TEST_ACCESS_PASSWORD || !env.CLOUD_TEST_ACCESS_KEY) return new Response('Test setup is incomplete.', {status:503});
    const url = new URL(request.url);
    if (url.origin !== env.APP_URL) return new Response('Unknown test origin.', {status:404});
    if (['GET', 'HEAD'].includes(request.method) && installAssets.has(url.pathname)) {
      const asset = await env.ASSETS.fetch(new Request(request.url, {method:request.method}));
      const type = asset.headers.get('content-type')?.split(';')[0];
      const expected = installAssets.get(url.pathname);
      // SPA fallback HTML must never escape through a missing icon/manifest.
      const validType = expected === 'image/png' ? type === expected
        : ['application/manifest+json', 'application/json', 'application/octet-stream'].includes(type);
      if (!asset.ok || !validType) return new Response('Branding asset unavailable.', {status:404});
      const result = new Response(request.method === 'HEAD' ? null : asset.body, asset);
      result.headers.delete('Set-Cookie');
      result.headers.set('Content-Type', expected);
      result.headers.set('Cache-Control', 'no-store');
      result.headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
      result.headers.set('X-Content-Type-Options', 'nosniff');
      result.headers.set('Referrer-Policy', 'no-referrer');
      return result;
    }
    // The payment return may stay in Safari or Chrome. A user-tapped
    // cross-origin App Link can reopen the Test app without any payment data.
    if (url.pathname === '/payments/open-app' && ['GET', 'HEAD'].includes(request.method)
        && !url.search && !url.hash) {
      return new Response(request.method === 'HEAD' ? null : '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Open Barber++ Test</title><main><h1>Open Barber++ Test</h1><p>The app checks the payment when it opens.</p><a href="https://barber-open-test.alabdullah-cs.workers.dev/payments/return">Open the Test app</a> · <a href="/customer/account">Use the Test website</a></main></html>', {headers:{
        'Content-Type':'text/html; charset=utf-8', 'Cache-Control':'no-store', 'Referrer-Policy':'no-referrer',
        'Content-Security-Policy':"default-src 'none'; base-uri 'none'; frame-ancestors 'none'",
        'X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow, noarchive',
      }});
    }
    const cookie = Array.from(await digest(`barber-test-session:${env.TEST_ACCESS_PASSWORD}`), x => x.toString(16).padStart(2, '0')).join('');
    const suppliedCookie = request.headers.get('cookie')?.match(/(?:^|;\s*)barber_test_access=([^;]*)/)?.[1] || '';
    const basic = `Basic ${btoa(`tester:${env.TEST_ACCESS_PASSWORD}`)}`;
    const authenticated = await equal(suppliedCookie, cookie) || await equal(request.headers.get('authorization') || '', basic);
    if (!authenticated) return new Response('Barber++ private test website', {
      status:401, headers:{'WWW-Authenticate':'Basic realm="Barber++ Test", charset="UTF-8"','Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow, noarchive'},
    });
    let response;
    const bookingReturn = ['/book', '/customer/wallet'].includes(url.pathname) && ['GET', 'HEAD'].includes(request.method)
      && /^return(?:[?]|$)/.test(url.searchParams.get('payment') || '');
    if (bookingReturn && url.search !== '?payment=return') {
      // The payment gateway appends its own query, even when the configured return URL
      // already has one. Browser storage and the server verify the payment.
      response = new Response(null, {status:303,headers:{Location:`${env.APP_URL}${url.pathname}?payment=return`}});
    } else if (url.pathname.startsWith('/test-api/') || url.pathname === '/test-inbox') {
      if (request.headers.get('origin') && request.headers.get('origin') !== env.APP_URL) return new Response('Forbidden', {status:403});
      const name = url.pathname === '/test-inbox' ? 'cloud-test-inbox' : url.pathname.slice('/test-api/'.length);
      if (!functions.has(name) || !['GET', 'POST', 'OPTIONS'].includes(request.method)
        || name === 'get-kuwait-governorates' && request.method !== 'GET') return new Response('Not found', {status:404});
      const headers = new Headers({'apikey':env.SUPABASE_PUBLISHABLE_KEY,'x-cloud-test-key':env.CLOUD_TEST_ACCESS_KEY,'Origin':env.APP_URL});
      const walletNative = ['customer-booking','b-wallet'].includes(name) && request.headers.get('x-barber-native-wallet') === '1';
      if (walletNative) headers.set('x-barber-native-wallet', '1');
      else if (name === 'customer-booking') headers.set('x-barber-test-web', '1');
      for (const field of ['authorization', 'content-type']) {
        const value = request.headers.get(field);
        if (value && !(field === 'authorization' && value.startsWith('Basic '))) headers.set(field, value);
      }
      response = await fetch(`${env.SUPABASE_URL}/functions/v1/${name}${url.search}`, {
        method:request.method,headers,body:['GET','HEAD'].includes(request.method) ? undefined : request.body,
        redirect:'manual',signal:AbortSignal.timeout(25000),
      });
    } else if (url.pathname === '/test-monitoring') {
      if (request.headers.get('origin') && request.headers.get('origin') !== env.APP_URL) return new Response('Forbidden', {status:403});
      response = await relayErrorReport(request, env);
    } else if (url.pathname === '/robots.txt') {
      response = new Response('User-agent: *\nDisallow: /\n');
    } else {
      // Credentials and test cookies are never sent to the static asset service.
      const assetUrl = new URL(request.url);
      if (url.pathname === '/booking/share') assetUrl.pathname = '/booking-share';
      response = await env.ASSETS.fetch(new Request(assetUrl, {method:request.method,headers:{Accept:request.headers.get('accept') || '*/*'}}));
    }
    const result = new Response(response.body, response);
    if (url.pathname === '/test-inbox' && url.searchParams.get('format') !== 'json' && response.ok) {
      // Supabase's shared Function domain serves HTML as plain text. The
      // authenticated, same-origin gateway owns this escaped HTML response.
      result.headers.set('Content-Type', 'text/html; charset=utf-8');
      result.headers.delete('Content-Disposition');
    }
    result.headers.set('Set-Cookie', `barber_test_access=${cookie}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=604800`);
    result.headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
    result.headers.set('X-Content-Type-Options', 'nosniff');
    result.headers.set('Referrer-Policy', 'no-referrer');
    result.headers.set('X-Frame-Options', 'DENY');
    // Match the production document policy, including both ends of the optional
    // Apple popup. Normal navigation enters deletion with a document reload.
    result.headers.set('Cross-Origin-Opener-Policy', url.pathname === '/customer/auth-callback' ? 'unsafe-none'
      : url.pathname === '/customer/delete-account' ? 'unsafe-none' : 'same-origin');
    result.headers.set('Cache-Control', url.pathname.startsWith('/email/templates/') ? 'private, no-store, no-transform' : 'private, no-store');
    result.headers.set('Content-Security-Policy', `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob: ${env.SUPABASE_URL}; connect-src 'self' ${env.SUPABASE_URL} ${env.SUPABASE_URL.replace('https:', 'wss:')}; frame-src 'none'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'`);
    return result;
  },
};
