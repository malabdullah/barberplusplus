import { nativeWalletReturnUrl, requestsNativeMyFatoorah, requestsNativeWallet } from '../_shared/native-wallet-test.ts';
import { bodyText } from '../_shared/body-text.ts';
import { checkoutUrl, fils, invoiceClosed } from '../myfatoorah-subscription/handler.ts';
import { sandboxApi, sandboxProject, sandboxSite } from '../_shared/payment-controls.ts';
import { methodFields, parsePaymentChoice, type PaymentChoice, type PaymentMethodCatalog } from '../_shared/myfatoorah-methods.ts';

export const walletProject = sandboxProject;
export const walletSite = sandboxSite;
const api = sandboxApi;
const returnUrl = walletSite + '/customer/wallet?payment=return';
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const invoicePattern = /^\d{1,30}$/;
const paymentPattern = /^\d{1,100}$/;
type Identity = { user_id: string; session_id: string };
type Data = Record<string, any>;
type Topup = { id: string; state: string; amountFils: string; create?: boolean; sessionId?: string; provider?: string };
type Config = {
  token: string;
  // New top-ups are refused unless this is exactly true. Checks continue.
  acceptsNew?: boolean;
  fetcher?: typeof fetch;
  allows: (req: Request) => Promise<boolean>;
  identify: (token: string) => Promise<Identity | null>;
  rpc: (action: string, id: string | null, data: Data) => Promise<unknown>;
  // The customer's chosen payment method is honoured only when enabled here.
  methods?: PaymentMethodCatalog;
};

function withoutCheckout(topup: Topup | null) {
  if (!topup) return topup;
  const { checkoutUrl: _hidden, ...rest } = topup as Topup & { checkoutUrl?: string };
  return rest;
}

