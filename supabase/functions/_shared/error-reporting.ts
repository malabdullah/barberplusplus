// Error reports from Edge Functions to Sentry, without an SDK.
//
// Reporting runs only when APP_ENV is cloud-test (labelled "test") or
// production (labelled "production") and SENTRY_DSN_FUNCTIONS holds a Sentry
// address; anywhere else, or without an address, the wrapper only passes the
// request through. A report holds the function name, the method, the URL path,
// the error type, a scrubbed message and stack locations. It never holds
// request bodies, headers, query strings, users or IP addresses.

import { SWITCHED_OFF_HEADER } from './switched-off.ts';

declare const EdgeRuntime: { waitUntil: (work: Promise<unknown>) => void } | undefined;

type Handler = (req: Request) => Response | Promise<Response>;
type Send = (url: string, init: RequestInit) => Promise<Response>;
type Options = {
  env?: { get(name: string): string | undefined };
  send?: Send;
  background?: (work: Promise<unknown>) => void;
};

// Error codes are fixed upper-case constants such as WALLET_PROVIDER_UNAVAILABLE.
// Anything else in a response body is ignored, never reported.
const ERROR_CODE = /^[A-Z][A-Z0-9_]{0,63}$/;

const DSN = /^https:\/\/([0-9a-f]{32})@(o\d+\.ingest(?:\.[a-z]{2})?\.sentry\.io)\/(\d+)$/;

// Same rules as the website's scrubber (src/utils/errorReportScrubber.js).
// Digits in English, Arabic-Indic and Persian forms: customers type all three.
const D = '[0-9٠-٩۰-۹]';
const NOT_DIGIT_BEFORE = '(?<![0-9٠-٩۰-۹\\w])';
const NOT_DIGIT_AFTER = '(?![0-9٠-٩۰-۹])';
const MAX_INPUT = 4000;

// Keeps ISO dates readable: they look like digit runs but are not personal.
// Only real calendar dates (19xx/20xx, valid month and day), so a phone number
// written like 6555-12-34 is still removed.
const ISO_DATE = /\b(?:19|20)\d{2}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])\b/g;

