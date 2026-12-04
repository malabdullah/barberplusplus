import assert from 'node:assert/strict';
import { bookingBackground, bookingSweepPath, myfatoorahBooking, websiteBookingPayments } from './myfatoorah.ts';
const id = '11111111-1111-4111-8111-111111111111';
const capability = '22222222-2222-4222-8222-222222222222';
const invoice = '1234567';
const payment = '07071234567890123456';
function fixture(change: { invoice?: any; detail?: any; url?: string; noTransactions?: boolean; declined?: boolean; expired?: boolean; cancelled?: boolean; transport?: (url: string, options: RequestInit | undefined, response: Response) => Promise<Response> } = {}) {
  let state = 'creating'; let claimed = false; let captures = 0;
  const calls: any[] = [];
  const view = () => ({ id, state, totalFils: 5000, holdUntil: new Date(Date.now() + 7 * 60000).toISOString() });
  const adapter = myfatoorahBooking({ token: 'test-only', rpc: async (action, _id, data) => {
    calls.push({ action, data });
    if (action === 'route') return true;
    if (action === 'start') return { ...view(), create: state === 'creating' };
    if (action === 'claim-create') { if (claimed) return false; claimed = true; return true; }
    if (action === 'attach') state = 'pending';
    if (action === 'read' && data.capability !== capability) return null;
    if (action === 'inquire') return { ...view(), sessionId: invoice };
    if (action === 'capture') { captures++; state = 'paid'; }
    if (action === 'failed') state = 'failed';
    return view();
  }, fetcher: async (url, options) => {
    calls.push({ url, options });
    assert.equal(new URL(String(url)).origin, 'https://apitest.myfatoorah.com');
    if (options?.method === 'POST') { const response = Response.json({ IsSuccess: true, Data: { InvoiceId: invoice, PaymentURL: change.url || 'https://demo.myfatoorah.com/KWT/ie/demo' } }); return change.transport ? await change.transport(String(url), options, response) : response; }
    if (String(url).includes('/invoices/')) {
      if (change.noTransactions) return Response.json({ IsSuccess: false, Message: 'No invoices match this InvoiceId' });
      const response = Response.json({ IsSuccess: true, Data: {
        Invoice: { Id: invoice, ExternalIdentifier: id, Status: change.expired ? 'EXPIRED' : change.declined || change.cancelled ? 'PENDING' : 'PAID' },
        Amount: { BaseCurrency: 'KWD', ValueInBaseCurrency: '5.000' },
        Transactions: change.expired ? [] : [{ PaymentId: payment, Status: change.declined ? 'FAILED' : change.cancelled ? 'CANCELED' : 'SUCCESS' }], ...change.invoice,
      } }); return change.transport ? await change.transport(String(url), options, response) : response;
    }
    return Response.json({ IsSuccess: true, Data: {
      Invoice: { Id: invoice, ExternalIdentifier: id, Status: 'PAID' },
      Transaction: { PaymentId: payment, Status: 'SUCCESS' }, Amount: { BaseCurrency: 'KWD', ValueInBaseCurrency: '5.000' }, ...change.detail,
    } });
  } });
  return { adapter, calls, get captures() { return captures; } };
}
Deno.test('MyFatoorah booking creates one canonical KWD hosted invoice without customer/card details', async () => {
  const f = fixture();
  await f.adapter.start({ id, language: 'en', email: 'guest@example.test' }, capability);
  await f.adapter.start({ id }, capability);
  const creates = f.calls.filter(c => c.options?.method === 'POST');
  assert.equal(creates.length, 1);
  const body = JSON.parse(creates[0].options.body);
  assert.deepEqual(body.Order, { Amount: 5, Currency: 'KWD', ExternalIdentifier: id });
  assert.deepEqual(body.DisplayPaymentMethods, ['knet', 'card']);
  assert.equal(body.Customer, undefined);
  assert.equal(body.IntegrationUrls.Redirection, 'https://barber-test.alabdullah-cs.workers.dev/book?payment=return');
  assert.equal(creates[0].options.headers['Idempotency-Key'], 'barber-test-booking-' + id);
  assert.equal(f.captures, 0);
});
Deno.test('stored invoice and verified payment confirm once without any browser payment hint', async () => {
  const f = fixture(); await f.adapter.start({ id }, capability);
  assert.equal(await f.adapter.check(id), null);
  assert.equal((await f.adapter.check(capability)).state, 'paid');
  await f.adapter.check(capability); assert.equal(f.captures, 1);
});
for (const change of [
  { invoice: { Invoice: { Id: '999', ExternalIdentifier: id } } },
  { invoice: { Amount: { BaseCurrency: 'USD', ValueInBaseCurrency: '5.000' } } },
  { detail: { Invoice: { Id: invoice, ExternalIdentifier: capability, Status: 'PAID' } } },
  { detail: { Amount: { BaseCurrency: 'KWD', ValueInBaseCurrency: '4.999' } } },
  { detail: { Transaction: { PaymentId: payment, Status: 'FAILED' } } },
]) Deno.test('MyFatoorah booking rejects mismatched invoice/payment evidence ' + JSON.stringify(change), async () => {
  const f = fixture(change); await f.adapter.start({ id }, capability);
  await assert.rejects(() => f.adapter.check(capability)); assert.equal(f.captures, 0);
});
Deno.test('declined card remains retryable on the same invoice, while terminal expiry fails', async () => {
  const f = fixture({ declined: true }); await f.adapter.start({ id }, capability);
  assert.equal((await f.adapter.check(capability)).retryableFailure, true);
  assert.equal(f.captures, 0);
  const expired = fixture({ expired: true }); await expired.adapter.start({ id }, capability);
  assert.equal((await expired.adapter.check(capability)).state, 'failed');
});
Deno.test('unopened invoice is pending and a foreign checkout origin is refused', async () => {
  const f = fixture({ noTransactions: true }); await f.adapter.start({ id }, capability);
  assert.equal((await f.adapter.check(capability)).state, 'pending');
  const bad = fixture({ url: 'https://evil.example/pay' });
  await assert.rejects(() => bad.adapter.start({ id }, capability));
});
Deno.test('native Test checkout returns to the fixed app link; the website keeps its own return', async () => {
  const native = fixture(); await native.adapter.start({ id, language: 'ar' }, capability, 0, true);
  const nativeBody = JSON.parse(native.calls.find(c => c.options?.method === 'POST').options.body);
  assert.equal(nativeBody.IntegrationUrls.Redirection, 'https://barber-open-test.alabdullah-cs.workers.dev/payments/provider-return');
  assert.equal(nativeBody.Language, 'AR');
  const web = fixture(); await web.adapter.start({ id }, capability, 0, false);
  const webBody = JSON.parse(web.calls.find(c => c.options?.method === 'POST').options.body);
  assert.match(webBody.IntegrationUrls.Redirection, /\/book\?payment=return$/);
  // A foreign checkout origin is refused for the app as well.
  const bad = fixture({ url: 'https://evil.example/pay' });
  await assert.rejects(() => bad.adapter.start({ id }, capability, 0, true));
});
function walletFixture(walletFils: number) {
  const calls: any[] = []; let state = 'creating';
  const view = () => ({ id, state, totalFils: 5000, externalFils: 5000 - walletFils, holdUntil: new Date(Date.now() + 7 * 60000).toISOString() });
  const adapter = myfatoorahBooking({ token: 'test-only', rpc: async (action, _id, data) => {
    calls.push({ action, data });
    if (action === 'start') return { ...view(), create: true };
    if (action === 'claim-create') return true;
    if (action === 'attach') state = 'pending';
    if (action === 'wallet-capture') state = 'paid';
    if (action === 'inquire') return { ...view(), sessionId: invoice };
    if (action === 'capture') { assert.equal(data.totalFils, 5000 - walletFils); state = 'paid'; }
    return view();
  }, fetcher: async (url, options) => {
    calls.push({ url: String(url), body: options?.body ? JSON.parse(String(options.body)) : undefined });
    if (options?.method === 'POST') return Response.json({ IsSuccess: true, Data: { InvoiceId: invoice, PaymentURL: 'https://demo.myfatoorah.com/KWT/ie/demo' } });
    const amount = { BaseCurrency: 'KWD', ValueInBaseCurrency: (5000 - walletFils) / 1000 };
    if (String(url).includes('/invoices/')) return Response.json({ IsSuccess: true, Data: { Invoice: { Id: invoice, ExternalIdentifier: id, Status: 'PAID' }, Amount: amount, Transactions: [{ PaymentId: payment, Status: 'SUCCESS' }] } });
    return Response.json({ IsSuccess: true, Data: { Invoice: { Id: invoice, ExternalIdentifier: id, Status: 'PAID' }, Transaction: { PaymentId: payment, Status: 'SUCCESS' }, Amount: amount } });
  } });
  return { adapter, calls };
}
Deno.test('wallet plus card charges MyFatoorah only for the card part', async () => {
  const f = walletFixture(2000);
  await f.adapter.start({ id }, capability, 2000);
  assert.equal(f.calls[0].data.wallet_fils, 2000);
  assert.equal(f.calls.find(c => c.body)?.body.Order.Amount, 3);
  const result = await f.adapter.check(capability);
  assert.equal(result.state, 'paid');
});
Deno.test('a fully wallet-funded booking completes without contacting MyFatoorah', async () => {
  const f = walletFixture(5000);
  const result = await f.adapter.start({ id }, capability, 5000);
  assert.equal(result.state, 'paid');
  assert.deepEqual(f.calls.map(c => c.action).filter(Boolean), ['start', 'wallet-capture']);
  assert.equal(f.calls.filter(c => c.url).length, 0);
});
Deno.test('approval checkout passes the chosen wallet amount', async () => {
  const f = walletFixture(1000);
  await f.adapter.approvalCheckout(id, capability, 1000, { account_user_id: id }, 'en');
  assert.equal(f.calls[0].action, 'approval-checkout'); assert.equal(f.calls[0].data.wallet_fils, 1000);
});
Deno.test('website payments use MyFatoorah only; unenrolled shops get shared at-shop slots', async () => {
  let enrolled = false; const used: string[] = [];
  const adapter: any = { route: () => Promise.resolve(enrolled), slots: () => Promise.resolve('myfatoorah'),
    start: () => { used.push('start'); return Promise.resolve('myfatoorah-start'); },
    check: () => { used.push('check'); return Promise.resolve(null); } };
  const website = websiteBookingPayments(adapter, () => Promise.resolve({ slots: ['10:00'], pay_at_shop: true, online_payment: true, wallet_payment: true }), true);
  assert.deepEqual(await website.slots({}), { slots: ['10:00'], pay_at_shop: true, online_payment: false, wallet_payment: false, approval_payment: false }); enrolled = true;
  assert.equal(await website.slots({}), 'myfatoorah');
  enrolled = false;
  assert.equal(await website.start({ id }, capability), 'myfatoorah-start');
  await website.check(capability);
  assert.deepEqual(used, ['start', 'check']);
});
Deno.test('booking sweep runs the MyFatoorah check on its own and keeps other paths intact', async () => {
  const secret = 'a'.repeat(64); const order: string[] = [];
  const sweep = (path = bookingSweepPath, headers: Record<string, string> = { 'x-booking-sweep': secret }, method = 'POST') =>
    new Request('https://example.test/functions/v1' + path, { method, headers });
  const web = () => { order.push('web'); return Promise.resolve(new Response('web')); };
  const mf = { sweep: (value: string) => { assert.equal(value, secret); order.push('myfatoorah'); return Promise.resolve(); } };
  const onlyMf = bookingBackground({ myfatoorah: mf, web });
  assert.equal((await onlyMf(sweep())).status, 204);
  assert.equal((await onlyMf(sweep(bookingSweepPath, {}))).status, 401);
  assert.equal((await onlyMf(sweep(bookingSweepPath, { 'x-booking-sweep': secret }, 'GET'))).status, 405);
  assert.equal(await (await onlyMf(sweep('/customer-booking'))).text(), 'web');
  assert.deepEqual(order, ['myfatoorah', 'web']);
  const failing = bookingBackground({ myfatoorah: { sweep: () => Promise.reject(Error('P0001 UPAYMENTS_FORBIDDEN')) }, web });
  assert.equal((await failing(sweep())).status, 403);
  const down = bookingBackground({ myfatoorah: { sweep: () => Promise.reject(Error('timeout')) }, web });
  assert.equal((await down(sweep())).status, 503);
  assert.equal(await (await onlyMf(sweep('/customer-booking/old/sweep'))).text(), 'web');
  assert.equal((await bookingBackground({ web })(sweep())).status, 404);
});
Deno.test('booking sweep records the payment pause at start and after each sweep, and a failed record never blocks', async () => {
  const secret = 'b'.repeat(64); let synced = 0;
  const sweep = (headers: Record<string, string> = { 'x-booking-sweep': secret }) =>
    new Request('https://example.test/functions/v1' + bookingSweepPath, { method: 'POST', headers });
  const web = () => Promise.resolve(new Response('web'));
  const background = bookingBackground({ myfatoorah: { sweep: () => Promise.resolve() }, web, syncPause: () => { synced++; return Promise.resolve(); } });
  assert.equal(synced, 1);
  assert.equal((await background(sweep())).status, 204);
  assert.equal(synced, 2);
  assert.equal((await background(sweep({}))).status, 401);
  assert.equal(await (await background(new Request('https://example.test/functions/v1/customer-booking'))).text(), 'web');
  assert.equal(synced, 2);
  const failingSweep = bookingBackground({ myfatoorah: { sweep: () => Promise.reject(Error('timeout')) }, web, syncPause: () => { synced++; return Promise.resolve(); } });
  assert.equal((await failingSweep(sweep())).status, 503);
  assert.equal(synced, 3);
  const brokenSync = bookingBackground({ myfatoorah: { sweep: () => Promise.resolve() }, web, syncPause: () => Promise.reject(Error('PGRST202 missing')) });
  assert.equal((await brokenSync(sweep())).status, 204);
  await new Promise(resolve => setTimeout(resolve, 0));
});
Deno.test('Gateway parity: cancelled bank transaction remains retryable on its pending MyFatoorah invoice', async () => {
  const f=fixture({cancelled:true});await f.adapter.start({id},capability);
  const result=await f.adapter.check(capability);
  assert.equal(result.state,'pending');assert.equal(result.retryableFailure,true);assert.equal(f.captures,0);
});
Deno.test('Gateway parity: simultaneous starts issue one invoice', async () => {
  const f=fixture();await Promise.all([f.adapter.start({id},capability),f.adapter.start({id},capability)]);
  assert.equal(f.calls.filter(c=>c.options?.method==='POST').length,1);
});
Deno.test('Gateway parity: uncertain create is not repeated after a lost connection', async () => {
  const f=fixture({transport:async(_url,options,response)=>{if(options?.method==='POST')throw Error('simulated network interruption');return response;}});
  await assert.rejects(()=>f.adapter.start({id},capability));
  await f.adapter.start({id},capability);
  assert.equal(f.calls.filter(c=>c.options?.method==='POST').length,1);assert.equal(f.captures,0);
});
Deno.test('Gateway parity: explicit creation rejection never confirms a booking', async () => {
  const f=fixture({transport:async(_url,options,response)=>options?.method==='POST'?Response.json({IsSuccess:false},{status:422}):response});
  assert.equal((await f.adapter.start({id},capability)).state,'failed');assert.equal(f.captures,0);
});
for(const mode of ['http-error','network','invalid-json'] as const) Deno.test('Gateway parity: inquiry '+mode+' cannot capture or create another invoice', async()=>{
  const f=fixture({transport:async(_url,options,response)=>{
    if(options?.method==='POST')return response;
    if(mode==='network')throw Error('simulated timeout');
    return mode==='invalid-json'?new Response('not JSON'):Response.json({IsSuccess:false},{status:503});
  }});
  await f.adapter.start({id},capability);await assert.rejects(()=>f.adapter.check(capability));
  assert.equal(f.captures,0);assert.equal(f.calls.filter(c=>c.options?.method==='POST').length,1);
});
for(const status of ['INPROGRESS','AUTHORIZE','CANCELED']) Deno.test('MyFatoorah '+status+' transaction is never treated as captured money',async()=>{
  const f=fixture({invoice:{Invoice:{Id:invoice,ExternalIdentifier:id,Status:'PENDING'},Transactions:[{PaymentId:payment,Status:status}]}});
  await f.adapter.start({id},capability);assert.equal((await f.adapter.check(capability)).state,'pending');assert.equal(f.captures,0);
});
Deno.test('Gateway parity: a successful retry among failed transactions confirms once',async()=>{
  const f=fixture({invoice:{Transactions:[{PaymentId:'123',Status:'FAILED'},{PaymentId:payment,Status:'SUCCESS'},{PaymentId:'456',Status:'CANCELED'}]}});
  await f.adapter.start({id},capability);assert.equal((await f.adapter.check(capability)).state,'paid');assert.equal(f.captures,1);
});
Deno.test('Gateway parity: provider link expires inside the booking hold and respects Arabic',async()=>{
  const f=fixture();const started=await f.adapter.start({id,language:'ar'},capability);
  const body=JSON.parse(f.calls.find(c=>c.options?.method==='POST').options.body);
  assert.equal(body.Language,'AR');assert(Date.parse(body.PaymentExpiry)<Date.parse(started.holdUntil));
});
Deno.test('Gateway parity: sweep recovers without a browser return and defers failures',async()=>{
  const calls:string[]=[];let inquiries=0;
  const adapter=myfatoorahBooking({token:'test-only',rpc:async action=>{
    calls.push(action);
    if(action==='sweep')return [id];
    if(action==='inquire')return {id,state:'pending',sessionId:invoice};
    return null;
  },fetcher:async()=>{inquiries++;throw Error('simulated provider timeout');}});
  await adapter.sweep('synthetic-only');assert.deepEqual(calls,['sweep','inquire','defer']);assert.equal(inquiries,1);
});

