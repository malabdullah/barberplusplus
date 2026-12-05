import assert from 'node:assert/strict';
const assertEquals: typeof assert.deepEqual = assert.deepEqual;
const assertRejects = assert.rejects;
import { checkoutUrl, createHandler, fils, testSite } from './handler.ts';
import { paymentMethodCatalog } from '../_shared/myfatoorah-methods.ts';

const id = '11111111-1111-4111-8111-111111111111';
const invoice = '1234567';
const payment = '07071234567890123456';
function fixture(overrides: Record<string, unknown> = {}) {
  let captures = 0;
  let claimed = false;
  let attempt: any = { id, state: 'creating', createdAt: new Date().toISOString(),
    quote: { totalFils: 22500, paymentMethod: 'KNET' } };
  const calls: any[] = [];
  const provider = (action: string, _id: string, data: any) => {
    calls.push({ action, id: _id, data });
    if (action === 'claim-create') { if (claimed) return Promise.resolve(false); claimed = true; return Promise.resolve(true); }
    if (action === 'attach') attempt = { ...attempt, state: 'pending', checkoutUrl: data.checkoutUrl };
    if (action === 'inquire') return Promise.resolve({ sessionId: invoice });
    if (action === 'capture') { captures++; attempt = { ...attempt, state: 'paid' }; }
    return Promise.resolve(attempt);
  };
  const config: any = { token: 'sandbox-only', acceptsNew: true, allowsStaff: () => Promise.resolve(true), provider,
    manager: () => Promise.resolve({ eligible: true, attempt }),
    fetcher: (url: string, options: any) => {
      calls.push({ url, options });
      return Promise.resolve(Response.json(options.method === 'POST'
        ? { IsSuccess: true, Data: { InvoiceId: invoice, PaymentURL: 'https://demo.myfatoorah.com/KWT/ie/demo' } }
        : { IsSuccess: true, Data: { Invoice: { Id: invoice, Status: 'PAID', ExternalIdentifier: id },
          Transaction: { Status: 'SUCCESS', PaymentId: payment }, Amount: { BaseCurrency: 'KWD', ValueInBaseCurrency: '22.500' } } }));
    }, ...overrides };
  const handler = createHandler(config);
  return { config, calls, get captures() { return captures; },
    send: (data: any) => handler(new Request(testSite + '/myfatoorah-subscription', {
      method: 'POST', headers: { authorization: 'Bearer test-token' },
      body: JSON.stringify({ businessId: id, ...data }),
    })) };
}

