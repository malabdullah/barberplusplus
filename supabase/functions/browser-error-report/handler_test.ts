import { createBrowserErrorReportHandler } from './handler.ts';

const appUrl = 'https://app.example.com';
const dsn = 'https://0123456789abcdef0123456789abcdef@o123.ingest.de.sentry.io/456';
const eventId = 'a'.repeat(32);
function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}
// What the browser SDK sends for an uncaught error, with every kind of extra
// data the relay must drop.
const browserEvent = (overrides: Record<string, unknown> = {}) => ({
  event_id: eventId, timestamp: 1764763200.5, platform: 'javascript', level: 'error', environment: 'test',
  release: 'f28e27ff61a19227cb97f82e0143d38fc75b4c9b', server_name: 'laptop-of-ali',
  sdk: { name: 'sentry.javascript.browser', version: '11.23.0', integrations: ['GlobalHandlers'] },
  exception: { values: [{
    type: 'TypeError',
    value: 'Cannot read booking for ali@example.com phone 99887766 at /book?payment=return&token=abc',
    mechanism: { type: 'onerror', handled: false, data: { secret: 'mechanism-data' } },
    stacktrace: { frames: [{
      filename: 'https://app.example.com/assets/index-abc.js?v=1#frag', function: 'loadBooking', lineno: 12, colno: 34, in_app: true,
      vars: { password: 'frame-var-secret' }, context_line: 'const pin = "4242";',
    }] },
  }] },
  request: { url: 'https://app.example.com/book?payment=return&invoice=INV-77#x', headers: { Cookie: 'cookie-secret' }, data: { phone: '99887766' } },
  user: { id: 'user-secret', email: 'ali@example.com', ip_address: '{{auto}}' },
  tags: { shop: 'tag-secret' }, extra: { note: 'extra-secret' }, contexts: { customer: { name: 'context-secret' } },
  breadcrumbs: [{ category: 'fetch', data: { url: '/api?x=breadcrumb-secret' } }],
  ...overrides,
});
const envelope = (items: string[], header: Record<string, unknown> = {}) => [
  JSON.stringify({ dsn, event_id: eventId, sent_at: '2026-12-03T10:00:00Z', sdk: { name: 'header-sdk-secret' }, ...header }),
  ...items,
].join('\n');
const eventItem = (event: unknown = browserEvent()) => `{"type":"event"}\n${JSON.stringify(event)}`;
const LEAKS = ['ali@example.com', '99887766', 'token=abc', 'payment=return', 'INV-77', 'laptop-of-ali', 'mechanism-data', 'frame-var-secret',
  '4242', 'cookie-secret', 'user-secret', 'tag-secret', 'extra-secret', 'context-secret', 'breadcrumb-secret', 'header-sdk-secret',
  'app.example.com', 'v=1', 'frag', 'integrations', '"test"', '203.0.113.9'];

function recorder(status = 200, headers: Record<string, string> = {}) {
  const sent: { url: string; init: RequestInit }[] = [];
  return { sent, send: (url: string, init: RequestInit) => { sent.push({ url, init }); return Promise.resolve(new Response('{}', { status, headers })); } };
}
const post = (body: BodyInit | null, headers: Record<string, string> = {}) =>
  new Request('https://api.example.com/functions/v1/browser-error-report', { method: 'POST', body, headers: { origin: appUrl, ...headers } });

Deno.test('the Live relay is off outside production or without a valid address', async () => {
  for (const [environment, address] of [['cloud-test', dsn], ['test', dsn], ['development', dsn], ['production', ''], ['production', 'https://example.com/1']]) {
    const rec = recorder();
    const handler = createBrowserErrorReportHandler({ environment, appUrl, dsn: address, send: rec.send });
    const response = await handler(post(envelope([eventItem()])));
    assert(response.status === 404 && rec.sent.length === 0, `${environment} ${address} must be off`);
  }
});

