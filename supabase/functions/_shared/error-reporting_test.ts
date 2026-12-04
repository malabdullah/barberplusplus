import { scrubText, withErrorReporting } from './error-reporting.ts';
import { switchedOff } from './switched-off.ts';

const dsn = 'https://0123456789abcdef0123456789abcdef@o123.ingest.de.sentry.io/456';
const env = (values: Record<string, string | undefined>) => ({ get: (name: string) => values[name] });
function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function recorder() {
  const sent: { url: string; init: RequestInit }[] = [];
  const work: Promise<unknown>[] = [];
  return {
    sent,
    flush: () => Promise.all(work),
    send: (url: string, init: RequestInit) => { sent.push({ url, init }); return Promise.resolve(new Response('{}')); },
    background: (job: Promise<unknown>) => { work.push(job); },
  };
}

Deno.test('reporting is a pass-through without an address, with a bad address, or outside Test and Live', () => {
  const handler = () => new Response('ok');
  for (const values of [
    { APP_ENV: 'production' },
    { APP_ENV: 'production', SENTRY_DSN_FUNCTIONS: 'https://example.com/1' },
    { APP_ENV: 'development', SENTRY_DSN_FUNCTIONS: dsn },
    { APP_ENV: 'cloud-test' },
    { APP_ENV: 'cloud-test', SENTRY_DSN_FUNCTIONS: 'https://example.com/1' },
    { APP_ENV: 'test', SENTRY_DSN_FUNCTIONS: dsn },
  ]) {
    assert(withErrorReporting('x', handler, { env: env(values) }) === handler, `expected pass-through for ${JSON.stringify(values)}`);
  }
});

Deno.test('a thrown error is reported without personal data and still thrown', async () => {
  const rec = recorder();
  const wrapped = withErrorReporting('customer-booking', () => {
    throw new Error('Customer sara@example.com +96599887766 failed with Bearer abcdefghijklmnop');
  }, { env: env({ APP_ENV: 'cloud-test', SENTRY_DSN_FUNCTIONS: dsn, SENTRY_RELEASE: 'abc123' }), send: rec.send, background: rec.background });
  let thrown = false;
  try {
    await wrapped(new Request('https://x.supabase.co/functions/v1/customer-booking?phone=99887766', {
      method: 'POST', body: JSON.stringify({ name: 'Sara', phone: '99887766' }), headers: { authorization: 'Bearer secret-session-token' },
    }));
  } catch { thrown = true; }
  await rec.flush();
  assert(thrown, 'error must still be thrown');
  assert(Number(rec.sent.length) === 1, 'one report expected');
  assert(rec.sent[0].url === 'https://o123.ingest.de.sentry.io/api/456/envelope/', 'wrong Sentry project URL');
  const body = String(rec.sent[0].init.body);
  for (const leak of ['sara', 'example.com', '99887766', 'abcdefghijklmnop', 'secret-session-token', 'Sara', 'phone=']) {
    assert(!body.includes(leak), `report leaked ${leak}`);
  }
  const [header, item, event] = body.split('\n').map((line) => JSON.parse(line));
  assert(header.dsn === dsn && item.type === 'event', 'bad envelope header');
  assert(event.environment === 'test' && event.release === 'abc123', 'bad environment or release');
  assert(event.tags.function === 'customer-booking' && event.request.url === '/functions/v1/customer-booking', 'bad tags or path');
  assert(event.user === undefined && event.request.headers === undefined && event.request.data === undefined, 'request details must be dropped');
  assert(event.exception.values[0].value.includes('[email]'), 'message must be scrubbed, not dropped');
  assert(event.exception.values[0].stacktrace.frames.length > 0, 'stack frames expected');
});

Deno.test('server-error answers are reported; normal and client-error answers are not', async () => {
  const rec = recorder();
  const options = { env: env({ APP_ENV: 'cloud-test', SENTRY_DSN_FUNCTIONS: dsn }), send: rec.send, background: rec.background };
  for (const status of [200, 400, 401, 404, 409]) {
    await withErrorReporting('f', () => new Response(null, { status }), options)(new Request('https://x.test/'));
  }
  assert(Number(rec.sent.length) === 0, 'non-5xx must not report');
  const response = await withErrorReporting('f', () => new Response('internal detail', { status: 502 }), options)(new Request('https://x.test/'));
  await rec.flush();
  assert(response.status === 502 && await response.text() === 'internal detail', 'response must be unchanged');
  assert(Number(rec.sent.length) === 1, 'a 5xx answer must report');
  const event = JSON.parse(String(rec.sent[0].init.body).split('\n')[2]);
  assert(event.message.formatted === 'f answered 502' && event.exception === undefined, 'status report shape');
});