Deno.test('fils uses exact three-place KWD amounts', () => {
  assertEquals([fils('22.500'), fils('1.001'), fils('1.0001'), fils(-1), fils(null)], [22500, 1001, null, null, null]);
});
Deno.test('checkout rejects non-sandbox destinations and embedded credentials', async () => {
  for (const url of ['https://api.myfatoorah.com/pay', 'https://evil.test', 'https://x:y@demo.myfatoorah.com/']) {
    await assertRejects(async () => checkoutUrl(url));
  }
});
Deno.test('create uses pinned sandbox API, canonical amount and idempotency key', async () => {
  const f = fixture();
  assertEquals((await f.send({ action: 'start' })).status, 200);
  const call = f.calls.find(c => c.url);
  assertEquals(call.url, 'https://apitest.myfatoorah.com/v3/payments');
  const body = JSON.parse(call.options.body);
  assertEquals(body.Order, { Amount: 22.5, Currency: 'KWD', ExternalIdentifier: id });
  assertEquals(call.options.headers['Idempotency-Key'], 'barber-test-' + id);
  assertEquals(body.NotificationOption, 'LINK');
  assertEquals(f.captures, 0);
});
Deno.test('a duplicate create cannot issue a second checkout', async () => {
  const f = fixture();
  await f.send({ action: 'start' });
  await f.send({ action: 'start' });
  assertEquals(f.calls.filter(c => c.url && c.options.method === 'POST').length, 1);
});
Deno.test('check captures only API-verified invoice and exact amount', async () => {
  const f = fixture();
  await f.send({ action: 'start' });
  const result = await f.send({ action: 'check', paymentId: payment, attemptId: id });
  assertEquals(result.status, 200);
  assertEquals(f.captures, 1);
  assertEquals(f.calls.find(c => c.action === 'capture').data.totalFils, 22500);
});
for (const [label, change] of [
  ['invoice', (d: any) => { d.Invoice.Id = '999999'; }],
  ['reference', (d: any) => { d.Invoice.ExternalIdentifier = 'wrong'; }],
  ['currency', (d: any) => { d.Amount.BaseCurrency = 'USD'; }],
  ['amount', (d: any) => { d.Amount.ValueInBaseCurrency = '0.001'; }],
  ['payment', (d: any) => { d.Transaction.PaymentId = '123'; }],
] as const) {
  Deno.test('check rejects mismatched ' + label, async () => {
    const f = fixture();
    await f.send({ action: 'start' });
    const fetcher = f.config.fetcher;
    f.config.fetcher = async (...args: any[]) => {
      const result = await fetcher(...args); const body = await result.json(); change(body.Data); return Response.json(body);
    };
    assertEquals((await f.send({ action: 'check', paymentId: payment })).status, 503);
    assertEquals(f.captures, 0);
  });
}
Deno.test('declined card stays pending for a same-invoice retry', async () => {
  const f = fixture(); await f.send({ action: 'start' });
  const fetcher = f.config.fetcher;
  f.config.fetcher = async (...args: any[]) => {
    const result = await fetcher(...args); const body = await result.json();
    body.Data.Invoice.Status = 'PENDING'; body.Data.Transaction.Status = 'FAILED'; return Response.json(body);
  };
  assertEquals((await (await f.send({ action: 'check', paymentId: payment })).json()).attempt.state, 'pending');
  assertEquals(f.captures, 0);
});
Deno.test('return hints cannot authorize another attempt', async () => {
  const f = fixture(); await f.send({ action: 'start' });
  assertEquals((await f.send({ action: 'check', paymentId: payment, attemptId: 'other' })).status, 503);
  assertEquals(f.captures, 0);
});
Deno.test('gateway and bearer are both required', async () => {
  const f = fixture({ allowsStaff: () => Promise.resolve(false) });
  assertEquals((await f.send({ action: 'read' })).status, 403);
  const handler = createHandler(fixture().config);
  assertEquals((await handler(new Request(testSite + '/myfatoorah-subscription', { method: 'POST', body: '{}' }))).status, 401);
});

Deno.test('check can recover payment after the browser return was lost', async () => {
  const f = fixture(); await f.send({ action: 'start' });
  const fetcher = f.config.fetcher;
  f.config.fetcher = async (...args: any[]) => {
    const result = await fetcher(...args); const body = await result.json();
    if (String(args[0]).includes('/invoices/')) {
      body.Data.Transactions = [body.Data.Transaction]; delete body.Data.Transaction;
    }
    return Response.json(body);
  };
  assertEquals((await f.send({ action: 'check' })).status, 200);
  assertEquals(f.captures, 1);
  assertEquals(f.calls.filter(c => c.url?.includes('/payments/' + payment)).length, 1);
});
Deno.test('no transactions is pending, not paid or failed', async () => {
  const f = fixture(); await f.send({ action: 'start' });
  f.config.fetcher = () => Promise.resolve(Response.json({ IsSuccess: false, Message: 'No invoices match this InvoiceId' }));
  assertEquals((await (await f.send({ action: 'check' })).json()).attempt.state, 'pending');
  assertEquals(f.captures, 0);
});
Deno.test('expired invoice only closes after matching API evidence', async () => {
  const f = fixture(); await f.send({ action: 'start' });
  const fetcher = f.config.fetcher;
  f.config.fetcher = async (...args: any[]) => {
    const result = await fetcher(...args); const body = await result.json();
    body.Data.Invoice.Status = 'EXPIRED'; body.Data.Transactions = []; return Response.json(body);
  };
  await f.send({ action: 'check' });
  assertEquals(f.calls.some(c => c.action === 'failed'), true);
  assertEquals(f.captures, 0);
});

