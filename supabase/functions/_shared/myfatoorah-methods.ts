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
// What the website shows for one method: its code, the currency MyFatoorah
// lists for it, and its MyFatoorah logo as a small data: image (or null).
export type PaymentOption = { code: PaymentChoice; currency: string; logo: string | null };

// MyFatoorah's list names methods by ApiName (for example APPLEPAY); the create
// call takes the PaymentMethod value (APPLE_PAY). Both spellings map here.
const byApiName: Record<string, PaymentChoice> = {
  KNET: 'KNET', CARD: 'CARD', APPLEPAY: 'APPLE_PAY', GOOGLEPAY: 'GOOGLE_PAY',
};
const choices = new Set<string>(Object.values(byApiName));
// Shown in this order whatever order MyFatoorah answers in.
const order: PaymentChoice[] = ['KNET', 'CARD', 'APPLE_PAY', 'GOOGLE_PAY'];
// What a manager subscription may use when the account's list cannot be read.
export const fallbackChoices: readonly PaymentChoice[] = ['KNET', 'CARD'];

// A value the browser sent: one of the four choices, or null for "let the
// customer choose on MyFatoorah" (old pages and the native apps send nothing).
// Anything else is a malformed request.
export function parsePaymentChoice(value: unknown): PaymentChoice | null | undefined {
  if (value === undefined || value === null || value === '') return null;
  return typeof value === 'string' && choices.has(value) ? value as PaymentChoice : undefined;
}

type Listed = { code: PaymentChoice; currency: string; logoUrl: string | null };

// Logos come only from MyFatoorah's own hosts over HTTPS.
export function providerLogoUrl(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 500) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password && !url.port
      && (url.hostname === 'myfatoorah.com' || url.hostname.endsWith('.myfatoorah.com')) ? url.href : null;
  } catch { return null; }
}

export function methodsFromProvider(body: unknown): Listed[] {
  const data = (body as { IsSuccess?: unknown; Data?: { PaymentMethods?: unknown } } | null);
  if (data?.IsSuccess !== true || !Array.isArray(data.Data?.PaymentMethods)) throw Error('MYFATOORAH_METHODS_UNAVAILABLE');
  const found = new Map<PaymentChoice, Listed>();
  for (const method of data.Data.PaymentMethods as Record<string, unknown>[]) {
    if (!method || typeof method !== 'object') continue;
    // Only Kuwaiti dinar methods; every Barber++ invoice is in KWD.
    if (method.CurrencyIso !== undefined && method.CurrencyIso !== null && method.CurrencyIso !== 'KWD') continue;
    const key = typeof method.ApiName === 'string' ? method.ApiName.toUpperCase().replace(/[^A-Z]/g, '') : '';
    const code = byApiName[key];
    if (code && !found.has(code)) found.set(code, { code, currency: 'KWD', logoUrl: providerLogoUrl(method.LogoUrl) });
  }
  return order.flatMap(code => found.get(code) ?? []);
}

// A logo is fetched once per list refresh and handed to the browser inline, so
// the page needs no new image source in its security policy. Anything that is
// not a small PNG, JPEG, WebP, GIF or SVG image is dropped (the page then shows
// the method's name alone). SVG is safe here: an <img> never runs its scripts.
const logoTypes = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/svg+xml']);
const logoLimit = 24 * 1024;
async function inlineLogo(url: string | null, fetcher: Fetcher): Promise<string | null> {
  if (!url) return null;
  try {
    const r = await fetcher(url, { method: 'GET', redirect: 'error', signal: AbortSignal.timeout(4000), headers: { Accept: 'image/*' } });
    const type = (r.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (r.status !== 200 || !logoTypes.has(type)) { await r.body?.cancel(); return null; }
    const bytes = new Uint8Array(await r.arrayBuffer());
    if (!bytes.length || bytes.length > logoLimit) return null;
    let binary = '';
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return `data:${type};base64,${btoa(binary)}`;
  } catch { return null; }
}

// One cached list per running copy of the Function. MyFatoorah's account
// settings change rarely; a short cache keeps checkout fast and avoids a
// provider call on every page view. A failed lookup is not cached for long.
const freshMs = 10 * 60_000;
const retryMs = 30_000;

export function paymentMethodCatalog(config: { api: string; token: string; fetcher?: Fetcher; now?: () => number }) {
  // `known` is true when MyFatoorah answered with a list (even an empty one)
  // and false when the lookup failed, so callers can tell "nothing is switched
  // on" from "the list could not be read".
  type Lookup = { methods: PaymentOption[]; known: boolean };
  let cached: (Lookup & { until: number }) | null = null;
  let inflight: Promise<Lookup> | null = null;
  const fetcher = config.fetcher || fetch;
  const now = config.now || Date.now;
  async function load(): Promise<Lookup> {
    try {
      const r = await fetcher(config.api + 'payment-methods', {
        method: 'GET', redirect: 'error', signal: AbortSignal.timeout(8000),
        headers: { Authorization: 'Bearer ' + config.token, Accept: 'application/json' },
      });
      if (r.status !== 200) throw Error('MYFATOORAH_METHODS_UNAVAILABLE');
      const listed = methodsFromProvider(await r.json().catch(() => null));
      // The token is never sent with a logo request.
      const methods = await Promise.all(listed.map(async ({ code, currency, logoUrl }) =>
        ({ code, currency, logo: await inlineLogo(logoUrl, fetcher) })));
      cached = { methods, known: true, until: now() + freshMs };
      return cached;
    } catch {
      // An empty list means "no picker": customers choose on MyFatoorah, as before.
      cached = { methods: [], known: false, until: now() + retryMs };
      return cached;
    }
  }
  // The enabled methods Barber++ supports, best first, and whether the list
  // was actually read.
  async function lookup(): Promise<Lookup> {
    const current = cached && cached.until > now() ? cached : await (inflight ??= load().finally(() => { inflight = null; }));
    return { methods: current.methods, known: current.known };
  }
  // The enabled methods alone; empty when none are enabled or the list is unknown.
  async function list(): Promise<PaymentOption[]> {
    return (await lookup()).methods;
  }
  return {
    list,
    lookup,
    // Whether a manager subscription may be quoted with this method. When the
    // list was read, only a listed method is allowed (an empty list allows
    // nothing). When the lookup failed, only KNET and card, the methods every
    // account has, are allowed, matching what the billing page then offers.
    async allows(choice: PaymentChoice): Promise<boolean> {
      const { methods, known } = await lookup();
      return known ? methods.some(method => method.code === choice) : fallbackChoices.includes(choice);
    },
    // The method to send to MyFatoorah: the customer's choice when it is
    // enabled right now, otherwise null (the hosted page then lets the customer
    // choose). Never refuses a payment because the list could not be read.
    async resolve(choice: PaymentChoice | null): Promise<PaymentChoice | null> {
      if (!choice) return null;
      return (await list()).some(method => method.code === choice) ? choice : null;
    },
  };
}
export type PaymentMethodCatalog = ReturnType<typeof paymentMethodCatalog>;

// The create-payment fields for a choice: PaymentMethod goes straight to that
// method; without one the hosted page shows KNET and card, as before.
export function methodFields(choice: PaymentChoice | null) {
  return choice ? { PaymentMethod: choice } : { DisplayPaymentMethods: ['knet', 'card'] };
}