Deno.test('a failing Sentry call never changes the response', async () => {
  const work: Promise<unknown>[] = [];
  const wrapped = withErrorReporting('f', () => new Response(null, { status: 500 }), {
    env: env({ APP_ENV: 'cloud-test', SENTRY_DSN_FUNCTIONS: dsn }),
    send: () => Promise.reject(new Error('network down')),
    background: (job) => { work.push(job); },
  });
  const response = await wrapped(new Request('https://x.test/'));
  await Promise.all(work);
  assert(response.status === 500, 'response must pass through');
});

Deno.test('scrubbing keeps dates and diagnostic numbers', () => {
  assert(scrubText('HTTP 503 on 2026-12-03 code 23505') === 'HTTP 503 on 2026-12-03 code 23505', scrubText('HTTP 503 on 2026-12-03 code 23505'));
  assert(scrubText('see https://a.example/pay?paymentId=1#x') === 'see https://a.example/pay', 'query must be stripped');
});

Deno.test('server scrubbing matches the website rules for Arabic digits, tokens, IPs and long text', () => {
  for (const leak of ['٩٩٨٨٧٧٦٦', '(+965) 9876.5432', 'refresh_token=abcd1234xy', '203.0.113.9', '2001:db8::1']) {
    const text = scrubText(`x ${leak} y`);
    assert(!text.includes(leak.replace('refresh_token=', '')) && !text.includes('203.0') && !text.includes('db8'), `${leak} -> ${text}`);
  }
  const started = performance.now();
  const text = scrubText(`${'a'.repeat(100000)}@${'b'.repeat(100000)}`);
  assert(performance.now() - started < 200 && text.length < 4100, 'long text must be fast and bounded');
});

const options = (rec: ReturnType<typeof recorder>) => ({ env: env({ APP_ENV: 'cloud-test', SENTRY_DSN_FUNCTIONS: dsn }), send: rec.send, background: rec.background });
const json503 = (error: string) => () => Response.json({ error }, { status: 503 });

Deno.test('a 503 marked as switched off is not reported and the caller gets it unchanged', async () => {
  for (const code of ['NOT_CONFIGURED', 'NOT_ENABLED', 'PUSH_NOT_CONFIGURED', 'DELIVERY_DISABLED']) {
    const rec = recorder();
    const response = await withErrorReporting('f', () => switchedOff(code, { 'Vary': 'Origin' }), options(rec))(new Request('https://x.test/'));
    assert(response.status === 503 && response.headers.get('vary') === 'Origin' && (await response.json()).error === code, `${code} response must be unchanged`);
    await rec.flush();
    assert(Number(rec.sent.length) === 0, `${code} must not report`);
  }
});

Deno.test('the same codes without the switched-off marker (failure paths) are reported', async () => {
  for (const code of ['NOT_ENABLED', 'PUSH_NOT_CONFIGURED', 'NOT_CONFIGURED', 'DELIVERY_DISABLED']) {
    const rec = recorder();
    await withErrorReporting('f', json503(code), options(rec))(new Request('https://x.test/'));
    await rec.flush();
    assert(Number(rec.sent.length) === 1, `${code} without the marker must report`);
    assert(JSON.parse(String(rec.sent[0].init.body).split('\n')[2]).tags.code === code, 'code tag');
  }
  const rec = recorder();
  const marked500 = () => { const r = switchedOff('NOT_ENABLED'); return new Response(r.body, { status: 500, headers: r.headers }); };
  await withErrorReporting('f', marked500, options(rec))(new Request('https://x.test/'));
  await rec.flush();
  assert(Number(rec.sent.length) === 1, 'the marker only applies to 503');
});

