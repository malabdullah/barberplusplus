import { strict as assert } from 'node:assert';
import { createWalletHandler, walletProject, walletSite } from './handler.ts';

const id = '10000000-0000-4000-8000-000000000001';
const endpoint = walletProject + '/functions/v1/b-wallet';
const identity = { user_id: id, session_id: id };
const invoice = '7654321';
const payment = '0707987654321';
const sweepKey = 'c'.repeat(64);

function provider(change: { invoice?: Data; detail?: Data; transactions?: Data[]; missing?: boolean } = {}) {
  const calls: { url: string; init?: RequestInit }[] = [];
  const fetcher = (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init });
    assert.equal(new URL(String(url)).origin, 'https://apitest.myfatoorah.com');
    if (String(url).includes('/invoices/')) {
      if (change.missing) return Promise.resolve(Response.json({ IsSuccess: false, Message: 'No invoices match this InvoiceId' }));
      return Promise.resolve(Response.json({ IsSuccess: true, Data: {
        Invoice: { Id: invoice, ExternalIdentifier: id, Status: 'PAID', ...change.invoice },
        Amount: { BaseCurrency: 'KWD', ValueInBaseCurrency: '1.250' },
        Transactions: change.transactions ?? [{ PaymentId: payment, Status: 'SUCCESS' }],
      } }));
    }
    return Promise.resolve(Response.json({ IsSuccess: true, Data: {
      Invoice: { Id: invoice, ExternalIdentifier: id, Status: 'PAID' }, Transaction: { PaymentId: payment, Status: 'SUCCESS' },
      Amount: { BaseCurrency: 'KWD', ValueInBaseCurrency: 1.25 }, ...change.detail,
    } }));
  };
  return { calls, fetcher };
}
type Data = Record<string, any>;

Deno.test('wallet top-up is gated and creates one MyFatoorah invoice for a new valid signed-in intent', async () => {
  let starts = 0; const posts: Data[] = []; const headers: Headers[] = [];
  const handler = createWalletHandler({ acceptsNew: true,
    token: 'unit-test-token', allows: req => Promise.resolve(req.headers.get('x-test') === 'allowed'),
    identify: token => Promise.resolve(token === 'signed-in' ? identity : null),
    rpc: (action, _id, data) => {
      if (action === 'start') {
        assert.equal(data.amount_fils, 1250);
        return Promise.resolve({ id, state: 'creating', amountFils: '1250', create: ++starts === 1 });
      }
      assert.equal(action, 'attach');
      assert.equal(data.session_id, invoice);
      return Promise.resolve({ id, state: 'pending', checkoutUrl: data.checkout_url });
    },
    fetcher: (url, init) => {
      assert.equal(String(url), 'https://apitest.myfatoorah.com/v3/payments');
      posts.push(JSON.parse(String(init?.body))); headers.push(new Headers(init?.headers));
      return Promise.resolve(Response.json({ IsSuccess: true, Data: { InvoiceId: Number(invoice), PaymentURL: 'https://demo.myfatoorah.com/KWT/ie/topup' } }, { status: 201 }));
    },
  });
  const call = (amountFils: number, extra: Record<string, string>) => handler(new Request(walletSite, {
    method: 'POST', headers: extra, body: JSON.stringify({ action: 'start', id, amountFils, language: 'ar' }),
  }));
  assert.equal((await call(1250, {})).status, 403);
  assert.equal((await call(1250, { 'x-test': 'allowed' })).status, 401);
  const signedIn = { 'x-test': 'allowed', Authorization: 'Bearer signed-in' };
  assert.equal((await call(12.5, signedIn)).status, 400);
  const first = await (await call(1250, signedIn)).json();
  assert.equal(first.topup.state, 'pending');
  assert.equal(first.topup.checkoutUrl, 'https://demo.myfatoorah.com/KWT/ie/topup');
  assert.equal((await call(1250, signedIn)).status, 200);
  assert.equal(posts.length, 1);
  assert.deepEqual(posts[0].Order, { Amount: 1.25, Currency: 'KWD', ExternalIdentifier: id });
  assert.equal(posts[0].Language, 'AR');
  assert.equal(posts[0].IntegrationUrls.Redirection, walletSite + '/customer/wallet?payment=return');
  assert.equal(headers[0].get('Idempotency-Key'), 'barber-test-topup-' + id);
});