function refundFixture(options: { inquire?: Record<string, unknown>; create?: (body: any) => Response | Promise<Response> } = {}) {
  const calls: any[] = []; const posts: any[] = []; let claims = 0;
  let ref: Record<string, unknown> = { id, state: 'paid', totalFils: 5000, paymentId: payment, refundState: null, refundOrderId: null, refundDue: true, ...options.inquire };
  const adapter = myfatoorahBooking({ token: 'test-only', rpc: async (action, _id, data) => {
    calls.push({ action, data });
    if (action === 'sweep') return [id];
    if (action === 'inquire') return ref;
    if (action === 'claim-refund') { claims++; if (ref.refundState !== null) return false; ref = { ...ref, refundState: 'requesting', refundDue: false }; return true; }
    if (action === 'refund-pending') ref = { ...ref, refundState: 'pending', refundOrderId: data.refundOrderId };
    if (action === 'refunded') ref = { ...ref, refundState: 'refunded' };
    if (action === 'refund-review') ref = { ...ref, refundState: 'review' };
    return ref;
  }, fetcher: async (url, init) => {
    assert.equal(new URL(String(url)).origin, 'https://apitest.myfatoorah.com');
    if (init?.method === 'POST') { const body = JSON.parse(String(init.body)); posts.push(body); return options.create ? await options.create(body) : Response.json({ IsSuccess: true, Data: { Refund: { Id: '9001', Status: 'Pending' }, Amount: { BaseCurrency: 'KWD', ValueInBaseCurrency: 5 } } }, { status: 201 }); }
    throw Error('no refund status lookups are expected');
  } });
  return { adapter, calls, posts, get ref() { return ref; }, get claims() { return claims; } };
}
const sweepSecret = 'b'.repeat(64);
Deno.test('a split wallet booking refund asks MyFatoorah only for the card part', async () => {
  const f = refundFixture({ inquire: { externalFils: 3000 },
    create: () => Response.json({ IsSuccess: true, Data: { Refund: { Id: '9001', Status: 'Pending' }, Amount: { BaseCurrency: 'KWD', ValueInBaseCurrency: 3 } } }, { status: 201 }) });
  await f.adapter.sweep(sweepSecret);
  assert.equal(f.posts[0].Amount, 3);
  assert.equal(f.ref.refundState, 'refunded');
});
Deno.test('a cancelled paid booking gets one MyFatoorah refund request for the exact amount', async () => {
  const f = refundFixture();
  await f.adapter.sweep(sweepSecret);
  assert.deepEqual(f.posts, [{ PaymentId: payment, Amount: 5, ExternalIdentifier: id, Comment: 'Barber++ Test booking refund' }]);
  assert.equal(f.ref.refundState, 'refunded'); assert.equal(f.ref.refundOrderId, '9001');
  await f.adapter.sweep(sweepSecret);
  assert.equal(f.posts.length, 1);
  assert.equal(f.calls.filter(c => c.action === 'defer').length, 2);
});
Deno.test('a request recorded before an interruption is finished without asking MyFatoorah again', async () => {
  const f = refundFixture({ inquire: { refundState: 'pending', refundOrderId: '9001', refundDue: false } });
  await f.adapter.sweep(sweepSecret);
  assert.equal(f.ref.refundState, 'refunded'); assert.equal(f.posts.length, 0);
});
Deno.test('an unclear refund answer is never sent twice and goes to review', async () => {
  for (const create of [
    () => { throw Error('simulated network interruption'); },
    () => Response.json({ IsSuccess: false, Message: 'Insufficient balance' }, { status: 400 }),
    () => Response.json({ IsSuccess: true, Data: { Refund: { Id: '9001', Status: 'Pending' }, Amount: { BaseCurrency: 'KWD', ValueInBaseCurrency: 4 } } }, { status: 201 }),
  ]) {
    const f = refundFixture({ create });
    await f.adapter.sweep(sweepSecret);
    await f.adapter.sweep(sweepSecret);
    assert.equal(f.posts.length, 1); assert.equal(f.ref.refundState, 'review'); assert.equal(f.claims, 1);
  }
});
Deno.test('a malformed refund receipt ID goes to review instead of being recorded', async () => {
  for (const Id of [true, false, null, {}, ['9001'], 0, -5, 1.5, '', 'has space']) {
    const f = refundFixture({ create: () => Response.json({ IsSuccess: true, Data: { Refund: { Id, Status: 'Pending' }, Amount: { BaseCurrency: 'KWD', ValueInBaseCurrency: 5 } } }, { status: 201 }) });
    await f.adapter.sweep(sweepSecret);
    assert.equal(f.posts.length, 1); assert.equal(f.ref.refundState, 'review', `Id ${JSON.stringify(Id)}`);
    assert.equal(f.calls.some(c => c.action === 'refund-pending' || c.action === 'refunded'), false);
  }
});
Deno.test('a whole-number refund receipt ID is accepted', async () => {
  const f = refundFixture({ create: () => Response.json({ IsSuccess: true, Data: { Refund: { Id: 9001, Status: 'Pending' }, Amount: { BaseCurrency: 'KWD', ValueInBaseCurrency: 5 } } }, { status: 201 }) });
  await f.adapter.sweep(sweepSecret);
  assert.equal(f.ref.refundState, 'refunded'); assert.equal(f.ref.refundOrderId, '9001');
});
Deno.test('no refund request without a verified MyFatoorah payment id', async () => {
  const f = refundFixture({ inquire: { paymentId: null } });
  await f.adapter.sweep(sweepSecret);
  assert.equal(f.posts.length, 0); assert.equal(f.ref.refundState, 'review');
});
Deno.test('a paid booking that is not cancelled is never refunded', async () => {
  const f = refundFixture({ inquire: { refundDue: false } });
  await f.adapter.sweep(sweepSecret);
  assert.equal(f.posts.length, 0); assert.equal(f.claims, 0); assert.equal(f.ref.refundState, null);
});

