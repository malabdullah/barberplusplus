import assert from 'node:assert/strict';
import { methodFields, methodsFromProvider, parsePaymentChoice, paymentMethodCatalog, providerLogoUrl } from './myfatoorah-methods.ts';

const listing = (methods: unknown[]) => ({ IsSuccess: true, Message: '', Data: { PaymentMethods: methods } });
const sample = listing([
  { Name: 'Apple Pay (KWD)', ApiName: 'APPLEPAY', CurrencyIso: 'KWD' },
  { Name: 'VISA/MASTER', ApiName: 'CARD', CurrencyIso: 'KWD' },
  { Name: 'GooglePay', ApiName: 'GOOGLEPAY', CurrencyIso: 'KWD' },
  { Name: 'KNET', ApiName: 'KNET', CurrencyIso: 'KWD' },
]);

Deno.test('browser choices are limited to the four reviewed methods', () => {
  for (const value of ['KNET', 'CARD', 'APPLE_PAY', 'GOOGLE_PAY']) assert.equal(parsePaymentChoice(value), value);
  for (const value of [undefined, null, '']) assert.equal(parsePaymentChoice(value), null);
  for (const value of ['knet', 'APPLEPAY', 'AMEX', 'STC_PAY', 1, {}, ['KNET'], 'KNET ']) assert.equal(parsePaymentChoice(value), undefined);
});

Deno.test('provider list keeps reviewed KWD methods in a fixed order', () => {
  const codes = (body: unknown) => methodsFromProvider(body).map(method => method.code);
  assert.deepEqual(codes(sample), ['KNET', 'CARD', 'APPLE_PAY', 'GOOGLE_PAY']);
  assert.deepEqual(codes(listing([
    { ApiName: 'card', CurrencyIso: 'KWD' }, { ApiName: 'STC_PAY', CurrencyIso: 'KWD' }, { ApiName: 'KNET', CurrencyIso: 'SAR' },
    { ApiName: 'Apple_Pay' }, null, 'KNET', { ApiName: 42 }, { ApiName: 'CARD', CurrencyIso: 'KWD' },
  ])), ['CARD', 'APPLE_PAY']);
  assert.deepEqual(methodsFromProvider(listing([{ ApiName: 'KNET', CurrencyIso: 'KWD', LogoUrl: 'https://demo.myfatoorah.com/imgs/kn.png' }])),
    [{ code: 'KNET', currency: 'KWD', logoUrl: 'https://demo.myfatoorah.com/imgs/kn.png' }]);
  assert.throws(() => methodsFromProvider({ IsSuccess: false }));
  assert.throws(() => methodsFromProvider({ IsSuccess: true, Data: { PaymentMethods: 'KNET' } }));
  assert.throws(() => methodsFromProvider(null));
});

Deno.test('logos are taken only from MyFatoorah hosts over HTTPS', () => {
  assert.equal(providerLogoUrl('https://portal.myfatoorah.com/imgs/payment-methods/kn.png'), 'https://portal.myfatoorah.com/imgs/payment-methods/kn.png');
  assert.equal(providerLogoUrl('https://myfatoorah.com/a.png'), 'https://myfatoorah.com/a.png');
  for (const bad of ['http://demo.myfatoorah.com/a.png', 'https://evilmyfatoorah.com/a.png', 'https://myfatoorah.com.evil.test/a.png',
    'https://user:pw@demo.myfatoorah.com/a.png', 'https://demo.myfatoorah.com:8443/a.png', 'javascript:alert(1)', 'data:image/png;base64,AA', 42, null]) {
    assert.equal(providerLogoUrl(bad), null, String(bad));
  }
});

Deno.test('catalog inlines small MyFatoorah logos without the token and drops anything else', async () => {
  const png = new Uint8Array([137, 80, 78, 71]);
  const logoCalls: RequestInit[] = [];
  const catalog = paymentMethodCatalog({ api: 'https://apitest.myfatoorah.com/v3/', token: 'test-only', fetcher: (url, options) => {
    const href = String(url);
    if (href.endsWith('payment-methods')) return Promise.resolve(Response.json(listing([
      { ApiName: 'KNET', CurrencyIso: 'KWD', LogoUrl: 'https://demo.myfatoorah.com/kn.png' },
      { ApiName: 'CARD', CurrencyIso: 'KWD', LogoUrl: 'https://demo.myfatoorah.com/vm.html' },
      { ApiName: 'GOOGLEPAY', CurrencyIso: 'KWD', LogoUrl: 'https://demo.myfatoorah.com/big.png' },
      { ApiName: 'APPLEPAY', CurrencyIso: 'KWD', LogoUrl: 'https://elsewhere.test/ap.png' },
    ])));
    logoCalls.push(options!);
    if (href.endsWith('kn.png')) return Promise.resolve(new Response(png, { headers: { 'content-type': 'image/png' } }));
    if (href.endsWith('vm.html')) return Promise.resolve(new Response('<script>', { headers: { 'content-type': 'text/html' } }));
    return Promise.resolve(new Response(new Uint8Array(30 * 1024), { headers: { 'content-type': 'image/png' } }));
  } });
  assert.deepEqual(await catalog.list(), [
    { code: 'KNET', currency: 'KWD', logo: 'data:image/png;base64,iVBORw==' },
    { code: 'CARD', currency: 'KWD', logo: null },
    { code: 'APPLE_PAY', currency: 'KWD', logo: null },
    { code: 'GOOGLE_PAY', currency: 'KWD', logo: null },
  ]);
  assert.equal(logoCalls.length, 3, 'a non-MyFatoorah logo is never fetched');
  for (const call of logoCalls) {
    assert.equal((call.headers as Record<string, string>).Authorization, undefined);
    assert.equal(call.redirect, 'error');
  }
});