function expiringFixture(status: string, expiresInMs: number) {
  const f = fixture();
  const fetcher = f.config.fetcher;
  f.config.fetcher = async (...args: any[]) => {
    const result = await fetcher(...args); const body = await result.json();
    if (body.Data?.Invoice) {
      body.Data.Invoice.Status = status;
      body.Data.Invoice.ExpirationDate = new Date(Date.now() + expiresInMs).toISOString();
      if (body.Data.Transaction) body.Data.Transaction.Status = 'FAILED';
    }
    return Response.json(body);
  };
  return f;
}
for (const paymentId of [payment, undefined]) {
  Deno.test(`a declined invoice past its expiry closes as failed (${paymentId ? 'with' : 'without'} return id)`, async () => {
    const f = expiringFixture('PENDING', -60 * 60000); await f.send({ action: 'start' });
    await f.send({ action: 'check', ...(paymentId ? { paymentId } : {}) });
    assertEquals(f.calls.some(c => c.action === 'failed'), true);
    assertEquals(f.captures, 0);
  });
}
Deno.test('a declined invoice that has not expired stays retryable', async () => {
  const f = expiringFixture('PENDING', 60 * 60000); await f.send({ action: 'start' });
  assertEquals((await (await f.send({ action: 'check', paymentId: payment })).json()).attempt.state, 'pending');
  assertEquals(f.calls.some(c => c.action === 'failed'), false);
});
Deno.test('an invoice just past expiry gets a short settling grace period', async () => {
  const f = expiringFixture('PENDING', -30000); await f.send({ action: 'start' });
  await f.send({ action: 'check', paymentId: payment });
  assertEquals(f.calls.some(c => c.action === 'failed'), false);
});
Deno.test('a documented CANCELED invoice closes as failed', async () => {
  const f = expiringFixture('CANCELED', 60 * 60000); await f.send({ action: 'start' });
  await f.send({ action: 'check', paymentId: payment });
  assertEquals(f.calls.some(c => c.action === 'failed'), true);
  assertEquals(f.captures, 0);
});

