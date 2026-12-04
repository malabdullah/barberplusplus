// Payment methods a customer may pick on Barber++ before going to MyFatoorah.
//
// The list comes from MyFatoorah's "Get Payment Methods" call, so only methods
// switched on for the account are offered. Barber++ also keeps its own short
// allowlist: a method MyFatoorah adds later is never offered until it has been
// reviewed here. The chosen method is sent as PaymentMethod when the invoice is
// created, which sends the customer straight to that method's payment page.
//
// The choice is a convenience, not a security boundary: amounts, invoices and
// payment checks are unchanged, and a payment is still verified server-side.

type Fetcher = typeof fetch;
export type PaymentChoice = 'KNET' | 'CARD' | 'APPLE_PAY' | 'GOOGLE_PAY';

// MyFatoorah's list names methods by ApiName (for example APPLEPAY); the create
// call takes the PaymentMethod value (APPLE_PAY). Both spellings map here.
const byApiName: Record<string, PaymentChoice> = {
  KNET: 'KNET', CARD: 'CARD', APPLEPAY: 'APPLE_PAY', GOOGLEPAY: 'GOOGLE_PAY',
};
const choices = new Set<string>(Object.values(byApiName));
// Shown in this order whatever order MyFatoorah answers in.
const order: PaymentChoice[] = ['KNET', 'CARD', 'APPLE_PAY', 'GOOGLE_PAY'];

// A value the browser sent: one of the four choices, or null for "let the
// customer choose on MyFatoorah" (old pages and the native apps send nothing).
// Anything else is a malformed request.
export function parsePaymentChoice(value: unknown): PaymentChoice | null | undefined {
  if (value === undefined || value === null || value === '') return null;
  return typeof value === 'string' && choices.has(value) ? value as PaymentChoice : undefined;
}

export function methodsFromProvider(body: unknown): PaymentChoice[] {
  const data = (body as { IsSuccess?: unknown; Data?: { PaymentMethods?: unknown } } | null);
  if (data?.IsSuccess !== true || !Array.isArray(data.Data?.PaymentMethods)) throw Error('MYFATOORAH_METHODS_UNAVAILABLE');
  const found = new Set<PaymentChoice>();
  for (const method of data.Data.PaymentMethods as Record<string, unknown>[]) {
    if (!method || typeof method !== 'object') continue;
    // Only Kuwaiti dinar methods; every Barber++ invoice is in KWD.
    if (method.CurrencyIso !== undefined && method.CurrencyIso !== null && method.CurrencyIso !== 'KWD') continue;
    const key = typeof method.ApiName === 'string' ? method.ApiName.toUpperCase().replace(/[^A-Z]/g, '') : '';
    if (byApiName[key]) found.add(byApiName[key]);
  }
  return order.filter(choice => found.has(choice));
}

// One cached list per running copy of the Function. MyFatoorah's account
// settings change rarely; a short cache keeps checkout fast and avoids a
// provider call on every page view. A failed lookup is not cached for long.
const freshMs = 10 * 60_000;
const retryMs = 30_000;

export function paymentMethodCatalog(config: { api: string; token: string; fetcher?: Fetcher; now?: () => number }) {
  let cached: { methods: PaymentChoice[]; until: number } | null = null;
  let inflight: Promise<PaymentChoice[]> | null = null;
  const now = config.now || Date.now;
  async function load() {
    try {
      const r = await (config.fetcher || fetch)(config.api + 'payment-methods', {
        method: 'GET', redirect: 'error', signal: AbortSignal.timeout(8000),
        headers: { Authorization: 'Bearer ' + config.token, Accept: 'application/json' },
      });
      if (r.status !== 200) throw Error('MYFATOORAH_METHODS_UNAVAILABLE');
      const methods = methodsFromProvider(await r.json().catch(() => null));
      cached = { methods, until: now() + freshMs };
      return methods;
    } catch {
      // An empty list means "no picker": customers choose on MyFatoorah, as before.
      cached = { methods: [], until: now() + retryMs };
      return [];
    }
  }
  return {
    // The enabled methods Barber++ supports, best first; empty when unknown.
    async list(): Promise<PaymentChoice[]> {
      if (cached && cached.until > now()) return cached.methods;
      inflight ??= load().finally(() => { inflight = null; });
      return await inflight;
    },
    // The method to send to MyFatoorah: the customer's choice when it is
    // enabled right now, otherwise null (the hosted page then lets the customer
    // choose). Never refuses a payment because the list could not be read.
    async resolve(choice: PaymentChoice | null): Promise<PaymentChoice | null> {
      if (!choice) return null;
      return (await this.list()).includes(choice) ? choice : null;
    },
  };
}
export type PaymentMethodCatalog = ReturnType<typeof paymentMethodCatalog>;

// The create-payment fields for a choice: PaymentMethod goes straight to that
// method; without one the hosted page shows KNET and card, as before.
export function methodFields(choice: PaymentChoice | null) {
  return choice ? { PaymentMethod: choice } : { DisplayPaymentMethods: ['knet', 'card'] };
}
