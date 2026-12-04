import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from './worker.js';

const origin = 'https://test.example.com';
const env = {APP_URL:origin,SUPABASE_URL:'https://abcdefghijklmnopqrst.supabase.co',SUPABASE_PUBLISHABLE_KEY:'public',TEST_ACCESS_PASSWORD:'test-only-password',CLOUD_TEST_ACCESS_KEY:'gateway-test-only',ASSETS:{fetch:async request => {assert.equal(request.headers.get('authorization'),null);return new Response('asset');}}};
const login = () => new Request(origin,{headers:{authorization:`Basic ${btoa('tester:test-only-password')}`}});
test('shared appointment HTML stays behind the Test gate and uses generic no-store metadata', async () => {
  const url = origin + '/booking/share';
  assert.equal((await worker.fetch(new Request(url),env)).status,401);
  const response = await worker.fetch(new Request(url,{headers:{authorization:login().headers.get('authorization')}}),{
    ...env,ASSETS:{fetch:async request=>{assert.equal(new URL(request.url).pathname,'/booking-share');assert.equal(request.headers.get('authorization'),null);return new Response('<title>Shared appointment | Barber++</title>');}},
  });
  assert.equal(response.status,200);
  assert.match(response.headers.get('x-robots-tag'),/noindex/);
  assert.equal(response.headers.get('referrer-policy'),'no-referrer');
  assert.equal(response.headers.get('cache-control'),'private, no-store');
});
test('application pages and assets fail closed before authentication', async () => {
  assert.equal((await worker.fetch(new Request(`${origin}/assets/app.js`),env)).status,401);
  assert.equal((await worker.fetch(login(),{...env,TEST_ACCESS_PASSWORD:''})).status,503);
  const response = await worker.fetch(login(),env);
  assert.equal(await response.text(),'asset');
  assert.match(response.headers.get('set-cookie'),/HttpOnly; Secure; SameSite=Lax/);
  assert.equal(response.headers.get('cache-control'),'private, no-store');
});
test('gateway cookies cannot be used for cross-origin calls or arbitrary proxy paths', async () => {
  const response = await worker.fetch(login(),env);
  const cookie = response.headers.get('set-cookie').split(';')[0];
  assert.equal((await worker.fetch(new Request(`${origin}/test-api/customer-auth`,{method:'POST',headers:{cookie,origin:'https://other.example.com'}}),env)).status,403);
  assert.equal((await worker.fetch(new Request(`${origin}/test-api/../../auth`,{headers:{cookie}}),{...env,ASSETS:{fetch:async()=>new Response('asset')}})).status,200);
  assert.equal((await worker.fetch(new Request(`${origin}/test-api/unknown`,{headers:{cookie}}),env)).status,404);
  assert.equal((await worker.fetch(new Request('https://other.example.com/',{headers:{cookie}}),env)).status,404);
});
test('the private inbox renders HTML and forwards only gateway authentication', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    assert.equal(url,`${env.SUPABASE_URL}/functions/v1/cloud-test-inbox`);
    assert.equal(options.headers.get('x-cloud-test-key'),env.CLOUD_TEST_ACCESS_KEY);
    assert.equal(options.headers.get('authorization'),null);
    return new Response('<h1>Test inbox</h1>',{headers:{'Content-Type':'text/plain','Content-Disposition':'attachment'}});
  };
  try {
    const response = await worker.fetch(new Request(`${origin}/test-inbox`,{headers:{authorization:login().headers.get('authorization')}}),env);
    assert.match(response.headers.get('content-type'),/^text\/html/);
    assert.equal(response.headers.get('content-disposition'),null);
    assert.equal(await response.text(),'<h1>Test inbox</h1>');
  } finally { globalThis.fetch = original; }
});

