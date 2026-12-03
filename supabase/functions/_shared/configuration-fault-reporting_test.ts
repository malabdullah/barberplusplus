// Handler plus Test error-reporting wrapper, with a captured Sentry sender.
// A hosted Test deployment whose app or API address is wrong is a broken
// configuration: it is refused exactly as before (503, same body) and reported
// once. An explicit "off" setting carries the switched-off marker and is not
// reported. No case reaches email or push delivery. Account deletion has the
// same kind of address check and is covered too.
import { withErrorReporting } from './error-reporting.ts';
import { SWITCHED_OFF_HEADER } from './switched-off.ts';
import { createBookingEmailHandler } from '../customer-booking-email/handler.ts';
import { createBookingPushDispatcher } from '../customer-push-dispatch/handler.ts';
import { createAndroidPushDispatcher } from '../customer-android-push-dispatch/handler.ts';
import { createAnnouncementDispatcher } from '../admin-push-dispatch/handler.ts';
import { deletionConfiguration, withDeletionActivation } from '../customer-account-deletion/configuration.ts';

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

const DSN = 'https://0123456789abcdef0123456789abcdef@o123.ingest.de.sentry.io/456';
const TEST_APP = 'https://barber-test.alabdullah-cs.workers.dev';
const TEST_API = 'https://qvkucvcjmojjbphlzlks.supabase.co';
const LIVE_APP = 'https://www.barberplusplus.com';
const LIVE_API = 'https://srv1073968.hstgr.cloud';
const SECRET = 'a'.repeat(64);
const WRONG = [
  { label: 'wrong app address', appUrl: 'https://barber-test-old.example.invalid', apiUrl: TEST_API },
  { label: 'wrong API address', appUrl: TEST_APP, apiUrl: 'https://wrong-project.supabase.co' },
  { label: 'Live address in Test', appUrl: LIVE_APP, apiUrl: LIVE_API },
];

// Delivery counters: every queue, provider and capture call increments one.
function counters() {
  const c = { claim: 0, deliver: 0 };
  return {
    c,
    claim: () => { c.claim++; return Promise.resolve([]); },
    deliver: () => { c.deliver++; return Promise.reject(new Error('delivery must not run')); },
  };
}

async function run(name: string, handler: (req: Request) => Promise<Response>, request: Request) {
  const sent: string[] = [];
  const work: Promise<unknown>[] = [];
  const wrapped = withErrorReporting(name, handler, {
    env: { get: (key: string) => ({ APP_ENV: 'cloud-test', SENTRY_DSN_FUNCTIONS: DSN } as Record<string, string>)[key] },
    send: (_url, init) => { sent.push(String(init.body)); return Promise.resolve(new Response('{}')); },
    background: (job) => { work.push(job); },
  });
  const response = await wrapped(request);
  const body = await response.json();
  await Promise.all(work);
  const reports = sent.map((envelope) => JSON.parse(envelope.split('\n')[2]));
  return { response, body, reports };
}

function expectReported(result: Awaited<ReturnType<typeof run>>, code: string, label: string) {
  assert(result.response.status === 503, `${label}: status`);
  assert(result.body.error === code && Object.keys(result.body).length === 1, `${label}: body unchanged`);
  assert(result.response.headers.get(SWITCHED_OFF_HEADER) === null, `${label}: no switched-off marker`);
  assert(result.reports.length === 1, `${label}: exactly one report, got ${result.reports.length}`);
  assert(result.reports[0].tags.code === code && result.reports[0].tags.status === '503', `${label}: code and status tags`);
}

function expectSilent(result: Awaited<ReturnType<typeof run>>, code: string, label: string) {
  assert(result.response.status === 503 && result.body.error === code, `${label}: refusal unchanged`);
  assert(result.response.headers.get(SWITCHED_OFF_HEADER) === '1', `${label}: switched-off marker`);
  assert(result.reports.length === 0, `${label}: no report`);
}

// Booking email
const emailRequest = () => new Request('https://x.test/', { method: 'POST', headers: { 'x-booking-email-secret': SECRET } });
function email(overrides: Record<string, unknown>, k: ReturnType<typeof counters>) {
  return createBookingEmailHandler({
    environment: 'cloud-test', appUrl: TEST_APP, apiUrl: TEST_API,
    configuration: () => Promise.resolve({ enabled: true, apiUrl: TEST_API, secret: SECRET }),
    claim: k.claim, validate: () => Promise.resolve(true), finish: () => Promise.resolve(),
    capture: k.deliver, send: k.deliver, ...overrides,
  });
}