function json(status: number, data: unknown) {
  return new Response(JSON.stringify(data), {
    status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}
const amountOf = (amount: Data | undefined) => amount?.BaseCurrency === 'KWD' ? fils(amount.ValueInBaseCurrency) : null;

// B-Wallet top-ups through MyFatoorah's hosted page. Card details never reach
// Barber++, and a browser return never credits anything: only a server-side
// check of the bound invoice and its successful payment does.
export function createWalletHandler(config: Config) {
  async function request(method: string, path: string, body?: Data, idempotency?: string) {
    const r = await (config.fetcher || fetch)(api + path, {
      method, redirect: 'error', signal: AbortSignal.timeout(12000),
      headers: { Authorization: 'Bearer ' + config.token, 'Content-Type': 'application/json', Accept: 'application/json',
        ...(idempotency ? { 'Idempotency-Key': idempotency } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: r.status, body: await r.json().catch(() => null) };
  }

  async function reconcile(id: string) {
    const topup = await config.rpc('reconcile', id, {}) as Topup | null;
    const sessionId = topup?.sessionId || '';
    // Top-ups started before the MyFatoorah switch are left to review.
    if (!topup || topup.provider !== 'myfatoorah' || !['pending', 'review', 'failed'].includes(topup.state)
      || !invoicePattern.test(sessionId)) return;
    const expected = Number(topup.amountFils);
    const r = await request('GET', 'invoices/' + sessionId);
    if (r.status === 200 && r.body?.IsSuccess === false && r.body.Message === 'No invoices match this InvoiceId') return;
    if (r.status !== 200 || r.body?.IsSuccess !== true) throw Error('WALLET_PROVIDER_UNAVAILABLE');
    const data = r.body.Data;
    if (String(data?.Invoice?.Id) !== sessionId || data.Invoice.ExternalIdentifier !== id
      || amountOf(data.Amount) !== expected) throw Error('WALLET_PROVIDER_MISMATCH');
    const transactions: Data[] = Array.isArray(data.Transactions) ? data.Transactions : [];
    const payment = transactions.find(t => t.Status === 'SUCCESS')?.PaymentId;
    if (!payment) {
      if (invoiceClosed(data.Invoice)) await config.rpc('fail', id, { session_id: sessionId });
      return;
    }
    if (typeof payment !== 'string' || !paymentPattern.test(payment)) throw Error('WALLET_PROVIDER_MISMATCH');
    const verified = await request('GET', 'payments/' + payment);
    if (verified.status !== 200 || verified.body?.IsSuccess !== true) throw Error('WALLET_PROVIDER_UNAVAILABLE');
    const { Invoice: invoice, Transaction: transaction, Amount: amount } = verified.body.Data || {};
    if (String(invoice?.Id) !== sessionId || invoice?.ExternalIdentifier !== id || invoice.Status !== 'PAID'
      || transaction?.Status !== 'SUCCESS' || transaction?.PaymentId !== payment || amountOf(amount) !== expected) {
      throw Error('WALLET_PROVIDER_MISMATCH');
    }
    await config.rpc('capture', id, { session_id: sessionId, track_id: 'myfatoorah:' + payment,
      order_id: sessionId, amount_fils: expected, currency: 'KWD' });
  }

  // A choice applies only when this request creates the invoice; a retry of
  // the same top-up keeps its existing invoice and method.
  async function start(id: string, amount: number, identity: Identity, language: string, native: boolean, choice: PaymentChoice | null) {
    const topup = await config.rpc('start', id, { ...identity, amount_fils: amount }) as Topup;
    if (!topup.create) return topup;
    try {
      const method = config.methods ? await config.methods.resolve(choice) : null;
      const r = await request('POST', 'payments', {
        Order: { Amount: Number(topup.amountFils) / 1000, Currency: 'KWD', ExternalIdentifier: topup.id },
        ...methodFields(method), PaymentExpiry: new Date(Date.now() + 5 * 60000).toISOString(),
        NotificationOption: 'LINK', OperationType: 'PAY', Language: language === 'ar' ? 'AR' : 'EN',
        IntegrationUrls: { Redirection: native ? nativeWalletReturnUrl : returnUrl },
      }, 'barber-test-topup-' + topup.id);
      if ([400, 401, 403, 422].includes(r.status) && r.body?.IsSuccess === false) {
        return await config.rpc('fail', topup.id, {});
      }
      const invoice = String(r.body?.Data?.InvoiceId ?? '');
      if (![200, 201].includes(r.status) || r.body?.IsSuccess !== true || !invoicePattern.test(invoice)) {
        throw Error('WALLET_PROVIDER_UNAVAILABLE');
      }
      return await config.rpc('attach', topup.id, { session_id: invoice, checkout_url: checkoutUrl(r.body.Data.PaymentURL) });
    } catch {
      // MyFatoorah may have created the invoice before the network failed. Only
      // reconciliation or operator review can clear this attempt.
      return await config.rpc('review', topup.id, {});
    }
  }

  return async (req: Request) => {
    if (req.method !== 'POST') return json(405, { error: 'INVALID_REQUEST' });
    const path = new URL(req.url).pathname;
    try {
      if (path.endsWith('/b-wallet/sweep')) {
        const key = req.headers.get('x-booking-sweep') || '';
        if (!/^[a-f0-9]{64}$/.test(key)) return json(401, {});
        const ids = await config.rpc('due-ids', null, { worker_key: key }) as string[];
        await Promise.allSettled(ids.map(async id => {
          try { await reconcile(id); } finally { await config.rpc('delay', id, {}); }
        }));
        return new Response(null, { status: 204 });
      }
      if (!await config.allows(req)) return json(403, { error: 'WALLET_FORBIDDEN' });
      const identity = await config.identify(req.headers.get('authorization')?.replace(/^Bearer /i, '') || '');
      if (!identity) return json(401, { error: 'AUTH_REQUIRED' });
      let body;
      try { body = JSON.parse(await bodyText(req)); } catch { return json(400, { error: 'WALLET_INVALID' }); }
      if (body?.action === 'latest') {
        const latest = await config.rpc('latest', null, identity) as Topup | null;
        return json(200, config.acceptsNew === true ? { topup: latest, acceptsNew: true } : { topup: withoutCheckout(latest), acceptsNew: false });
      }
      if (body?.action === 'methods') {
        // Enabled methods to offer on the website and method-aware native Test
        // apps (marker '2'); none while top-ups are paused.
        const listed = config.acceptsNew === true && config.methods && (!requestsNativeWallet(req) || requestsNativeMyFatoorah(req));
        return json(200, { methods: listed ? await config.methods!.list() : [] });
      }
      if (typeof body?.id !== 'string' || !uuid.test(body.id)) return json(400, { error: 'WALLET_INVALID' });
      if (body.action === 'check') {
        const topup = await config.rpc('read', body.id, identity) as Topup | null;
        if (!topup) return json(404, { error: 'WALLET_NOT_FOUND' });
        if (['pending', 'review'].includes(topup.state)) await reconcile(body.id);
        const current = await config.rpc('read', body.id, identity) as Topup | null;
        return json(200, config.acceptsNew === true ? { topup: current, acceptsNew: true } : { topup: withoutCheckout(current), acceptsNew: false });
      }
      // Paused or unconfigured: no new top-up and no resumed checkout. A top-up
      // already paid at MyFatoorah is still credited by 'check' and the sweep.
      if (body.action === 'start' && config.acceptsNew !== true) {
        // A retry of a top-up that already exists gets it back read-only; only
        // a brand-new top-up is refused.
        const existing = await config.rpc('read', body.id, identity) as Topup | null;
        return existing ? json(200, { topup: withoutCheckout(existing), acceptsNew: false }) : json(403, { error: 'WALLET_DISABLED' });
      }
      if (body.action !== 'start' || !Number.isSafeInteger(body.amountFils) || body.amountFils < 1000 || body.amountFils > 100000) {
        return json(400, { error: 'WALLET_INVALID_TOPUP' });
      }
      // Earlier native Test builds (marker '1') get no method list, so any
      // method they send is ignored and MyFatoorah's own page is used.
      const legacyNative = requestsNativeWallet(req) && !requestsNativeMyFatoorah(req);
      const choice = legacyNative ? null : parsePaymentChoice(body.paymentMethod);
      if (choice === undefined) return json(400, { error: 'WALLET_INVALID' });
      return json(200, { topup: await start(body.id, body.amountFils, identity, body.language === 'ar' ? 'ar' : 'en', requestsNativeWallet(req), choice), acceptsNew: true });
    } catch (failure) {
      const message = failure instanceof Error ? failure.message : '';
      if (['WALLET_FORBIDDEN','WALLET_DISABLED'].includes(message)) return json(403, { error: message });
      if (['WALLET_TOPUP_PENDING','WALLET_RETRY_CHANGED'].includes(message)) return json(409, { error: message });
      return json(503, { error: 'WALLET_PROVIDER_UNAVAILABLE' });
    }
  };
}