test('only exact installation branding is public, without forwarding or issuing credentials', async () => {
  const paths = ['/apple-touch-icon.png', '/apple-touch-icon-v2.png', '/icon-192.png', '/icon-512.png', '/site.webmanifest'];
  const assets = {fetch:async request => {
    assert.equal(request.headers.get('authorization'), null);
    assert.equal(request.headers.get('cookie'), null);
    const type = new URL(request.url).pathname.endsWith('.png') ? 'image/png' : 'application/manifest+json';
    return new Response(request.method === 'HEAD' ? null : 'branding', {headers:{'Content-Type':type,'Set-Cookie':'unexpected=1'}});
  }};
  for (const path of paths) {
    for (const method of ['GET', 'HEAD']) {
      const response = await worker.fetch(new Request(origin + path + '?v=2', {method,headers:{authorization:login().headers.get('authorization'),cookie:'private=1'}}), {...env,ASSETS:assets});
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('set-cookie'), null);
      assert.equal(response.headers.get('cache-control'), 'no-store');
      assert.match(response.headers.get('x-robots-tag'), /noindex/);
      if (method === 'HEAD') assert.equal(await response.text(), '');
    }
    assert.equal((await worker.fetch(new Request(origin + path), {...env,ASSETS:assets})).status, 200);
    assert.equal((await worker.fetch(new Request(origin + path, {method:'POST'}), {...env,ASSETS:assets})).status, 401);
  }
  for (const path of ['/', '/book', '/login', '/test-inbox?format=json', '/runtime-config.js', '/assets/app.js', '/test-api/customer-booking', '/apple-touch-icon-v2.png/../runtime-config.js', '/icons/other.png']) {
    assert.equal((await worker.fetch(new Request(origin + path), {...env,ASSETS:assets})).status, 401, path);
  }
  assert.equal((await worker.fetch(new Request('https://other.example.com/icon-192.png'), {...env,ASSETS:assets})).status, 404);
});

test('public installation paths reject missing files and SPA HTML fallbacks', async () => {
  for (const path of ['/apple-touch-icon-v2.png', '/site.webmanifest']) {
    for (const response of [new Response('private SPA', {headers:{'Content-Type':'text/html'}}), new Response('missing', {status:404})]) {
      const result = await worker.fetch(new Request(origin + path), {...env,ASSETS:{fetch:async()=>response}});
      assert.equal(result.status, 404);
      assert.equal(await result.text(), 'Branding asset unavailable.');
      assert.equal(result.headers.get('set-cookie'), null);
    }
  }
});

test('announcements use the gated named endpoints, never expose the queue worker', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    assert.match(String(url), /\/functions\/v1\/(admin-push|customer-announcements|account-tools)$/);
    assert.equal(options.headers.get('x-cloud-test-key'), env.CLOUD_TEST_ACCESS_KEY);
    return Response.json({ok:true});
  };
  try {
    for (const name of ['admin-push','customer-announcements','account-tools']) {
      assert.equal((await worker.fetch(new Request(`${origin}/test-api/${name}`,{method:'POST'}),env)).status,401);
      assert.equal((await worker.fetch(new Request(`${origin}/test-api/${name}`,{method:'POST',headers:{authorization:login().headers.get('authorization')}}),env)).status,200);
    }
    assert.equal((await worker.fetch(new Request(`${origin}/test-api/admin-push-dispatch`,{headers:{authorization:login().headers.get('authorization')}}),env)).status,404);
  } finally { globalThis.fetch = original; }
});

test('Apple reconnection document headers match the bounded production exceptions', async () => {
  for (const [path, policy] of [
    ['/book', 'same-origin'], ['/customer/account', 'same-origin'],
    ['/customer/delete-account', 'unsafe-none'],
    ['/customer/delete-account?return=1', 'unsafe-none'],
    ['/customer/auth-callback?deletion_apple=synthetic&code=synthetic', 'unsafe-none'],
    ['/customer/auth-callback-other', 'same-origin'], ['/dashboard', 'same-origin'],
  ]) {
    const response = await worker.fetch(new Request(origin + path, {headers:{authorization:login().headers.get('authorization')}}), env);
    assert.equal(response.headers.get('cross-origin-opener-policy'), policy, path);
    assert.equal(response.headers.get('referrer-policy'), 'no-referrer');
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
  }
});