Deno.test('catalog caches the list, falls back to no picker, and never forwards a disabled choice', async () => {
  let clock = 0; let calls = 0; let answer: () => Response = () => Response.json(listing([{ ApiName: 'KNET', CurrencyIso: 'KWD' }]));
  const seen: RequestInit[] = [];
  const catalog = paymentMethodCatalog({ api: 'https://apitest.myfatoorah.com/v3/', token: 'test-only', now: () => clock,
    fetcher: (url, options) => {
      calls++; seen.push(options!);
      assert.equal(String(url), 'https://apitest.myfatoorah.com/v3/payment-methods');
      return Promise.resolve(answer());
    } });
  const [first, second] = await Promise.all([catalog.list(), catalog.list()]);
  const knet = [{ code: 'KNET', currency: 'KWD', logo: null }];
  assert.deepEqual(first, knet); assert.deepEqual(second, knet);
  assert.equal(calls, 1, 'concurrent lookups share one provider call');
  assert.equal((seen[0].headers as Record<string, string>).Authorization, 'Bearer test-only');
  assert.equal(seen[0].redirect, 'error');
  assert.equal(await catalog.resolve('KNET'), 'KNET');
  assert.equal(await catalog.resolve('CARD'), null, 'a method not enabled falls back to the hosted page');
  assert.equal(await catalog.resolve(null), null);
  assert.equal(calls, 1);
  clock += 11 * 60_000; answer = () => new Response('nope', { status: 500 });
  assert.deepEqual(await catalog.list(), []);
  assert.equal(await catalog.resolve('KNET'), null, 'unknown list never blocks a payment');
  clock += 10_000; await catalog.list(); assert.equal(calls, 2, 'failure is cached briefly');
  clock += 30_000; answer = () => { throw new TypeError('network'); };
  assert.deepEqual(await catalog.list(), []);
  clock += 31_000; answer = () => Response.json(sample);
  assert.deepEqual((await catalog.list()).map(method => method.code), ['KNET', 'CARD', 'APPLE_PAY', 'GOOGLE_PAY']);
});

Deno.test('create fields go straight to the chosen method or keep the old hosted choice', () => {
  assert.deepEqual(methodFields('KNET'), { PaymentMethod: 'KNET' });
  assert.deepEqual(methodFields(null), { DisplayPaymentMethods: ['knet', 'card'] });
});

Deno.test('allows: a read list allows only its methods, a failed lookup only KNET and card', async () => {
  let body: unknown = listing([{ ApiName: 'KNET', CurrencyIso: 'KWD' }]);
  let status = 200;
  let clock = 0;
  const catalog = paymentMethodCatalog({ api: 'https://apitest.myfatoorah.com/v3/', token: 't', now: () => clock,
    fetcher: () => Promise.resolve(Response.json(body, { status })) });
  const next = () => { clock += 11 * 60_000; };
  assert.equal(await catalog.allows('KNET'), true);
  assert.equal(await catalog.allows('CARD'), false);
  assert.deepEqual((await catalog.lookup()).known, true);
  // Apple Pay is the only method on the account.
  next(); body = listing([{ ApiName: 'ApplePay', CurrencyIso: 'KWD' }]);
  assert.deepEqual(await Promise.all((['KNET', 'CARD', 'APPLE_PAY', 'GOOGLE_PAY'] as const).map(c => catalog.allows(c))), [false, false, true, false]);
  // A successful, empty list allows nothing.
  next(); body = listing([]);
  assert.deepEqual(await catalog.lookup(), { methods: [], known: true });
  assert.deepEqual(await Promise.all((['KNET', 'CARD', 'APPLE_PAY', 'GOOGLE_PAY'] as const).map(c => catalog.allows(c))), [false, false, false, false]);
  // Only methods Barber++ does not support (or not in KWD) is also a known, empty list.
  next(); body = listing([{ ApiName: 'Benefit', CurrencyIso: 'KWD' }, { ApiName: 'KNET', CurrencyIso: 'SAR' }]);
  assert.deepEqual(await catalog.lookup(), { methods: [], known: true });
  assert.equal(await catalog.allows('KNET'), false);
  // A failed lookup (provider says no, bad status, unreadable body, network) allows KNET and card only.
  for (const failure of [() => { body = { IsSuccess: false }; status = 200; }, () => { body = listing([]); status = 500; },
    () => { body = 'not json'; status = 200; }, () => { body = { IsSuccess: true, Data: {} }; status = 200; }]) {
    next(); failure();
    assert.deepEqual(await catalog.lookup(), { methods: [], known: false });
    assert.deepEqual(await Promise.all((['KNET', 'CARD', 'APPLE_PAY', 'GOOGLE_PAY'] as const).map(c => catalog.allows(c))), [true, true, false, false]);
  }
  const offline = paymentMethodCatalog({ api: 'https://apitest.myfatoorah.com/v3/', token: 't',
    fetcher: () => Promise.reject(new TypeError('network')) });
  assert.deepEqual(await offline.lookup(), { methods: [], known: false });
  assert.equal(await offline.allows('GOOGLE_PAY'), false);
  assert.equal(await offline.allows('CARD'), true);
});