Deno.test('the Live relay refuses other sites, other projects, bad and oversized reports', async () => {
  const rec = recorder();
  const handler = createBrowserErrorReportHandler({ environment: 'production', appUrl, dsn: `${dsn}\n`, send: rec.send });
  const cases: [Request, number][] = [
    [post(envelope([eventItem()]), { origin: 'https://evil.example.com' }), 403],
    [new Request('https://api.example.com/functions/v1/browser-error-report', { method: 'GET', headers: { origin: appUrl } }), 405],
    [post(envelope([eventItem()], { dsn: 'https://ffffffffffffffffffffffffffffffff@o9.ingest.sentry.io/9' })), 403],
    [post('not json\n{}'), 400],
    [post(''), 400],
    [post(envelope([eventItem()]) + 'x'.repeat(300 * 1024)), 413],
  ];
  for (const [request, status] of cases) {
    const response = await handler(request);
    assert(response.status === status, `expected ${status}, got ${response.status}`);
    await response.body?.cancel();
  }
  const preflight = await handler(new Request('https://api.example.com/functions/v1/browser-error-report', { method: 'OPTIONS', headers: { origin: appUrl } }));
  assert(preflight.status === 204 && preflight.headers.get('access-control-allow-origin') === appUrl, 'preflight must allow only the app');
  assert(Number(rec.sent.length) === 0, 'nothing may reach Sentry');
});

Deno.test('the Live relay forwards a fresh envelope with only permitted diagnostic fields', async () => {
  const rec = recorder();
  const handler = createBrowserErrorReportHandler({ environment: 'production', appUrl, dsn, send: rec.send });
  const body = envelope([
    eventItem(),
    `{"type":"attachment","length":28,"filename":"a.txt"}\nattachment-secret\nline two!!`,
    `{"type":"session"}\n{"sid":"session-secret"}`,
  ]);
  const response = await handler(post(body, { cookie: 'sb=cookie-secret', 'x-forwarded-for': '203.0.113.9' }));
  assert(response.status === 200, `status ${response.status}`);
  assert(Number(rec.sent.length) === 1, 'one report expected');
  assert(rec.sent[0].url === 'https://o123.ingest.de.sentry.io/api/456/envelope/', 'pinned project URL');
  assert(JSON.stringify(Object.keys(rec.sent[0].init.headers as Record<string, string>)) === '["Content-Type"]', 'no client headers forwarded');
  const outbound = String(rec.sent[0].init.body);
  for (const leak of [...LEAKS, 'attachment-secret', 'session-secret']) assert(!outbound.includes(leak), `leaked ${leak}`);
  const [header, item, event] = outbound.split('\n').map((line) => JSON.parse(line));
  assert(header.dsn === dsn && header.event_id === eventId && item.type === 'event', 'envelope header');
  assert(event.environment === 'production', 'labelled production');
  assert(JSON.stringify(Object.keys(event).sort()) === JSON.stringify(['environment', 'event_id', 'exception', 'level', 'platform', 'release', 'request', 'sdk', 'timestamp']), 'only permitted fields');
  assert(event.request.url === '/book', 'page path only');
  assert(event.exception.values[0].value.includes('[email]'), 'message scrubbed');
  assert(event.exception.values[0].stacktrace.frames[0].filename === '/assets/index-abc.js', 'file path only');
});

Deno.test('the Live relay drops non-error items and passes Sentry rate limits back', async () => {
  const quiet = recorder();
  const handler = createBrowserErrorReportHandler({ environment: 'production', appUrl, dsn, send: quiet.send });
  for (const body of [
    envelope([eventItem(browserEvent({ exception: undefined, message: 'just a message' }))]),
    envelope([eventItem(browserEvent({ level: 'info' }))]),
    envelope([`{"type":"session"}\n{"sid":"session-secret"}`]),
    envelope([eventItem(), eventItem()]),
    envelope([eventItem()], { event_id: 'not-an-id' }),
  ]) {
    const response = await handler(post(body));
    assert(response.status === 202, `expected 202, got ${response.status}`);
  }
  assert(Number(quiet.sent.length) === 0, 'nothing sent for unsupported items');
  const limited = recorder(429, { 'Retry-After': '60', 'X-Sentry-Rate-Limits': '60:error:organization' });
  const response = await createBrowserErrorReportHandler({ environment: 'production', appUrl, dsn, send: limited.send })(post(envelope([eventItem()])));
  assert(response.status === 429 && response.headers.get('retry-after') === '60', 'rate limit passed back');
  const down = await createBrowserErrorReportHandler({ environment: 'production', appUrl, dsn, send: () => Promise.reject(new Error('down')) })(post(envelope([eventItem()])));
  assert(down.status === 502, 'Sentry down answers 502');
});