// Order matters: tokens, emails, IDs and IP addresses before the digit rules.
// Every repeat is bounded so long input cannot make scrubbing slow.
const TEXT_RULES: [RegExp, string | ((match: string) => string)][] = [
  [/\beyJ[\w-]{4,2000}\.[\w-]{4,2000}\.[\w-]{4,2000}/g, '[token]'],
  [/\b(Bearer|Basic)\s{1,5}[\w.~+/=-]{8,2000}/gi, '$1 [token]'],
  [/\bsb_(publishable|secret)_[\w-]{1,200}/g, '[key]'],
  [/((?:[a-z]{1,20}_){0,3}(?:pass(?:word)?|token|secret|key|code|otp|apikey|jwt)\s{0,3}[=:]\s{0,3})[^\s&,;"']{1,2000}/gi, '$1[redacted]'],
  [/[\w.+-]{1,64}@[\w-]{1,253}(?:\.[\w-]{1,63}){1,10}/g, '[email]'],
  [/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, '[id]'],
  [/\b[0-9a-f]{32,4000}\b/gi, '[secret]'],
  [/\b[A-Za-z0-9+/_-]{40,4000}={0,2}/g, '[secret]'],
  [/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, '[ip]'],
  [/(?<![\w:])(?:[0-9a-f]{0,4}:){2,7}[0-9a-f]{0,4}(?![\w:])/gi, (match: string) => (match.includes('::') || match.split(':').length === 8 ? '[ip]' : match)],
  [new RegExp(`${NOT_DIGIT_BEFORE}${D}(?:[ -]?${D}){12,18}${NOT_DIGIT_AFTER}`, 'g'), '[number]'],
  [new RegExp(`(?:\\(?\\+|${NOT_DIGIT_BEFORE}00|\\()?${NOT_DIGIT_BEFORE}${D}(?:[\\s.()-]{0,2}${D}){6,18}${NOT_DIGIT_AFTER}`, 'g'), '[phone]'],
];

// Keeps the path of a URL, never its query string or fragment, where payment
// returns, sign-in callbacks and shared booking links carry their secrets.
const URL_WITH_PARAMS = /\b(https?:\/\/[^\s?#"'<>]{1,2000})[?#][^\s"'<>]{0,4000}/gi;
const PATH_WITH_PARAMS = /(^|[\s"'(=])(\/[^\s?#"'<>]{0,2000})[?#][^\s"'<>]{0,4000}/g;

const applyRules = (value: string) => {
  const capped = value.length > MAX_INPUT ? value.slice(0, MAX_INPUT) : value;
  const dates: string[] = [];
  let text = capped
    .replace(URL_WITH_PARAMS, '$1')
    .replace(PATH_WITH_PARAMS, '$1$2')
    .replace(ISO_DATE, (date) => { dates.push(date); return `\uE000${dates.length - 1}\uE000`; });
  for (const [pattern, replacement] of TEXT_RULES) text = text.replace(pattern, replacement as string);
  text = text.replace(/\uE000(\d+)\uE000/g, (_: string, index: string) => dates[Number(index)]);
  return value.length > MAX_INPUT ? `${text}…[truncated]` : text;
};

export function scrubText(value: unknown): string {
  return applyRules(String(value ?? ''));
}

function frames(stack: string | undefined) {
  return (stack || '').split('\n').slice(1, 40).flatMap((line) => {
    const match = /^\s*at (?:(.+?) \()?(.+?):(\d+):(\d+)\)?$/.exec(line);
    if (!match) return [];
    const file = match[2].split(/[?#]/)[0];
    const short = file.includes('/functions/') ? file.slice(file.lastIndexOf('/functions/') + 1) : file.split('/').slice(-2).join('/');
    return [{ function: match[1] ? scrubText(match[1]) : '<anonymous>', filename: short, lineno: Number(match[3]), colno: Number(match[4]), in_app: !/^(ext:|node:|https?:)/.test(file) }];
  }).reverse();
}

export function buildEvent(name: string, req: Request, error: unknown, config: { environment: string; release: string }, status?: number, code?: string) {
  const failure = error instanceof Error ? error : null;
  const path = (() => { try { return new URL(req.url).pathname; } catch { return ''; } })();
  const safeCode = code && ERROR_CODE.test(code) ? code : '';
  return {
    event_id: crypto.randomUUID().replaceAll('-', ''),
    timestamp: Date.now() / 1000,
    platform: 'javascript',
    level: 'error',
    logger: 'edge-function',
    environment: config.environment,
    release: config.release,
    transaction: name,
    tags: { function: name, method: req.method, ...(status ? { status: String(status) } : {}), ...(safeCode ? { code: safeCode } : {}) },
    request: { method: req.method, url: scrubText(path) },
    ...(status ? { message: { formatted: `${name} answered ${status}${safeCode ? ` ${safeCode}` : ''}` } } : {}),
    ...(failure || !status ? {
      exception: { values: [{
        type: failure ? scrubText(failure.name || 'Error') : 'NonError',
        value: scrubText(failure ? failure.message : typeof error),
        stacktrace: { frames: frames(failure?.stack) },
      }] },
    } : {}),
  };
}

const MAX_CODE_BYTES = 4096;

// Reads the `error` code of a JSON error answer. Pass a copy (response.clone()),
// so the caller keeps the original untouched. At most 4 KB is read, for at most
// 2 seconds; anything else gives an empty code.
export async function responseErrorCode(response: Response): Promise<string> {
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    if (!response.body || response.bodyUsed) return '';
    reader = response.body.getReader();
    const read = async () => {
      const chunks: Uint8Array[] = [];
      let size = 0;
      while (size <= MAX_CODE_BYTES) {
        const { done, value } = await reader!.read();
        if (done) break;
        chunks.push(value);
        size += value.length;
      }
      if (size > MAX_CODE_BYTES) return '';
      const bytes = new Uint8Array(size);
      let offset = 0;
      for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
      const body = JSON.parse(new TextDecoder().decode(bytes));
      const code = body && typeof body === 'object' ? (body as { error?: unknown }).error : undefined;
      return typeof code === 'string' && ERROR_CODE.test(code) ? code : '';
    };
    const timeout = new Promise<string>((resolve) => { timer = setTimeout(() => resolve(''), 2000); });
    return await Promise.race([read(), timeout]);
  } catch {
    return '';
  } finally {
    if (timer !== undefined) clearTimeout(timer);
    reader?.cancel().catch(() => undefined);
  }
}

type Deliver = (req: Request, error: unknown, status?: number, code?: string) => Promise<unknown>;

export function errorReporter(name: string, options: Options = {}): { deliver: Deliver; background: (work: Promise<unknown>) => void } | null {
  const env = options.env ?? Deno.env;
  const dsn = env.get('SENTRY_DSN_FUNCTIONS')?.trim() || '';
  const environment = ({ 'cloud-test': 'test', production: 'production' } as Record<string, string>)[env.get('APP_ENV') || ''];
  const target = environment ? DSN.exec(dsn) : null;
  if (!target || !environment) return null;
  const [, key, host, project] = target;
  const config = { environment, release: env.get('SENTRY_RELEASE')?.trim() || 'functions' };
  const send = options.send ?? fetch;
  const background = options.background
    ?? (typeof EdgeRuntime !== 'undefined' ? (work: Promise<unknown>) => EdgeRuntime!.waitUntil(work) : (work: Promise<unknown>) => void work);
  // Never rejects: a failed report is dropped and must never change the response.
  const deliver: Deliver = async (req, error, status, code) => {
    try {
      const event = buildEvent(name, req, error, config, status, code);
      const body = [
        JSON.stringify({ event_id: event.event_id, sent_at: new Date().toISOString(), dsn }),
        JSON.stringify({ type: 'event' }),
        JSON.stringify(event),
      ].join('\n');
      await send(`https://${host}/api/${project}/envelope/`, {
        method: 'POST',
        body,
        headers: {
          'Content-Type': 'application/x-sentry-envelope',
          'X-Sentry-Auth': `Sentry sentry_version=7, sentry_key=${key}, sentry_client=barber-functions/1.0`,
        },
        signal: AbortSignal.timeout(5000),
      });
    } catch { /* Reporting never affects the request. */ }
  };
  return { deliver, background };
}

// Reports thrown errors (then rethrows them, so behaviour is unchanged) and
// server-error answers (5xx), except a 503 marked as a feature deliberately
// switched off here (switched-off.ts). A 503 for a real outage, such as
// WALLET_PROVIDER_UNAVAILABLE, or for a broken configuration is reported. The
// error code is read from a copy in the background, so callers always get the
// original response. Client errors (4xx) are normal and not reported.
export function withErrorReporting(name: string, handler: Handler, options: Options = {}): Handler {
  const reporter = errorReporter(name, options);
  if (!reporter) return handler;
  const { deliver, background } = reporter;
  const run = (work: () => Promise<unknown>) => {
    try { background(work().catch(() => undefined)); } catch { /* never affects the request */ }
  };
  return async (req: Request) => {
    let response: Response;
    try {
      response = await handler(req);
    } catch (error) {
      run(() => deliver(req, error));
      throw error;
    }
    try {
      if (response.status === 503 && response.headers.get(SWITCHED_OFF_HEADER) === '1') return response;
      if (response.status >= 500) {
        let copy: Response | null = null;
        try { copy = response.body && !response.bodyUsed ? response.clone() : null; } catch { copy = null; }
        const status = response.status;
        run(async () => deliver(req, null, status, copy ? await responseErrorCode(copy) : ''));
      }
    } catch { /* Reporting never affects the request. */ }
    return response;
  };
}