Deno.test('an unexpected checkout link or lost answer leaves the top-up in review, never a second invoice', async () => {
  for (const reply of [
    () => Response.json({ IsSuccess: true, Data: { InvoiceId: invoice, PaymentURL: 'https://evil.example/pay' } }, { status: 201 }),
    () => { throw Error('simulated network interruption'); },
  ]) {
    const actions: string[] = [];
    const handler = createWalletHandler({ acceptsNew: true, token: 't', allows: () => Promise.resolve(true), identify: () => Promise.resolve(identity),
      rpc: action => { actions.push(action); return Promise.resolve(action === 'start' ? { id, state: 'creating', amountFils: '1250', create: true } : { id, state: 'review' }); },
      fetcher: () => Promise.resolve(reply()) });
    const response = await handler(new Request(walletSite, { method: 'POST', body: JSON.stringify({ action: 'start', id, amountFils: 1250 }) }));
    assert.equal((await response.json()).topup.state, 'review');
    assert.deepEqual(actions, ['start', 'review']);
  }
});

Deno.test('the sweep credits a top-up only after verifying the bound MyFatoorah invoice and payment', async () => {
  for (const [change, credited] of [
    [{}, true],
    [{ detail: { Amount: { BaseCurrency: 'KWD', ValueInBaseCurrency: 1 } } }, false],
    [{ invoice: { ExternalIdentifier: 'other' } }, false],
    [{ detail: { Invoice: { Id: invoice, ExternalIdentifier: id, Status: 'PENDING' } } }, false],
  ] as [Data, boolean][]) {
    const captured: Data[] = []; const p = provider(change);
    const handler = createWalletHandler({ acceptsNew: true, token: 't', allows: () => Promise.resolve(false), identify: () => Promise.resolve(null), fetcher: p.fetcher,
      rpc: (action, attempt, data) => {
        if (action === 'due-ids') { assert.equal(data.worker_key, sweepKey); return Promise.resolve([id]); }
        assert.equal(attempt, id);
        if (action === 'reconcile') return Promise.resolve({ id, state: 'pending', sessionId: invoice, amountFils: '1250', provider: 'myfatoorah' });
        if (action === 'capture') captured.push(data);
        return Promise.resolve(null);
      } });
    const response = await handler(new Request(endpoint + '/sweep', { method: 'POST', headers: { 'x-booking-sweep': sweepKey } }));
    assert.equal(response.status, 204);
    assert.deepEqual(captured, credited ? [{ session_id: invoice, track_id: 'myfatoorah:' + payment, order_id: invoice, amount_fils: 1250, currency: 'KWD' }] : []);
  }
});

Deno.test('a closed unpaid invoice fails the top-up; an open one and pre-switch top-ups are left alone', async () => {
  const run = async (topup: Data, change: Data) => {
    const actions: string[] = []; const p = provider(change);
    const handler = createWalletHandler({ acceptsNew: true, token: 't', allows: () => Promise.resolve(false), identify: () => Promise.resolve(null), fetcher: p.fetcher,
      rpc: (action, _id, data) => {
        actions.push(action);
        if (action === 'due-ids') return Promise.resolve([id]);
        if (action === 'reconcile') return Promise.resolve({ id, state: 'pending', sessionId: invoice, amountFils: '1250', provider: 'myfatoorah', ...topup });
        if (action === 'fail') assert.equal(data.session_id, invoice);
        return Promise.resolve(null);
      } });
    await handler(new Request(endpoint + '/sweep', { method: 'POST', headers: { 'x-booking-sweep': sweepKey } }));
    return { actions, lookups: p.calls.length };
  };
  assert.deepEqual((await run({}, { invoice: { Status: 'EXPIRED' }, transactions: [] })).actions, ['due-ids', 'reconcile', 'fail', 'delay']);
  assert.deepEqual((await run({}, { invoice: { Status: 'PENDING' }, transactions: [{ PaymentId: payment, Status: 'FAILED' }] })).actions, ['due-ids', 'reconcile', 'delay']);
  const legacy = await run({ provider: 'retired-provider', sessionId: 'legacy_session_token' }, {});
  assert.deepEqual(legacy.actions, ['due-ids', 'reconcile', 'delay']); assert.equal(legacy.lookups, 0);
});