Deno.test('the Live relay preflight allows the apikey header and exposes rate limits; off or misconfigured answers 404', async () => {
  const preflight = (handler: (request: Request) => Promise<Response>) => handler(new Request('https://api.example.com/functions/v1/browser-error-report', {
    method: 'OPTIONS', headers: { origin: appUrl, 'access-control-request-method': 'POST', 'access-control-request-headers': 'apikey' },
  }));
  const on = await preflight(createBrowserErrorReportHandler({ environment: 'production', appUrl, dsn }));
  assert(on.status === 204, `preflight ${on.status}`);
  assert((on.headers.get('access-control-allow-headers') || '').includes('apikey'), 'apikey allowed');
  assert((on.headers.get('access-control-expose-headers') || '').includes('x-sentry-rate-limits'), 'rate limits exposed');
  const off = await preflight(createBrowserErrorReportHandler({ environment: 'production', appUrl, dsn: '' }));
  assert(off.status === 404, 'switched off answers 404');
  for (const badUrl of ['', 'not a url', 'https://app.example.com/path']) {
    const rec = recorder();
    const response = await createBrowserErrorReportHandler({ environment: 'production', appUrl: badUrl, dsn, send: rec.send })(post(envelope([eventItem()])));
    assert(response.status === 404 && Number(rec.sent.length) === 0, `APP_URL ${JSON.stringify(badUrl)} must leave the relay off`);
  }
});

Deno.test('the Live relay refuses a missing, empty, null or different Origin for POST and OPTIONS before reading or sending', async () => {
  const rec = recorder();
  const handler = createBrowserErrorReportHandler({ environment: 'production', appUrl, dsn, send: rec.send });
  const url = 'https://api.example.com/functions/v1/browser-error-report';
  for (const origin of [undefined, '', 'null', 'https://evil.example.com', `${appUrl}/`, 'http://app.example.com', 'https://app.example.com.evil.com']) {
    for (const method of ['POST', 'OPTIONS']) {
      const headers: Record<string, string> = origin === undefined ? {} : { origin };
      const request = new Request(url, { method, headers, ...(method === 'POST' ? { body: envelope([eventItem()]) } : {}) });
      const response = await handler(request);
      assert(response.status === 403, `${method} with Origin ${JSON.stringify(origin)} answered ${response.status}`);
      assert(response.headers.get('access-control-allow-origin') === appUrl && response.headers.get('cache-control') === 'no-store', '403 keeps fixed CORS and no-store headers');
      assert(!request.bodyUsed, `${method} with Origin ${JSON.stringify(origin)} read the body`);
    }
  }
  assert(Number(rec.sent.length) === 0, 'refused requests must never reach Sentry');
  // The exact app origin still works for both methods, and the project check still applies.
  const preflight = await handler(new Request(url, { method: 'OPTIONS', headers: { origin: appUrl, 'access-control-request-headers': 'apikey' } }));
  assert(preflight.status === 204, 'exact-origin preflight allowed');
  const wrongProject = await handler(post(envelope([eventItem()], { dsn: 'https://ffffffffffffffffffffffffffffffff@o9.ingest.sentry.io/9' })));
  assert(wrongProject.status === 403 && Number(rec.sent.length) === 0, 'other project refused');
  const accepted = await handler(post(envelope([eventItem()])));
  assert(accepted.status === 200 && Number(rec.sent.length) === 1, 'exact origin and own project accepted');
});

Deno.test('a switched-off relay still answers 404 with its headers, whatever the Origin', async () => {
  const handler = createBrowserErrorReportHandler({ environment: 'production', appUrl, dsn: '' });
  const rec = recorder();
  const off = createBrowserErrorReportHandler({ environment: 'production', appUrl, dsn: '', send: rec.send });
  for (const headers of [{}, { origin: appUrl }, { origin: 'https://evil.example.com' }] as Record<string, string>[]) {
    for (const method of ['OPTIONS', 'POST']) {
      const response = await off(new Request('https://api.example.com/functions/v1/browser-error-report', { method, headers, ...(method === 'POST' ? { body: envelope([eventItem()]) } : {}) }));
      assert(response.status === 404 && response.headers.get('cache-control') === 'no-store' && response.headers.get('access-control-allow-origin') === appUrl, 'off answers 404 with headers');
    }
  }
  assert(Number(rec.sent.length) === 0 && handler !== off, 'off relay never sends');
});