Deno.test('Gateway parity: simultaneous subscription starts create only one invoice',async()=>{
 const f=fixture();await Promise.all([f.send({action:'start'}),f.send({action:'start'})]);
 assertEquals(f.calls.filter(c=>c.options?.method==='POST').length,1);
});
Deno.test('Gateway parity: uncertain creation is held rather than charging again',async()=>{
 const f=fixture();let creates=0;f.config.fetcher=()=>{creates++;throw Error('simulated connection loss');};
 assertEquals((await f.send({action:'start'})).status,503);
 assertEquals((await f.send({action:'start'})).status,200);assertEquals(creates,1);assertEquals(f.captures,0);
});
Deno.test('Gateway parity: explicit create rejection does not issue paid capacity',async()=>{
 const f=fixture();f.config.fetcher=()=>Promise.resolve(Response.json({IsSuccess:false},{status:422}));
 await f.send({action:'start'});assertEquals(f.calls.some(c=>c.action==='create-rejected'),true);assertEquals(f.captures,0);
});
Deno.test('Gateway parity: capacity creation uses exact prorated fils and cannot outlive the term',async()=>{
 const f=fixture();const end=new Date(Date.now()+360000).toISOString();
 f.config.manager=()=>Promise.resolve({attempt:{id,state:'creating',createdAt:new Date().toISOString(),quote:{kind:'capacity',totalFils:5001,periodEnd:end,paymentMethod:'CARD'}}});
 assertEquals((await f.send({action:'start'})).status,200);
 const body=JSON.parse(f.calls.find(c=>c.url).options.body);
 assertEquals(body.Order.Amount,5.001);assertEquals(Date.parse(body.PaymentExpiry)<=Date.parse(end),true);
});
Deno.test('Gateway parity: a capacity term too close to expiry creates no invoice',async()=>{
 const f=fixture();f.config.manager=()=>Promise.resolve({attempt:{id,state:'creating',createdAt:new Date().toISOString(),quote:{kind:'capacity',totalFils:5001,periodEnd:new Date(Date.now()+30000).toISOString()}}});
 await f.send({action:'start'});assertEquals(f.calls.some(c=>c.url),false);assertEquals(f.calls.some(c=>c.action==='create-rejected'),true);
});
Deno.test('Gateway parity: cancelling a bank transaction keeps the subscription invoice retryable',async()=>{
 const f=fixture();await f.send({action:'start'});const original=f.config.fetcher;
 f.config.fetcher=async(...args:any[])=>{const r=await original(...args);const data=await r.json();data.Data.Invoice.Status='PENDING';data.Data.Transaction.Status='CANCELED';return Response.json(data);};
 const result=await(await f.send({action:'check',paymentId:payment})).json();
 assertEquals(result.attempt.state,'pending');assertEquals(result.attempt.paymentOutcome,'cancelled');assertEquals(f.captures,0);
 assertEquals(f.calls.some(c=>c.action==='failed'),false);
});
for(const status of ['INPROGRESS','AUTHORIZE']) Deno.test('MyFatoorah '+status+' cannot activate a subscription',async()=>{
 const f=fixture();await f.send({action:'start'});const original=f.config.fetcher;
 f.config.fetcher=async(...args:any[])=>{const r=await original(...args);const data=await r.json();data.Data.Invoice.Status='PENDING';data.Data.Transaction.Status=status;return Response.json(data);};
 assertEquals((await(await f.send({action:'check',paymentId:payment})).json()).attempt.state,'pending');assertEquals(f.captures,0);
});
for(const mode of ['network','http-error','invalid-json']) Deno.test('Gateway parity: subscription inquiry '+mode+' never fulfils',async()=>{
 const f=fixture();await f.send({action:'start'});
 f.config.fetcher=()=>{if(mode==='network')throw Error('simulated timeout');return Promise.resolve(mode==='invalid-json'?new Response('not JSON'):Response.json({IsSuccess:false},{status:503}));};
 assertEquals((await f.send({action:'check',paymentId:payment})).status,503);assertEquals(f.captures,0);
});
Deno.test('Gateway parity: unconfigured, invalid-method and forged webhook requests cannot fulfil',async()=>{
 const f=fixture({token:''});assertEquals((await f.send({action:'read'})).status,503);
 const g=fixture();const handler=createHandler(g.config);
 assertEquals((await handler(new Request(testSite+'/myfatoorah-subscription'))).status,405);
 assertEquals((await handler(new Request(testSite+'/myfatoorah-subscription/webhook',{method:'POST',body:'{"status":"paid"}'}))).status,403);
 assertEquals(g.captures,0);assertEquals(g.calls.length,0);
});
Deno.test('null or oversized subscription request bodies are invalid requests',async()=>{
 const f=fixture();const handler=createHandler(f.config);
 for(const raw of ['null','x'.repeat(9000)]) assertEquals((await handler(new Request(testSite+'/myfatoorah-subscription',{method:'POST',headers:{authorization:'Bearer test'},body:raw}))).status,400);
 assertEquals(f.captures,0);
});
Deno.test('a pause refuses new subscription checkouts but still verifies a pending one', async () => {
  for (const acceptsNew of [false, undefined]) {
    const managerCalls: string[] = [];
    const pending = { id, state: 'pending', createdAt: new Date().toISOString(), quote: { totalFils: 22500, paymentMethod: 'KNET' } };
    const f = fixture({ acceptsNew, manager: (_token: string, action: string) => {
      managerCalls.push(action); return Promise.resolve({ eligible: true, attempt: pending });
    } });
    const start = await f.send({ action: 'start' });
    assertEquals(start.status, 409);
    assertEquals(await start.json(), { error: 'PAYMENTS_PAUSED' });
    assertEquals(managerCalls.includes('start'), false);
    assertEquals(f.calls.some(c => c.url && c.options.method === 'POST'), false);
    const check = await f.send({ action: 'check', paymentId: payment, attemptId: id });
    assertEquals(check.status, 200);
    assertEquals(f.captures, 1);
  }
});
Deno.test('while subscriptions are paused, read and check hide the checkout link and report the pause', async () => {
  const pending = { id, state: 'pending', checkoutUrl: 'https://demo.myfatoorah.com/KWT/ie/x', createdAt: new Date().toISOString(), quote: { totalFils: 22500, paymentMethod: 'KNET' } };
  const paused = fixture({ acceptsNew: false, manager: () => Promise.resolve({ eligible: true, attempt: pending }),
    fetcher: () => Promise.resolve(Response.json({ IsSuccess: true, Data: { Invoice: { Id: invoice, Status: 'PENDING', ExternalIdentifier: id }, Transactions: [] } })) });
  const read = await (await paused.send({ action: 'read' })).json();
  assertEquals(read.paymentsPaused, true);
  assertEquals(read.attempt.checkoutUrl, undefined);
  const running = fixture({ acceptsNew: true, manager: () => Promise.resolve({ eligible: true, attempt: pending }) });
  const open = await (await running.send({ action: 'read' })).json();
  assertEquals(open.paymentsPaused, undefined);
  assertEquals(open.attempt.checkoutUrl, pending.checkoutUrl);
});