Deno.test('the sweep requires its worker key and there is no unsigned webhook route', async () => {
  const handler = createWalletHandler({ acceptsNew: true, token: 't', allows: () => Promise.resolve(false), identify: () => Promise.resolve(null),
    rpc: () => Promise.reject(Error('no database call expected')), fetcher: () => Promise.reject(Error('no provider call expected')) });
  assert.equal((await handler(new Request(endpoint + '/sweep', { method: 'POST' }))).status, 401);
  assert.equal((await handler(new Request(endpoint + '/webhook/' + id.replaceAll('-', ''), { method: 'POST', body: '{}' }))).status, 403);
  assert.equal((await handler(new Request(endpoint, { method: 'GET' }))).status, 405);
});

Deno.test('paused or unconfigured: no new top-up, but an existing paid top-up is still credited', async () => {
  for (const acceptsNew of [false, undefined]) {
    const actions: string[] = []; const captured: Data[] = []; const p = provider();
    const handler = createWalletHandler({ acceptsNew, token: 't', allows: () => Promise.resolve(true),
      identify: () => Promise.resolve(identity), fetcher: p.fetcher,
      rpc: (action, _id, data) => {
        actions.push(action);
        if (action === 'latest') return Promise.resolve(null);
        if (action === 'read') return Promise.resolve(_id === id ? { id, state: captured.length ? 'credited' : 'pending', amountFils: '1250', checkoutUrl: 'https://demo.myfatoorah.com/KWT/ie/x' } : null);
        if (action === 'due-ids') return Promise.resolve([id]);
        if (action === 'reconcile') return Promise.resolve({ id, state: 'pending', sessionId: invoice, amountFils: '1250', provider: 'myfatoorah' });
        if (action === 'capture') captured.push(data);
        return Promise.resolve(null);
      } });
    const call = (body: Data) => handler(new Request(endpoint, { method: 'POST', headers: { authorization: 'Bearer signed-in' }, body: JSON.stringify(body) }));
    const start = await call({ action: 'start', id: '10000000-0000-4000-8000-000000000002', amountFils: 1250 });
    assert.equal(start.status, 403); assert.deepEqual(await start.json(), { error: 'WALLET_DISABLED' });
    // A retry of an existing top-up gets it back read-only instead of a refusal.
    const retry = await call({ action: 'start', id, amountFils: 1250 });
    assert.equal(retry.status, 200);
    assert.deepEqual(await retry.json(), { topup: { id, state: 'pending', amountFils: '1250' }, acceptsNew: false });
    assert.equal(actions.includes('start'), false); assert.equal(p.calls.length, 0);
    assert.deepEqual(await (await call({ action: 'latest' })).json(), { topup: null, acceptsNew: false });
    const check = await call({ action: 'check', id });
    assert.equal(check.status, 200); assert.equal((await check.json()).topup.state, 'credited');
    assert.equal(captured.length, 1);
    const sweep = await handler(new Request(endpoint + '/sweep', { method: 'POST', headers: { 'x-booking-sweep': sweepKey } }));
    assert.equal(sweep.status, 204); assert.equal(captured.length, 2);
  }
});

Deno.test('every reply states whether new top-ups are accepted, so the page follows a pause and its end', async () => {
  for (const acceptsNew of [true, false]) {
    const handler = createWalletHandler({ acceptsNew, token: 't', allows: () => Promise.resolve(true),
      identify: () => Promise.resolve(identity), fetcher: () => Promise.reject(Error('no provider call expected')),
      rpc: (action, rowId) => Promise.resolve(action === 'read' && rowId === id ? { id, state: 'credited', amountFils: '1250' } : null) });
    const call = (body: Data) => handler(new Request(endpoint, { method: 'POST', headers: { authorization: 'Bearer signed-in' }, body: JSON.stringify(body) }));
    assert.equal((await (await call({ action: 'latest' })).json()).acceptsNew, acceptsNew);
    assert.equal((await (await call({ action: 'check', id })).json()).acceptsNew, acceptsNew);
  }
});