Deno.test('a payment pause offers pay at the shop and refuses every new online payment before anything is held', async () => {
  const used: string[] = [];
  const adapter: any = {
    route: () => Promise.resolve(true),
    slots: () => Promise.resolve({ slots: ['10:00'], pay_at_shop: true, online_payment: true, wallet_payment: true, approval_payment: true }),
    start: () => { used.push('start'); return Promise.resolve(null); },
    requestApproval: () => { used.push('requestApproval'); return Promise.resolve(null); },
    approvalCheckout: () => { used.push('approvalCheckout'); return Promise.resolve(null); },
    check: (cap: string) => { used.push('check'); return Promise.resolve(cap === capability ? { id, state: 'paid' } : cap === pendingCap ? { id, state: 'pending', checkoutUrl: 'https://demo.myfatoorah.com/KWT/ie/x' } : null); },
  };
  const fresh = '33333333-3333-4333-8333-333333333333';
  const pendingCap = '44444444-4444-4444-8444-444444444444';
  for (const paused of [websiteBookingPayments(adapter, () => Promise.resolve({})), websiteBookingPayments(adapter, () => Promise.resolve({}), false)]) {
    assert.equal(paused.paused, true);
    assert.deepEqual(await paused.slots({}), { slots: ['10:00'], pay_at_shop: true, online_payment: false, wallet_payment: false, approval_payment: false, payments_paused: true });
    await assert.rejects(async () => await paused.start({ id }, fresh), /PAYMENTS_PAUSED/);
    await assert.rejects(async () => await paused.start({ id }, fresh, 2500), /PAYMENTS_PAUSED/);
    await assert.rejects(async () => await paused.requestApproval!({ id }), /PAYMENTS_PAUSED/);
    await assert.rejects(async () => await paused.approvalCheckout!(id, fresh, 0, {}, 'en'), /PAYMENTS_PAUSED/);
    // A retry after a lost answer gets the existing attempt back, never a refusal that hides it.
    assert.deepEqual(await paused.start({ id }, capability), { id, state: 'paid' });
    assert.deepEqual(await paused.approvalCheckout!(id, capability, 0, {}, 'en'), { id, state: 'paid' });
    assert.deepEqual(await paused.check(capability), { id, state: 'paid' });
    // A pending attempt is reported without its checkout link while paused.
    assert.deepEqual(await paused.check(pendingCap), { id, state: 'pending' });
    assert.deepEqual(await paused.start({ id }, pendingCap), { id, state: 'pending' });
  }
  const running = websiteBookingPayments(adapter, () => Promise.resolve({}), true);
  assert.equal(running.paused, false);
  assert.equal((await running.check(pendingCap) as any).checkoutUrl, 'https://demo.myfatoorah.com/KWT/ie/x');
  assert.equal(used.includes('start') || used.includes('approvalCheckout') || used.includes('requestApproval'), false);
});