Deno.test('billing lists enabled methods, refuses a disabled or malformed method at quote, and sends Apple Pay straight through', async () => {
  const enabled = ['KNET', 'APPLE_PAY'];
  const listed = enabled.map(code => ({ code, currency: 'KWD', logo: null }));
  const methods = { list: () => Promise.resolve(listed), lookup: () => Promise.resolve({ methods: listed, known: true }),
    allows: (c: string) => Promise.resolve(enabled.includes(c)), resolve: (c: string) => Promise.resolve(c) };
  const quotes: any[] = [];
  const f = fixture({ methods, manager: (_t: string, action: string, data: any) => {
    if (action === 'quote') { quotes.push(data); return Promise.resolve({ totalFils: 22500, paymentMethod: data.paymentMethod }); }
    return Promise.resolve({ eligible: true, attempt: { id, state: 'creating', createdAt: new Date().toISOString(),
      quote: { totalFils: 22500, paymentMethod: 'APPLE_PAY' } } });
  } });
  assertEquals((await (await f.send({ action: 'methods' })).json()).methods.map((m: any) => m.code), ['KNET', 'APPLE_PAY']);
  assertEquals((await f.send({ action: 'quote', paymentMethod: 'APPLE_PAY', count: 3 })).status, 200);
  const disabled = await f.send({ action: 'quote', paymentMethod: 'CARD', count: 3 });
  assertEquals([disabled.status, (await disabled.json()).error], [409, 'MYFATOORAH_METHOD_DISABLED']);
  assertEquals((await f.send({ action: 'quote', paymentMethod: 'AMEX', count: 3 })).status, 400);
  assertEquals(quotes.map(q => q.paymentMethod), ['APPLE_PAY']);
  await f.send({ action: 'start', requestId: id });
  const create = f.calls.find((c: any) => c.options?.method === 'POST');
  assertEquals(JSON.parse(create.options.body).PaymentMethod, 'APPLE_PAY');
  const paused = fixture({ methods, acceptsNew: false });
  assertEquals(await (await paused.send({ action: 'methods' })).json(), { methods: [], known: true, paymentsPaused: true });
  const outsider = fixture({ methods, manager: () => Promise.resolve({ eligible: false }) });
  assertEquals(await (await outsider.send({ action: 'methods' })).json(), { methods: [], known: true });
});

// The real catalog with a synthetic MyFatoorah answer: a read list (even an
// empty one) allows only its methods; a failed lookup allows KNET and card.
function catalogFixture(answer: () => Response | Promise<Response>) {
  const quotes: any[] = [];
  const methods = paymentMethodCatalog({ api: 'https://apitest.myfatoorah.com/v3/', token: 'sandbox-only',
    fetcher: (url: any) => String(url).endsWith('payment-methods') ? Promise.resolve(answer()) : Promise.reject(new Error('no logo')) });
  const f = fixture({ methods, manager: (_t: string, action: string, data: any) => {
    if (action === 'quote') { quotes.push(data); return Promise.resolve({ totalFils: 22500, paymentMethod: data.paymentMethod ?? 'KNET' }); }
    return Promise.resolve({ eligible: true, attempt: null });
  } });
  const quote = async (paymentMethod?: unknown) => {
    const response = await f.send({ action: 'quote', count: 3, ...(paymentMethod === undefined ? {} : { paymentMethod }) });
    return [response.status, response.status === 200 ? 'ok' : (await response.json()).error];
  };
  return { f, quotes, quote };
}
const listing = (names: string[]) => Response.json({ IsSuccess: true, Data: { PaymentMethods: names.map(ApiName => ({ ApiName, CurrencyIso: 'KWD' })) } });
const disabled = [409, 'MYFATOORAH_METHOD_DISABLED'];

Deno.test('Apple Pay as the only account method: only Apple Pay can be quoted, an omitted method (KNET) is refused', async () => {
  const { f, quotes, quote } = catalogFixture(() => listing(['ApplePay']));
  assertEquals(await (await f.send({ action: 'methods' })).json(), { methods: [{ code: 'APPLE_PAY', currency: 'KWD', logo: null }], known: true });
  assertEquals(await quote('KNET'), disabled);
  assertEquals(await quote('CARD'), disabled);
  assertEquals(await quote('GOOGLE_PAY'), disabled);
  assertEquals(await quote(), disabled);
  assertEquals(await quote(null), disabled);
  assertEquals(await quote('APPLE_PAY'), [200, 'ok']);
  assertEquals(quotes.map(q => q.paymentMethod), ['APPLE_PAY']);
});