test('Payment returns discard gateway parameters and preserve the gated booking route', async () => {
  for (const query of [
    '?payment=return?payment_id=synthetic&result=CAPTURED',
    '?payment=return&result=NOT+CAPTURED&redirect=https://other.example.com',
  ]) {
    const url = origin + '/book' + query;
    assert.equal((await worker.fetch(new Request(url), env)).status, 401);
    const response = await worker.fetch(new Request(url, {headers:login().headers}), env);
    assert.equal(response.status, 303);
    assert.equal(response.headers.get('location'), origin + '/book?payment=return');
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
    assert.equal(response.headers.get('referrer-policy'), 'no-referrer');
  }
  for (const path of ['/book?payment=return', '/book?shop=example', '/dashboard/billing?payment=return?payment_id=synthetic']) {
    const response = await worker.fetch(new Request(origin + path, {headers:login().headers}), env);
    assert.equal(response.status, 200);
  }
});

test('payment app opener is neutral and links across origins without bypassing the account gate', async () => {
  const r=await worker.fetch(new Request(origin+'/payments/open-app'),env);
  const html=await r.text();
  assert.equal(r.status,200);
  assert.match(html,/https:\/\/barber-open-test\.alabdullah-cs\.workers\.dev\/payments\/return"/);
  assert.equal(r.headers.get('referrer-policy'),'no-referrer');
  assert.equal(r.headers.get('cache-control'),'no-store');
  assert.equal(r.headers.get('set-cookie'),null);
  assert.equal((await worker.fetch(new Request(origin+'/payments/open-app?status=paid'),env)).status,401);
  assert.equal((await worker.fetch(new Request(origin+'/customer/account'),env)).status,401);
});

test('native wallet marker is forwarded only to its gated functions', async () => {
  const original = globalThis.fetch;
  const passed = [];
  globalThis.fetch = (_url, options) => {
    passed.push([options.headers.get('x-barber-test-web'),options.headers.get('x-barber-native-wallet')]);
    assert.equal(options.headers.get('x-cloud-test-key'),env.CLOUD_TEST_ACCESS_KEY);
    return Promise.resolve(Response.json({ok:true}));
  };
  async function call(name, marker, signedIn=true) {
    return worker.fetch(new Request(origin+'/test-api/'+name,{method:'POST',headers:{
      ...(signedIn?{authorization:login().headers.get('authorization')}:{}),
      ...(marker?{'x-barber-native-wallet':marker}:{}),
    }}),env);
  }
  try {
    assert.equal((await call('customer-booking','1',false)).status,401);
    await call('customer-booking',null);
    await call('customer-booking','1');
    await call('customer-booking','bogus');
    await call('b-wallet','1');
    await call('customer-auth','1');
    await call('customer-booking','2');
    await call('b-wallet','2');
    await call('customer-auth','2');
    assert.deepEqual(passed,[['1',null],[null,'1'],['1',null],[null,'1'],[null,null],[null,'2'],[null,'2'],[null,null]]);
  } finally { globalThis.fetch=original; }
});

const sentryDsn = 'https://0123456789abcdef0123456789abcdef@o123.ingest.de.sentry.io/456';
const eventId = 'a'.repeat(32);
// What the browser SDK sends for an uncaught error, with every kind of extra
// data the relay must drop.
const browserEvent = (overrides = {}) => ({
  event_id:eventId, timestamp:1764763200.5, platform:'javascript', level:'error', environment:'production',
  release:'f28e27ff61a19227cb97f82e0143d38fc75b4c9b', server_name:'laptop-of-ali',
  sdk:{name:'sentry.javascript.browser', version:'11.23.0', integrations:['GlobalHandlers'], packages:[{name:'npm:@sentry/browser'}]},
  exception:{values:[{
    type:'TypeError',
    value:'Cannot read booking for ali@example.com phone 99887766 at /book?payment=return&token=abc',
    mechanism:{type:'onerror', handled:false, data:{secret:'mechanism-data'}},
    stacktrace:{frames:[{
      filename:'https://test.example.com/assets/index-abc.js?v=1#frag', abs_path:'https://test.example.com/assets/index-abc.js?v=1',
      function:'loadBooking', lineno:12, colno:34, in_app:true, vars:{password:'frame-var-secret'},
      context_line:'const pin = "4242";', pre_context:['pre-context-secret'], post_context:['post-context-secret'], module_metadata:{owner:'module-secret'},
    }]},
  }]},
  request:{url:'https://test.example.com/book?payment=return&invoice=INV-77#x', headers:{'User-Agent':'UA-secret', Cookie:'barber_test_access=cookie-secret'}, cookies:'cookie-secret', query_string:'invoice=INV-77', data:{phone:'99887766'}},
  user:{id:'user-secret', email:'ali@example.com', ip_address:'{{auto}}'},
  tags:{shop:'tag-secret'}, extra:{note:'extra-secret'}, contexts:{customer:{name:'context-secret'}, browser:{name:'Chrome'}},
  breadcrumbs:[{category:'fetch', data:{url:'/api?x=breadcrumb-secret'}}],
  fingerprint:['fingerprint-secret'], debug_meta:{images:[{debug_id:'debug-secret'}]}, modules:{'module-secret':'1'},
  ...overrides,
});
const envelope = (items, header = {}) => [
  JSON.stringify({dsn:sentryDsn, event_id:eventId, sent_at:'2026-12-03T10:00:00Z', sdk:{name:'header-sdk-secret'}, trace:{trace_id:'trace-secret', public_key:'0123456789abcdef0123456789abcdef'}, ...header}),
  ...items,
].join('\n');
const eventItem = (event = browserEvent()) => `{"type":"event"}\n${JSON.stringify(event)}`;
const LEAKS = ['ali@example.com', '99887766', 'token=abc', 'payment=return', 'INV-77', 'laptop-of-ali', 'mechanism-data', 'frame-var-secret',
  '4242', 'pre-context-secret', 'post-context-secret', 'module-secret', 'UA-secret', 'cookie-secret', 'user-secret', 'tag-secret', 'extra-secret',
  'context-secret', 'Chrome', 'breadcrumb-secret', 'fingerprint-secret', 'debug-secret', 'header-sdk-secret', 'trace-secret', 'test.example.com',
  'v=1', 'frag', 'integrations', 'npm:@sentry', 'attachment-secret', 'session-secret', 'client-report-secret', 'production'];

function captureSentry(status = 200) {
  const sent = [];
  const original = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    sent.push({url, headers:new Headers(options.headers), body:typeof options.body === 'string' ? options.body : new TextDecoder().decode(options.body)});
    return new Response('{}', {status});
  };
  return {sent, restore:() => { globalThis.fetch = original; }};
}

