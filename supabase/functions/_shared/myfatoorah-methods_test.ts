import assert from 'node:assert/strict';
import { methodFields, methodsFromProvider, parsePaymentChoice, paymentMethodCatalog } from './myfatoorah-methods.ts';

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
  assert.deepEqual(methodsFromProvider(sample), ['KNET', 'CARD', 'APPLE_PAY', 'GOOGLE_PAY']);
  assert.deepEqual(methodsFromProvider(listing([
    { ApiName: 'card', CurrencyIso: 'KWD' }, { ApiName: 'STC_PAY', CurrencyIso: 'KWD' }, { ApiName: 'KNET', CurrencyIso: 'SAR' },
    { ApiName: 'Apple_Pay' }, null, 'KNET', { ApiName: 42 }, { ApiName: 'CARD', CurrencyIso: 'KWD' },
  ])), ['CARD', 'APPLE_PAY']);
  assert.throws(() => methodsFromProvider({ IsSuccess: false }));
  assert.throws(() => methodsFromProvider({ IsSuccess: true, Data: { PaymentMethods: 'KNET' } }));
  assert.throws(() => methodsFromProvider(null));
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
  assert.deepEqual(first, ['KNET']); assert.deepEqual(second, ['KNET']);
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
  assert.deepEqual(await catalog.list(), ['KNET', 'CARD', 'APPLE_PAY', 'GOOGLE_PAY']);
});

Deno.test('create fields go straight to the chosen method or keep the old hosted choice', () => {
  assert.deepEqual(methodFields('KNET'), { PaymentMethod: 'KNET' });
  assert.deepEqual(methodFields(null), { DisplayPaymentMethods: ['knet', 'card'] });
});
