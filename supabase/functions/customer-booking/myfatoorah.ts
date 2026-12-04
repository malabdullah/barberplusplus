import { checkoutUrl, fils, invoiceClosed, transactionOutcome } from '../myfatoorah-subscription/handler.ts';
import { pilotSite } from './payment-site.ts';
import { PAYMENTS_PAUSED, sandboxApi } from '../_shared/payment-controls.ts';
import { methodFields, type PaymentChoice, type PaymentMethodCatalog } from '../_shared/myfatoorah-methods.ts';
import { nativeWalletReturnUrl } from '../_shared/native-wallet-test.ts';

type Data = Record<string, any>;
type Config = { token: string; rpc: (action: string, id: string | null, data: Data) => Promise<any>; fetcher?: typeof fetch;
  // The customer's chosen payment method is honoured only when enabled here.
  methods?: PaymentMethodCatalog };
const api = sandboxApi;
const refundAmount = (data: Data | undefined) => data?.Amount?.BaseCurrency === 'KWD' ? fils(data.Amount.ValueInBaseCurrency) : null;

// This adapter never handles card details and never trusts the browser return.
export function myfatoorahBooking(config: Config) {
  const call = (action: string, id: string | null = null, data: Data = {}) => config.rpc(action, id, data);
  async function request(method: string, path: string, body?: Data, id?: string) {
    const r = await (config.fetcher || fetch)(api + path, {
      method, redirect: 'error', signal: AbortSignal.timeout(12000),
      headers: { Authorization: 'Bearer ' + config.token, 'Content-Type': 'application/json',
        Accept: 'application/json', ...(id ? { 'Idempotency-Key': 'barber-test-booking-' + id } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: r.status, body: await r.json().catch(() => null) };
  }
  // A choice applies only when this request creates the invoice. Resuming an
  // attempt keeps its existing invoice, method and return address: a second
  // invoice for the same booking could be paid twice. A native Test app gets
  // the fixed app-link return; the browser return is never payment evidence.
  async function checkout(attempt: Data, language: string, choice: PaymentChoice | null = null, native = false) {
    if (!attempt.create) return attempt;
    // The card part only; a fully wallet-funded booking needs no gateway.
    const external = attempt.externalFils ?? attempt.totalFils;
    if (external === 0) return await call('wallet-capture', attempt.id);
    if (!await call('claim-create', attempt.id)) return attempt;
    const expires = Date.parse(attempt.holdUntil) - 30000;
    if (!Number.isFinite(expires) || expires <= Date.now() + 60000) return await call('failed', attempt.id);
    const method = config.methods ? await config.methods.resolve(choice) : null;
    const r = await request('POST', 'payments', {
      Order: { Amount: external / 1000, Currency: 'KWD', ExternalIdentifier: attempt.id },
      ...methodFields(method),
      PaymentExpiry: new Date(expires).toISOString(), NotificationOption: 'LINK', OperationType: 'PAY',
      Language: language === 'ar' ? 'AR' : 'EN',
      IntegrationUrls: { Redirection: native ? nativeWalletReturnUrl : pilotSite + '/book?payment=return' },
    }, attempt.id);
    if ([400, 401, 403, 422].includes(r.status) && r.body?.IsSuccess === false) return await call('failed', attempt.id);
    if (![200, 201].includes(r.status) || r.body?.IsSuccess !== true || !/^\d{1,30}$/.test(String(r.body.Data?.InvoiceId))) {
      throw Error('UPAYMENTS_CHECK_UNAVAILABLE');
    }
    return await call('attach', attempt.id, { sessionId: String(r.body.Data.InvoiceId), checkoutUrl: checkoutUrl(r.body.Data.PaymentURL) });
  }
  async function reconcile(id: string, known?: Data) {
    const ref = known ?? await call('inquire', id);
    if (!ref?.sessionId || !['pending', 'expired', 'failed'].includes(ref.state)) return false;
    const r = await request('GET', 'invoices/' + ref.sessionId);
    if (r.status === 200 && r.body?.IsSuccess === false && r.body.Message === 'No invoices match this InvoiceId') return false;
    if (r.status !== 200 || r.body?.IsSuccess !== true) throw Error('UPAYMENTS_CHECK_UNAVAILABLE');
    const data = r.body.Data;
    const external = ref.externalFils ?? ref.totalFils;
    if (String(data?.Invoice?.Id) !== ref.sessionId || data.Invoice.ExternalIdentifier !== id
      || data.Amount?.BaseCurrency !== 'KWD' || fils(data.Amount.ValueInBaseCurrency) !== external) throw Error('UPAYMENTS_PROVIDER_MISMATCH');
    const transactions: Data[] = Array.isArray(data.Transactions) ? data.Transactions : [];
    const payment = transactions.find(t => t.Status === 'SUCCESS')?.PaymentId;
    if (!payment) {
      if (invoiceClosed(data.Invoice)) await call('failed', id);
      return transactionOutcome(transactions) !== null;
    }
    if (typeof payment !== 'string' || !/^\d{1,100}$/.test(payment)) throw Error('UPAYMENTS_PROVIDER_MISMATCH');
    const verified = await request('GET', 'payments/' + payment);
    if (verified.status !== 200 || verified.body?.IsSuccess !== true) throw Error('UPAYMENTS_CHECK_UNAVAILABLE');
    const { Invoice: invoice, Transaction: transaction, Amount: amount } = verified.body.Data || {};
    if (String(invoice?.Id) !== ref.sessionId || invoice?.ExternalIdentifier !== id || invoice.Status !== 'PAID'
      || transaction?.Status !== 'SUCCESS' || transaction?.PaymentId !== payment
      || amount?.BaseCurrency !== 'KWD' || fils(amount.ValueInBaseCurrency) !== external) throw Error('UPAYMENTS_PROVIDER_MISMATCH');
    await call('capture', id, { sessionId: ref.sessionId, paymentId: payment, externalIdentifier: id,
      currency: 'KWD', totalFils: external });
    return false;
  }
  // A refund is requested once; MyFatoorah carries it out from there (owner,
  // 2 Dec 2026), so an accepted request is recorded as refunded straight away.
  // If the answer is lost or unclear the attempt goes to manual review instead
  // of being sent again: MyFatoorah documents no idempotency key for refunds,
  // and a second request could pay the customer twice.
  async function refund(id: string, ref: Data | null) {
    if (!ref) return;
    if (ref.refundState === 'pending' && ref.refundOrderId) {
      return await call('refunded', id, { refundOrderId: ref.refundOrderId });
    }
    if (!ref.refundDue || await call('claim-refund', id) !== true) return;
    const refundFils = ref.externalFils ?? ref.totalFils;
    try {
      if (typeof ref.paymentId !== 'string' || !/^\d{1,100}$/.test(ref.paymentId)) throw Error('UPAYMENTS_PROVIDER_MISMATCH');
      const r = await request('POST', 'refunds', {
        PaymentId: ref.paymentId, Amount: refundFils / 1000, ExternalIdentifier: id,
        Comment: 'Barber++ Test booking refund',
      });
      const created = r.body?.Data?.Refund;
      const rawId = created?.Id;
      // Only a text or whole-number ID is a real receipt; anything else is unclear.
      const refundOrderId = typeof rawId === 'string' ? rawId
        : typeof rawId === 'number' && Number.isSafeInteger(rawId) && rawId > 0 ? String(rawId) : '';
      if ([200, 201].includes(r.status) && r.body?.IsSuccess === true && /^[A-Za-z0-9_-]{1,64}$/.test(refundOrderId)
        && refundAmount(r.body.Data) === refundFils) {
        await call('refund-pending', id, { refundOrderId });
        await call('refunded', id, { refundOrderId });
        return;
      }
    } catch { /* Any doubt goes to review below; never a second request. */ }
    await call('refund-review', id);
  }
  return {
    route: (data: Data, id: string | null = null) => call('route', id, data),
    slots: (data: Data) => call('slots', null, data),
    async start(data: Data, capability: string, walletFils?: number, native = false, choice: PaymentChoice | null = null) {
      return await checkout(await call('start', data.id, { booking: data, capability,
        ...(walletFils === undefined ? {} : { wallet_fils: walletFils }) }), data.language, choice, native);
    },
    // Enabled methods the website and Test apps may offer; empty means no picker.
    methods: async () => config.methods ? await config.methods.list() : [],
    requestApproval: (data: Data) => call('request-approval', data.id, { booking: data }),
    async approvalCheckout(id: string, capability: string, walletFils: number, identity: Data, language: string, native = false,
      choice: PaymentChoice | null = null) {
      return await checkout(await call('approval-checkout', id, { ...identity, capability, wallet_fils: walletFils }), language, choice, native);
    },
    async check(capability: string, identity: Data = {}) {
      const attempt = await call('read', null, { capability, ...identity });
      if (!attempt || !['pending', 'expired', 'failed'].includes(attempt.state)) return attempt;
      let retryableFailure = false;
      try { retryableFailure = await reconcile(attempt.id); }
      catch (error) { if (attempt.state !== 'expired') throw error; }
      const current = await call('read', null, { capability, ...identity });
      return current?.state === 'pending' && retryableFailure ? { ...current, retryableFailure } : current;
    },
    async sweep(secret: string) {
      const ids: string[] = await call('sweep', null, { secret });
      await Promise.allSettled(ids.map(async id => {
        try {
          const ref = await call('inquire', id);
          if (ref?.sessionId && ['pending', 'expired', 'failed'].includes(ref.state)) await reconcile(id, ref);
          else await refund(id, ref);
        } finally { await call('defer', id); }
      }));
    },
  };
}

// MyFatoorah is the only payment provider for the website and the opted-in
// native Test apps (same rules; only the return address differs). A shop that is not enrolled
// for MyFatoorah takes payment at the shop: its slots come from the shared
// booking database call, and every online payment step is refused there.
export function websiteBookingPayments(myfatoorah: ReturnType<typeof myfatoorahBooking>, shopSlots: (data: Data) => Promise<unknown>,
  acceptsNew = false) {
  const atShop = { online_payment: false, wallet_payment: false, approval_payment: false };
  // A pause stops every new card, wallet, split and pay-after-approval payment
  // before anything is held or created. Checking an existing attempt, the
  // sweep's reconciliation and refunds already owed are never paused.
  const refuseWhenPaused = () => { if (!acceptsNew) throw Error(PAYMENTS_PAUSED); };
  // A retry of an attempt that may already exist (for example after a timeout)
  // gets that attempt back, read-only, so an invoice that may be paid is never
  // hidden behind the pause. Only a brand-new attempt is refused.
  const existingOrPaused = async (capability: string, owner: Data) => {
    const identity = owner.account_user_id ? { account_user_id: owner.account_user_id, session_id: owner.session_id } : {};
    const existing = await myfatoorah.check(capability, identity);
    if (existing) return withoutCheckout(existing);
    throw Error(PAYMENTS_PAUSED);
  };
  // While paused nothing offers a way back into a checkout; an already issued
  // provider link may still be paid and is then reconciled as usual.
  const withoutCheckout = (attempt: Data) => {
    if (!attempt?.checkoutUrl) return attempt;
    const { checkoutUrl: _hidden, ...rest } = attempt;
    return rest;
  };
  return {
    paused: !acceptsNew,
    slots: async (data: Data) => {
      if (!await myfatoorah.route(data)) return { ...await shopSlots(data) as Data, ...atShop };
      const slots = await myfatoorah.slots(data) as Data;
      // The shop's own policy stands: pay at the shop stays available where the
      // shop allows it, and an online-only shop is told payment is paused.
      return acceptsNew ? slots : { ...slots, ...atShop, payments_paused: true };
    },
    start: async (data: Data, capability: string, wallet?: number, native = false, choice: PaymentChoice | null = null) => {
      if (!acceptsNew) return await existingOrPaused(capability, data);
      return await myfatoorah.start(data, capability, wallet, native === true, choice);
    },
    // No picker while new payments are paused.
    methods: async () => acceptsNew ? await myfatoorah.methods() : [],
    check: async (capability: string, identity: Data = {}) => {
      const attempt = await myfatoorah.check(capability, identity);
      return acceptsNew ? attempt : withoutCheckout(attempt);
    },
    requestApproval: (data: Data) => {
      refuseWhenPaused();
      return myfatoorah.requestApproval(data);
    },
    approvalCheckout: async (id: string, capability: string, wallet: number, identity: Data, language: string, native = false,
      choice: PaymentChoice | null = null) => {
      if (!acceptsNew) return await existingOrPaused(capability, identity);
      return await myfatoorah.approvalCheckout(id, capability, wallet, identity, language, native === true, choice);
    },
  };
}

// The database sweep job calls this path; MyFatoorah is the only provider.
export const bookingSweepPath = '/customer-booking/payments/sweep';
export function bookingBackground(deps: {
  myfatoorah?: { sweep: (secret: string) => Promise<void> };
  web: (req: Request) => Promise<Response>;
  // Records that new customer payments are paused, so the database holds
  // approved bookings' pay-by time during a short pause. Never blocks a reply.
  syncPause?: () => Promise<void>;
}) {
  const syncPause = () => {
    if (deps.syncPause) deps.syncPause().catch(() => console.error('payment pause record failed'));
  };
  syncPause();
  return async (req: Request) => {
    if (!new URL(req.url).pathname.endsWith(bookingSweepPath)) return deps.web(req);
    if (req.method !== 'POST') return new Response(null, { status: 405 });
    const secret = req.headers.get('x-booking-sweep') || '';
    if (!/^[a-f0-9]{64}$/.test(secret)) return new Response(null, { status: 401 });
    if (!deps.myfatoorah) return new Response(null, { status: 404 });
    try { await deps.myfatoorah.sweep(secret); }
    catch (error) { return new Response(null, { status: error instanceof Error && error.message.includes('FORBIDDEN') ? 403 : 503 }); }
    syncPause();
    return new Response(null, { status: 204 });
  };
}