Deno.test('top-up methods: listed only while accepting, an enabled pick goes straight to it, malformed picks are refused', async () => {
  const posts: Data[] = []; let creates = 0; const enabled = ['KNET', 'GOOGLE_PAY'];
  const methods = { list: () => Promise.resolve(enabled.map(code => ({ code, currency: 'KWD', logo: null })) as any), resolve: (c: any) => Promise.resolve(c && enabled.includes(c) ? c : null) };
  const make = (acceptsNew: boolean) => createWalletHandler({ acceptsNew, token: 'unit-test-token', methods: methods as any,
    allows: () => Promise.resolve(true), identify: () => Promise.resolve(identity),
    rpc: (action, rowId, data) => Promise.resolve(action === 'start' ? { id: rowId, state: 'creating', amountFils: String(data.amount_fils), create: true }
      : { id: rowId, state: 'pending', checkoutUrl: data.checkout_url }),
    fetcher: (_url, init) => {
      creates++; posts.push(JSON.parse(String(init?.body)));
      return Promise.resolve(Response.json({ IsSuccess: true, Data: { InvoiceId: invoice, PaymentURL: 'https://demo.myfatoorah.com/KWT/ie/topup' } }));
    } });
  const call = (handler: ReturnType<typeof make>, body: Data, native: boolean | string = false) => handler(new Request(walletSite, { method: 'POST',
    headers: { Authorization: 'Bearer signed-in', ...(native ? { 'x-barber-native-wallet': native === true ? '2' : native } : {}) }, body: JSON.stringify(body) }));
  const open = make(true);
  assert.deepEqual((await (await call(open, { action: 'methods' })).json()).methods.map((m: Data) => m.code), ['KNET', 'GOOGLE_PAY']);
  assert.deepEqual(await (await call(make(false), { action: 'methods' })).json(), { methods: [] });
  assert.equal((await call(open, { action: 'start', id, amountFils: 1250, paymentMethod: 'GOOGLE_PAY' })).status, 200);
  assert.equal(posts[0].PaymentMethod, 'GOOGLE_PAY'); assert.equal(posts[0].DisplayPaymentMethods, undefined);
  await call(open, { action: 'start', id, amountFils: 1250, paymentMethod: 'CARD' });
  assert.equal(posts[1].PaymentMethod, undefined, 'a method not enabled falls back to the hosted choice');
  assert.deepEqual(posts[1].DisplayPaymentMethods, ['knet', 'card']);
  for (const bad of ['STC', 'knet', 3]) {
    assert.equal((await call(open, { action: 'start', id, amountFils: 1250, paymentMethod: bad })).status, 400);
  }
  assert.equal(creates, 2);
  // Opted-in native Test apps get the same list and pick, returning to the app link.
  assert.deepEqual((await (await call(open, { action: 'methods' }, true)).json()).methods.map((m: Data) => m.code), ['KNET', 'GOOGLE_PAY']);
  assert.equal((await call(open, { action: 'start', id, amountFils: 1250, paymentMethod: 'KNET' }, true)).status, 200);
  assert.equal(posts[2].PaymentMethod, 'KNET');
  assert.equal(posts[2].IntegrationUrls.Redirection, 'https://barber-open-test.alabdullah-cs.workers.dev/payments/provider-return');
  assert.equal((await call(open, { action: 'start', id, amountFils: 1250, paymentMethod: 'knet' }, true)).status, 400);
  assert.equal(creates, 3);
  // Earlier Test builds (marker '1') get no list; nobody gets one while top-ups are paused.
  assert.deepEqual(await (await call(open, { action: 'methods' }, '1')).json(), { methods: [] });
  assert.deepEqual(await (await call(make(false), { action: 'methods' }, true)).json(), { methods: [] });
  // A method sent by an earlier build is ignored: MyFatoorah's own page, still the app-link return.
  assert.equal((await call(open, { action: 'start', id, amountFils: 1250, paymentMethod: 'KNET' }, '1')).status, 200);
  assert.equal(posts[3].PaymentMethod, undefined);
  assert.deepEqual(posts[3].DisplayPaymentMethods, ['knet', 'card']);
  assert.equal(posts[3].IntegrationUrls.Redirection, 'https://barber-open-test.alabdullah-cs.workers.dev/payments/provider-return');
});