Deno.test('a successful empty list allows no subscription quote at all', async () => {
  for (const names of [[], ['Benefit']]) {
    const { f, quotes, quote } = catalogFixture(() => listing(names));
    assertEquals(await (await f.send({ action: 'methods' })).json(), { methods: [], known: true });
    for (const method of ['KNET', 'CARD', 'APPLE_PAY', 'GOOGLE_PAY', undefined, null]) assertEquals(await quote(method), disabled);
    assertEquals(quotes, []);
  }
});

Deno.test('a failed lookup keeps the KNET/card fallback only, including an omitted method', async () => {
  const failures = [() => new Response('down', { status: 502 }), () => Response.json({ IsSuccess: false }),
    () => new Response('<html>', { status: 200 }), () => Response.json({ IsSuccess: true, Data: { PaymentMethods: 'x' } }),
    () => { throw new TypeError('network'); }];
  for (const answer of failures) {
    const { f, quotes, quote } = catalogFixture(answer);
    assertEquals(await (await f.send({ action: 'methods' })).json(), { methods: [], known: false });
    assertEquals(await quote('APPLE_PAY'), disabled);
    assertEquals(await quote('GOOGLE_PAY'), disabled);
    assertEquals(await quote('KNET'), [200, 'ok']);
    assertEquals(await quote('CARD'), [200, 'ok']);
    assertEquals(await quote(), [200, 'ok']);
    assertEquals(quotes.map(q => q.paymentMethod), ['KNET', 'CARD', undefined]);
  }
});

Deno.test('a malformed method is refused before any quote, whatever the list', async () => {
  const { quotes, quote } = catalogFixture(() => listing(['KNET', 'CARD']));
  for (const method of ['', 'AMEX', 'apple_pay', 'knet', 3, true, ['KNET'], { code: 'KNET' }]) assertEquals(await quote(method), [400, 'MYFATOORAH_INVALID']);
  assertEquals(await quote(), [200, 'ok']);
  assertEquals(quotes.length, 1);
});

Deno.test('start re-checks a new attempt\'s method after claiming it and closes it before any MyFatoorah call', async () => {
  const methods = paymentMethodCatalog({ api: 'https://apitest.myfatoorah.com/v3/', token: 'sandbox-only',
    fetcher: () => Promise.resolve(listing(['ApplePay'])) });
  for (const paymentMethod of ['KNET', 'CARD', 'GOOGLE_PAY', undefined, 'AMEX']) {
    // A start that carries a quote the Function never issued.
    const f = fixture({ methods, manager: () => Promise.resolve({ eligible: true, attempt: { id, state: 'creating',
      createdAt: new Date().toISOString(), quote: { totalFils: 22500, ...(paymentMethod ? { paymentMethod } : {}) } } }) });
    const response = await f.send({ action: 'start', requestId: id, paymentMethod });
    assertEquals([response.status, (await response.json()).error], disabled);
    assertEquals(f.calls.filter((c: any) => c.action).map((c: any) => c.action), ['claim-create', 'create-rejected']);
    assertEquals(f.calls.filter((c: any) => c.options?.method === 'POST').length, 0);
  }
  const allowed = fixture({ methods, manager: () => Promise.resolve({ eligible: true, attempt: { id, state: 'creating',
    createdAt: new Date().toISOString(), quote: { totalFils: 22500, paymentMethod: 'APPLE_PAY' } } }) });
  assertEquals((await allowed.send({ action: 'start', requestId: id })).status, 200);
  assertEquals(JSON.parse(allowed.calls.find((c: any) => c.options?.method === 'POST').options.body).PaymentMethod, 'APPLE_PAY');
});

Deno.test('an attempt whose creation was already claimed is never closed by the method re-check', async () => {
  const methods = paymentMethodCatalog({ api: 'https://apitest.myfatoorah.com/v3/', token: 'sandbox-only',
    fetcher: () => Promise.resolve(listing([])) });
  const f = fixture({ methods, manager: () => Promise.resolve({ eligible: true, attempt: { id, state: 'creating',
    createdAt: new Date().toISOString(), quote: { totalFils: 22500, paymentMethod: 'KNET' } } }) });
  assertEquals((await f.send({ action: 'start', requestId: id })).status, 409);  // first start: closed, nothing sent
  const again = await f.send({ action: 'start', requestId: id });  // claim now refused: returned as is
  assertEquals(again.status, 200);
  assertEquals(f.calls.filter((c: any) => c.action === 'create-rejected').length, 1);
  assertEquals(f.calls.filter((c: any) => c.options?.method === 'POST').length, 0);
});