test('website error reports relay only to the configured Sentry project, behind the Test gate', async () => {
  const dsn = sentryDsn;
  const report = (headerDsn, extra = '') => envelope([eventItem()], {dsn:headerDsn}) + extra;
  const authorization = login().headers.get('authorization');
  const post = (body, headers = {}) => new Request(`${origin}/test-monitoring`,{method:'POST',body,headers:{authorization,...headers}});
  const capture = captureSentry();
  const {sent} = capture;
  try {
    assert.equal((await worker.fetch(new Request(`${origin}/test-monitoring`,{method:'POST',body:report(dsn)}),{...env,SENTRY_DSN_WEB:dsn})).status,401);
    assert.equal((await worker.fetch(post(report(dsn)),env)).status,404);
    assert.equal((await worker.fetch(post(report(dsn)),{...env,SENTRY_DSN_WEB:'https://example.com/1'})).status,404);
    const configured = {...env,SENTRY_DSN_WEB:dsn};
    assert.equal((await worker.fetch(new Request(`${origin}/test-monitoring`,{headers:{authorization}}),configured)).status,404);
    assert.equal((await worker.fetch(post(report(dsn),{origin:'https://other.example.com'}),configured)).status,403);
    assert.equal((await worker.fetch(post(report('https://ffffffffffffffffffffffffffffffff@o9.ingest.sentry.io/9')),configured)).status,403);
    assert.equal((await worker.fetch(post('not json\n{}'),configured)).status,400);
    assert.equal((await worker.fetch(post(report(dsn,'x'.repeat(300 * 1024))),configured)).status,413);
    assert.equal(sent.length,0);
    const response = await worker.fetch(post(report(dsn),{cookie:'barber_test_access=x','x-forwarded-for':'203.0.113.9'}),configured);
    assert.equal(response.status,200);
    assert.equal(sent.length,1);
    assert.equal(sent[0].url,'https://o123.ingest.de.sentry.io/api/456/envelope/');
    assert.deepEqual([...sent[0].headers.keys()],['content-type']);
    assert.ok(!sent[0].body.includes('203.0.113.9'));
    // A secret saved with a trailing newline still works.
    assert.equal((await worker.fetch(post(report(dsn)),{...env,SENTRY_DSN_WEB:`${dsn}\n`})).status,200);
    // Chunked bodies without a length are cut off at the limit.
    const big = new ReadableStream({start(controller){controller.enqueue(new TextEncoder().encode(report(dsn,'x'.repeat(300 * 1024))));controller.close();}});
    assert.equal((await worker.fetch(new Request(`${origin}/test-monitoring`,{method:'POST',body:big,duplex:'half',headers:{authorization}}),configured)).status,413);
  } finally { capture.restore(); }
  // Sentry's rate limit is passed back so the browser backs off.
  const original = globalThis.fetch;
  try {
    const configured = {...env,SENTRY_DSN_WEB:dsn};
    globalThis.fetch = async () => new Response(null,{status:429,headers:{'Retry-After':'60','X-Sentry-Rate-Limits':'60:error:organization'}});
    const limited = await worker.fetch(post(report(dsn)),configured);
    assert.equal(limited.status,429);
    assert.equal(limited.headers.get('retry-after'),'60');
    assert.equal(limited.headers.get('x-sentry-rate-limits'),'60:error:organization');
    globalThis.fetch = async () => { throw new Error('down'); };
    assert.equal((await worker.fetch(post(report(dsn)),configured)).status,502);
  } finally { globalThis.fetch = original; }
});