Deno.test('a locked or never-ending 5xx body still returns the original response', async () => {
  const rec = recorder();
  const locked = new Response(new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode('x')); c.close(); } }), { status: 500 });
  locked.body!.getReader();
  const got = await withErrorReporting('f', () => locked, options(rec))(new Request('https://x.test/'));
  assert(got === locked, 'locked body: same response');
  await rec.flush();
  assert(Number(rec.sent.length) === 1, 'locked body still reports');
  const rec2 = recorder();
  let controller: ReadableStreamDefaultController<Uint8Array>;
  const endless = new Response(new ReadableStream<Uint8Array>({ start(c) { controller = c; c.enqueue(new TextEncoder().encode('{"error":')); } }), { status: 503 });
  const started = performance.now();
  const response = await withErrorReporting('f', () => endless, options(rec2))(new Request('https://x.test/'));
  assert(response === endless && performance.now() - started < 100, 'response returned at once');
  await rec2.flush();
  assert(Number(rec2.sent.length) === 1, 'stalled body reports without a code');
  controller!.enqueue(new TextEncoder().encode('"X"}'));
  controller!.close();
  assert(await response.text() === '{"error":"X"}', 'original body still complete');
});

Deno.test('a real provider outage (503) produces one sanitized report and the original response', async () => {
  const rec = recorder();
  const wrapped = withErrorReporting('b-wallet', () => Response.json(
    { error: 'WALLET_PROVIDER_UNAVAILABLE', detail: 'customer ali@example.com 99887766' }, { status: 503 },
  ), options(rec));
  const response = await wrapped(new Request('https://x.test/functions/v1/b-wallet?token=abc', { method: 'POST', body: '{"phone":"99887766"}' }));
  // The caller reads the body before the report finishes: both must work.
  const body = await response.json();
  assert(response.status === 503 && body.error === 'WALLET_PROVIDER_UNAVAILABLE' && body.detail.includes('ali@example.com'), 'response must be unchanged');
  await rec.flush();
  assert(Number(rec.sent.length) === 1, 'outage must report once');
  const raw = String(rec.sent[0].init.body);
  const event = JSON.parse(raw.split('\n')[2]);
  assert(event.message.formatted === 'b-wallet answered 503 WALLET_PROVIDER_UNAVAILABLE', event.message.formatted);
  assert(event.tags.code === 'WALLET_PROVIDER_UNAVAILABLE' && event.tags.status === '503', 'code and status tags');
  assert(event.request.url === '/functions/v1/b-wallet', 'path only');
  for (const leak of ['ali@example.com', '99887766', 'token', 'detail', 'phone']) assert(!raw.includes(leak), `report must not contain ${leak}`);
});

Deno.test('other 503 answers are reported; unusual bodies give no code', async () => {
  for (const make of [
    json503('UNAVAILABLE'),
    () => new Response('Inbox unavailable', { status: 503 }),
    () => new Response(null, { status: 503 }),
    () => Response.json({ error: 'not_enabled lower-case is not a code' }, { status: 503 }),
    () => Response.json({ error: 'NOT_ENABLED', pad: 'x'.repeat(5000) }, { status: 503 }),
  ]) {
    const rec = recorder();
    const response = await withErrorReporting('f', make, options(rec))(new Request('https://x.test/'));
    assert(response.status === 503, 'status unchanged');
    await rec.flush();
    assert(Number(rec.sent.length) === 1, 'must report');
    const event = JSON.parse(String(rec.sent[0].init.body).split('\n')[2]);
    assert([undefined, 'UNAVAILABLE'].includes(event.tags.code), `unexpected code ${event.tags.code}`);
  }
});

Deno.test('a phone number written like a date is still scrubbed', () => {
  assert(scrubText('call 6555-12-34') === 'call [phone]', scrubText('call 6555-12-34'));
  assert(scrubText('on 2026-12-03') === 'on 2026-12-03', 'real dates stay');
});

Deno.test('on Live with an address, errors are reported with the production label', async () => {
  const rec = recorder();
  const wrapped = withErrorReporting('customer-booking', () => { throw new Error('boom'); }, {
    env: env({ APP_ENV: 'production', SENTRY_DSN_FUNCTIONS: dsn }), send: rec.send, background: rec.background,
  });
  try { await wrapped(new Request('https://api.example.com/functions/v1/customer-booking', { method: 'POST' })); } catch { /* rethrown */ }
  await rec.flush();
  assert(Number(rec.sent.length) === 1, 'one report expected on Live');
  const event = JSON.parse(String(rec.sent[0].init.body).split('\n')[2]);
  assert(event.environment === 'production', `expected production, got ${event.environment}`);
});