Deno.test('booking email: a wrong hosted Test address is refused and reported once, with no email', async () => {
  for (const wrong of WRONG) {
    const k = counters();
    const result = await run('customer-booking-email', email({ appUrl: wrong.appUrl, apiUrl: wrong.apiUrl }, k), emailRequest());
    expectReported(result, 'NOT_CONFIGURED', `email ${wrong.label}`);
    assert(k.c.claim === 0 && k.c.deliver === 0, `email ${wrong.label}: no delivery`);
  }
});

Deno.test('booking email control: explicitly disabled is refused, not reported, with no email', async () => {
  const k = counters();
  const result = await run('customer-booking-email',
    email({ configuration: () => Promise.resolve({ enabled: false, apiUrl: TEST_API, secret: SECRET }) }, k), emailRequest());
  expectSilent(result, 'NOT_CONFIGURED', 'email disabled');
  assert(k.c.claim === 0 && k.c.deliver === 0, 'email disabled: no delivery');
});

// Customer iOS push
const pushRequest = () => new Request('https://x.test/', { method: 'POST', headers: { 'x-push-secret': SECRET } });
const apnsConfig = (enabled: boolean) => ({
  enabled, dispatchSecret: SECRET, apiUrl: TEST_API, topic: 'com.barberplusplus.customer.test', environments: ['sandbox'],
});
function iosPush(overrides: Record<string, unknown>, k: ReturnType<typeof counters>) {
  return createBookingPushDispatcher({
    environment: 'cloud-test', appUrl: TEST_APP, publicUrl: TEST_API,
    configuration: () => Promise.resolve(apnsConfig(true)),
    claim: k.claim, validate: () => Promise.resolve(true), finish: () => Promise.resolve(),
    providerToken: k.deliver, send: k.deliver, ...overrides,
  } as Parameters<typeof createBookingPushDispatcher>[0]);
}

Deno.test('customer iOS push: a wrong hosted Test address is refused and reported once, with no push', async () => {
  for (const wrong of WRONG) {
    const k = counters();
    const result = await run('customer-push-dispatch', iosPush({ appUrl: wrong.appUrl, publicUrl: wrong.apiUrl }, k), pushRequest());
    expectReported(result, 'PUSH_NOT_CONFIGURED', `iOS push ${wrong.label}`);
    assert(k.c.claim === 0 && k.c.deliver === 0, `iOS push ${wrong.label}: no delivery`);
  }
});

Deno.test('customer iOS push control: explicitly disabled is refused, not reported, with no push', async () => {
  const k = counters();
  const result = await run('customer-push-dispatch', iosPush({ configuration: () => Promise.resolve(apnsConfig(false)) }, k), pushRequest());
  expectSilent(result, 'PUSH_NOT_CONFIGURED', 'iOS push disabled');
  assert(k.c.claim === 0 && k.c.deliver === 0, 'iOS push disabled: no delivery');
});

// Customer Android push
const SERVICE = 'synthetic-server-key-'.repeat(4);
const androidRequest = () => new Request('https://x.test/', { method: 'POST', headers: { authorization: `Bearer ${SERVICE}` } });
function androidPush(overrides: Record<string, unknown>, k: ReturnType<typeof counters>) {
  return createAndroidPushDispatcher({
    environment: 'cloud-test', appUrl: TEST_APP, publicUrl: TEST_API,
    authorizeService: (token: string) => Promise.resolve(token === SERVICE),
    configuration: () => Promise.resolve({ apiUrl: TEST_API, projectId: 'barber-plus-plus-phone-test', packageName: 'com.barberplusplus.customer.test', mode: 'capture', credential: null }),
    claim: k.claim, validate: () => Promise.resolve(true), finish: () => Promise.resolve(),
    token: k.deliver, send: k.deliver, ...overrides,
  } as Parameters<typeof createAndroidPushDispatcher>[0]);
}

Deno.test('customer Android push: a wrong hosted Test address is refused and reported once, with no push', async () => {
  for (const wrong of WRONG) {
    const k = counters();
    const result = await run('customer-android-push-dispatch', androidPush({ appUrl: wrong.appUrl, publicUrl: wrong.apiUrl }, k), androidRequest());
    expectReported(result, 'PUSH_NOT_CONFIGURED', `Android push ${wrong.label}`);
    assert(k.c.claim === 0 && k.c.deliver === 0, `Android push ${wrong.label}: no delivery`);
  }
});