test('the relay forwards a fresh envelope with only permitted diagnostic fields', async () => {
  const authorization = login().headers.get('authorization');
  const configured = {...env,SENTRY_DSN_WEB:sentryDsn};
  const body = envelope([
    eventItem(),
    // Attachments carry their own byte length and may contain new lines.
    `{"type":"attachment","length":28,"filename":"a.txt"}\nattachment-secret\nline two!!`,
    `{"type":"session"}\n{"sid":"session-secret"}`,
    `{"type":"client_report"}\n{"discarded_events":"client-report-secret"}`,
  ]);
  const capture = captureSentry();
  try {
    const response = await worker.fetch(new Request(`${origin}/test-monitoring`,{method:'POST',body,headers:{authorization}}),configured);
    assert.equal(response.status,200);
    assert.equal(capture.sent.length,1);
    const outbound = capture.sent[0].body;
    for (const leak of LEAKS) assert.ok(!outbound.includes(leak), `outbound report must not contain ${leak}`);
    const lines = outbound.split('\n');
    assert.equal(lines.length,3);
    const header = JSON.parse(lines[0]);
    assert.deepEqual(Object.keys(header).sort(),['dsn','event_id','sent_at']);
    assert.equal(header.dsn,sentryDsn);
    assert.equal(header.event_id,eventId);
    assert.deepEqual(JSON.parse(lines[1]),{type:'event'});
    const event = JSON.parse(lines[2]);
    assert.deepEqual(Object.keys(event).sort(),['environment','event_id','exception','level','platform','release','request','sdk','timestamp']);
    assert.equal(event.environment,'test');
    assert.equal(event.release,'f28e27ff61a19227cb97f82e0143d38fc75b4c9b');
    assert.deepEqual(event.sdk,{name:'sentry.javascript.browser',version:'11.23.0'});
    assert.deepEqual(event.request,{url:'/book'});
    const [exception] = event.exception.values;
    assert.equal(exception.type,'TypeError');
    assert.equal(exception.value,'Cannot read booking for [email] phone [number] at /book');
    assert.deepEqual(exception.mechanism,{type:'onerror',handled:false});
    assert.deepEqual(exception.stacktrace.frames,[{filename:'/assets/index-abc.js',function:'loadBooking',lineno:12,colno:34,in_app:true}]);
  } finally { capture.restore(); }
});