Deno.test('a payment pause never stops the sweep from reconciling or refunding', async () => {
  const actions: string[] = [];
  const adapter = myfatoorahBooking({ token: 'test-only', rpc: async (action) => {
    actions.push(action);
    if (action === 'sweep') return [id];
    if (action === 'inquire') return { state: 'paid', refundDue: true, paymentId: '0707', totalFils: 5000 };
    if (action === 'claim-refund') return true;
    return null;
  }, fetcher: async () => Response.json({ IsSuccess: true, Data: { Refund: { Id: 'R1' }, Amount: { BaseCurrency: 'KWD', ValueInBaseCurrency: '5.000' } } }) });
  // The pause lives in websiteBookingPayments only; the sweep path takes no pause input.
  const background = bookingBackground({ myfatoorah: adapter, web: () => Promise.resolve(new Response(null, { status: 418 })) });
  const response = await background(new Request('https://x.test' + bookingSweepPath, { method: 'POST', headers: { 'x-booking-sweep': 'a'.repeat(64) } }));
  assert.equal(response.status, 204);
  assert.deepEqual(actions, ['sweep', 'inquire', 'claim-refund', 'refund-pending', 'refunded', 'defer']);
});
Deno.test('a picked, enabled method goes straight to that method once; resume and paused start ignore new picks', async () => {
  const creates: any[] = []; let state = 'creating'; let claimed = false;
  const view = () => ({ id, state, totalFils: 5000, holdUntil: new Date(Date.now() + 7 * 60000).toISOString() });
  const enabled = ['KNET', 'CARD'];
  const adapter = myfatoorahBooking({ token: 'test-only',
    methods: { list: () => Promise.resolve(enabled.map(code => ({ code, currency: 'KWD', logo: null })) as any), resolve: (c: any) => Promise.resolve(c && enabled.includes(c) ? c : null) },
    rpc: async (action) => {
      if (action === 'start' || action === 'approval-checkout') return { ...view(), create: state === 'creating' };
      if (action === 'claim-create') { if (claimed) return false; claimed = true; return true; }
      if (action === 'attach') state = 'pending';
      if (action === 'read') return view();
      return view();
    },
    fetcher: async (_url, options) => {
      creates.push(JSON.parse(String(options?.body)));
      return Response.json({ IsSuccess: true, Data: { InvoiceId: invoice, PaymentURL: 'https://demo.myfatoorah.com/KWT/ie/demo' } });
    } });
  await adapter.start({ id, language: 'ar' }, capability, undefined, false, 'CARD');
  await adapter.start({ id, language: 'ar' }, capability, undefined, false, 'KNET');
  assert.equal(creates.length, 1);
  assert.equal(creates[0].PaymentMethod, 'CARD');
  assert.equal(creates[0].DisplayPaymentMethods, undefined);
  assert.deepEqual((await adapter.methods()).map((m: any) => m.code), ['KNET', 'CARD']);
  // A method switched off at MyFatoorah falls back to the hosted choice.
  state = 'creating'; claimed = false;
  await adapter.approvalCheckout(id, capability, 0, {}, 'en', false, 'APPLE_PAY');
  assert.equal(creates[1].PaymentMethod, undefined);
  assert.deepEqual(creates[1].DisplayPaymentMethods, ['knet', 'card']);
  const web = websiteBookingPayments(adapter, () => Promise.resolve({}), false);
  assert.deepEqual(await web.methods(), [], 'no picker while payments are paused');
  const live = websiteBookingPayments(adapter, () => Promise.resolve({}), true);
  state = 'creating'; claimed = false;
  await live.start({ id, language: 'en' }, capability, 1000, false, 'KNET');
  assert.equal(creates[2].PaymentMethod, 'KNET');
  assert.match(creates[2].IntegrationUrls.Redirection, /\/book\?payment=return$/);
  // A native Test app picks the same way; only its return address differs.
  state = 'creating'; claimed = false;
  await live.start({ id, language: 'en' }, capability, 1000, true, 'CARD');
  assert.equal(creates[3].PaymentMethod, 'CARD');
  assert.equal(creates[3].IntegrationUrls.Redirection, 'https://barber-open-test.alabdullah-cs.workers.dev/payments/provider-return');
  state = 'creating'; claimed = false;
  await live.approvalCheckout(id, capability, 0, {}, 'en', true, 'KNET');
  assert.equal(creates[4].PaymentMethod, 'KNET');
  assert.equal(creates[4].IntegrationUrls.Redirection, 'https://barber-open-test.alabdullah-cs.workers.dev/payments/provider-return');
  // Paused: a native start never creates a new invoice either.
  const before = creates.length; state = 'creating'; claimed = false;
  await web.start({ id, language: 'en' }, capability, 0, true, 'KNET');
  assert.equal(creates.length, before);
});
Deno.test('without a method catalog the hosted page keeps offering KNET and card', async () => {
  const f = fixture();
  await f.adapter.start({ id, language: 'en' }, capability, undefined, false, 'KNET');
  const body = JSON.parse(f.calls.find(c => c.options?.method === 'POST').options.body);
  assert.equal(body.PaymentMethod, undefined);
  assert.deepEqual(body.DisplayPaymentMethods, ['knet', 'card']);
});