Deno.test('customer Android push control: Live Android or Live Android push left off keeps the marker', async () => {
  // Live never reports (the wrapper only runs in cloud-test); this pins the marker itself.
  for (const flags of [{ androidEnabled: false, androidPushEnabled: true }, { androidEnabled: true, androidPushEnabled: false }]) {
    const k = counters();
    const result = await run('customer-android-push-dispatch',
      androidPush({ environment: 'production', appUrl: LIVE_APP, publicUrl: LIVE_API, ...flags }, k), androidRequest());
    expectSilent(result, 'PUSH_NOT_CONFIGURED', `Android push ${JSON.stringify(flags)}`);
    assert(k.c.claim === 0 && k.c.deliver === 0, 'Android push off: no delivery');
  }
});

// Administrator announcement push
const announcementConfig = (announcementEnabled: boolean) => ({
  announcementEnabled, deliveryMode: 'capture', announcementApiUrl: TEST_API, dispatchSecret: SECRET, apiUrl: TEST_API,
  topic: 'com.barberplusplus.customer.test', environments: ['sandbox'], privateKey: '', keyId: '', teamId: '',
});
function announcements(overrides: Record<string, unknown>, k: ReturnType<typeof counters>) {
  return createAnnouncementDispatcher({
    environment: 'cloud-test', appUrl: TEST_APP, publicUrl: TEST_API,
    configuration: () => Promise.resolve(announcementConfig(true)),
    claim: k.claim, continueWork: () => Promise.resolve(), validate: () => Promise.resolve(true), finish: () => Promise.resolve(),
    providerToken: k.deliver, send: k.deliver, ...overrides,
  } as Parameters<typeof createAnnouncementDispatcher>[0]);
}

Deno.test('administrator push: a wrong hosted Test address is refused and reported once, with no push', async () => {
  for (const wrong of WRONG) {
    for (const announcementEnabled of [true, false]) {
      const k = counters();
      const result = await run('admin-push-dispatch', announcements({
        appUrl: wrong.appUrl, publicUrl: wrong.apiUrl, configuration: () => Promise.resolve(announcementConfig(announcementEnabled)),
      }, k), pushRequest());
      expectReported(result, 'DELIVERY_DISABLED', `admin push ${wrong.label} enabled=${announcementEnabled}`);
      assert(k.c.claim === 0 && k.c.deliver === 0, `admin push ${wrong.label}: no delivery`);
    }
  }
});

Deno.test('administrator push control: announcements explicitly off is refused, not reported, with no push', async () => {
  const k = counters();
  const result = await run('admin-push-dispatch', announcements({ configuration: () => Promise.resolve(announcementConfig(false)) }, k), pushRequest());
  expectSilent(result, 'DELIVERY_DISABLED', 'admin push off');
  assert(k.c.claim === 0 && k.c.deliver === 0, 'admin push off: no delivery');
});

// Account deletion (same class of fault, found while checking the others)

Deno.test('account deletion: a wrong hosted Test address is refused and reported once; Live left off stays silent', async () => {
  for (const wrong of WRONG) {
    let handled = 0;
    const config = deletionConfiguration({ environment: 'cloud-test', appUrl: wrong.appUrl, publicUrl: wrong.apiUrl, backendUrl: wrong.apiUrl });
    const result = await run('customer-account-deletion', withDeletionActivation(config, () => Promise.resolve(null), () => { handled++; return Promise.resolve(new Response()); }),
      new Request('https://x.test/', { method: 'POST' }));
    expectReported(result, 'NOT_ENABLED', `deletion ${wrong.label}`);
    assert(handled === 0, `deletion ${wrong.label}: handler not reached`);
  }
  const off = deletionConfiguration({ environment: 'production', appUrl: LIVE_APP, publicUrl: LIVE_API, backendUrl: 'http://kong:8000', productionBackendUrl: 'http://kong:8000' });
  const result = await run('customer-account-deletion', withDeletionActivation(off, () => Promise.resolve(null), () => Promise.resolve(new Response())),
    new Request('https://x.test/', { method: 'POST' }));
  expectSilent(result, 'NOT_ENABLED', 'deletion Live off');
});