test('the relay drops anything that is not one supported error event', async () => {
  const authorization = login().headers.get('authorization');
  const configured = {...env,SENTRY_DSN_WEB:sentryDsn};
  const unsupported = [
    envelope([eventItem({exception:undefined, message:'just a message'})]),
    envelope([eventItem(browserEvent({level:'info'}))]),
    envelope([eventItem(browserEvent({type:'transaction'}))]),
    envelope([`{"type":"transaction"}\n${JSON.stringify(browserEvent())}`]),
    envelope([`{"type":"session"}\n{"sid":"session-secret"}`]),
    envelope([`{"type":"client_report"}\n{"discarded_events":[]}`]),
    envelope([eventItem(), eventItem()]),
    envelope([eventItem()], {event_id:'not-an-id'}),
    envelope([`{"type":"event"}\nnot json`]),
    envelope([`{"type":"event"}\n[1,2]`]),
  ];
  const capture = captureSentry();
  try {
    for (const body of unsupported) {
      const response = await worker.fetch(new Request(`${origin}/test-monitoring`,{method:'POST',body,headers:{authorization}}),configured);
      assert.equal(response.status,202,body.slice(0,120));
    }
    assert.equal(capture.sent.length,0);
  } finally { capture.restore(); }
});

test('the relay handles envelope variants and refuses unsafe labels and file names', async () => {
  const authorization = login().headers.get('authorization');
  const configured = {...env,SENTRY_DSN_WEB:sentryDsn};
  const post = (body) => worker.fetch(new Request(`${origin}/test-monitoring`,{method:'POST',body,headers:{authorization}}),configured);
  const capture = captureSentry();
  try {
    // Windows line endings and a sized event item without a trailing new line.
    assert.equal((await post(envelope([eventItem()]).replaceAll('\n','\r\n'))).status,200);
    const payload = JSON.stringify(browserEvent());
    assert.equal((await post(envelope([`{"type":"event","length":${new TextEncoder().encode(payload).length}}\n${payload}`]))).status,200);
    assert.equal(capture.sent.length,2);
    // Unsafe release and SDK labels, and file names that are not web addresses or paths.
    const event = browserEvent({release:'ali@example.com', sdk:{name:'99887766', version:'1'}});
    event.exception.values[0].stacktrace.frames = [
      {filename:'data:text/javascript,const name="Ahmed Ali";', function:'a', lineno:1, colno:1},
      {filename:'blob:https://test.example.com/1234', function:'b', lineno:1, colno:1},
      {filename:'<anonymous>', function:'c', lineno:1, colno:1},
      {filename:'//evil.example/x.js', function:'d', lineno:1, colno:1},
    ];
    assert.equal((await post(envelope([eventItem(event)]))).status,200);
    const outbound = capture.sent[2].body;
    for (const leak of ['ali@example.com', '99887766', 'Ahmed', 'test.example.com', 'evil.example', 'anonymous%3E']) assert.ok(!outbound.includes(leak), leak);
    const forwarded = JSON.parse(outbound.split('\n')[2]);
    assert.equal(forwarded.release,undefined);
    assert.equal(forwarded.sdk,undefined);
    assert.deepEqual(forwarded.exception.values[0].stacktrace.frames.map((frame) => frame.filename),['<unknown>','<unknown>','<unknown>','<unknown>']);
    // An empty body is a bad report; more than 20 items stops reading and the event is still found.
    assert.equal((await worker.fetch(new Request(`${origin}/test-monitoring`,{method:'POST',headers:{authorization}}),configured)).status,400);
    const many = envelope([eventItem(), ...Array.from({length:30}, () => `{"type":"client_report"}\n{}`)]);
    assert.equal((await post(many)).status,200);
    assert.equal(capture.sent.length,4);
  } finally { capture.restore(); }
});
