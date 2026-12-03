// Test-only error reports from Edge Functions to Sentry, without an SDK.
//
// Reporting runs only when APP_ENV is cloud-test and SENTRY_DSN_FUNCTIONS holds
// a Sentry address; everywhere else (Live included) the wrapper only passes the
// request through. A report holds the function name, the method, the URL path,
// the error type, a scrubbed message and stack locations. It never holds
// request bodies, headers, query strings, users or IP addresses.

declare const EdgeRuntime: { waitUntil: (work: Promise<unknown>) => void } | undefined;

type Handler = (req: Request) => Response | Promise<Response>;
type Send = (url: string, init: RequestInit) => Promise<Response>;
type Options = {
  env?: { get(name: string): string | undefined };
  send?: Send;
  background?: (work: Promise<unknown>) => void;
};

const DSN = /^https:\/\/([0-9a-f]{32})@(o\d+\.ingest(?:\.[a-z]{2})?\.sentry\.io)\/(\d+)$/;

// Same rules as the website's scrubber (src/utils/errorReportScrubber.js).
// Digits in English, Arabic-Indic and Persian forms: customers type all three.
const D = '[0-9٠-٩۰-۹]';
const NOT_DIGIT_BEFORE = '(?<![0-9٠-٩۰-۹\\w])';
const NOT_DIGIT_AFTER = '(?![0-9٠-٩۰-۹])';
const MAX_INPUT = 4000;

// Keeps ISO dates readable: they look like digit runs but are not personal.
const ISO_DATE = /\b\d{4}-\d{2}-\d{2}\b/g;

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

export function buildEvent(name: string, req: Request, error: unknown, config: { environment: string; release: string }, status?: number) {
  const failure = error instanceof Error ? error : null;
  const path = (() => { try { return new URL(req.url).pathname; } catch { return ''; } })();
  return {
    event_id: crypto.randomUUID().replaceAll('-', ''),
    timestamp: Date.now() / 1000,
    platform: 'javascript',
    level: 'error',
    logger: 'edge-function',
    environment: config.environment,
    release: config.release,
    transaction: name,
    tags: { function: name, method: req.method, ...(status ? { status: String(status) } : {}) },
    request: { method: req.method, url: scrubText(path) },
    ...(status ? { message: { formatted: `${name} answered ${status}` } } : {}),
    ...(failure || !status ? {
      exception: { values: [{
        type: failure ? scrubText(failure.name || 'Error') : 'NonError',
        value: scrubText(failure ? failure.message : typeof error),
        stacktrace: { frames: frames(failure?.stack) },
      }] },
    } : {}),
  };
}

export function errorReporter(name: string, options: Options = {}) {
  const env = options.env ?? Deno.env;
  const dsn = env.get('SENTRY_DSN_FUNCTIONS')?.trim() || '';
  const target = env.get('APP_ENV') === 'cloud-test' ? DSN.exec(dsn) : null;
  if (!target) return null;
  const [, key, host, project] = target;
  const config = { environment: 'test', release: env.get('SENTRY_RELEASE')?.trim() || 'functions' };
  const send = options.send ?? fetch;
  const background = options.background
    ?? (typeof EdgeRuntime !== 'undefined' ? (work: Promise<unknown>) => EdgeRuntime!.waitUntil(work) : (work: Promise<unknown>) => void work);
  return (req: Request, error: unknown, status?: number) => {
    try {
      const event = buildEvent(name, req, error, config, status);
      const body = [
        JSON.stringify({ event_id: event.event_id, sent_at: new Date().toISOString(), dsn }),
        JSON.stringify({ type: 'event' }),
        JSON.stringify(event),
      ].join('\n');
      // A failed report is dropped: it must never change the response.
      background(send(`https://${host}/api/${project}/envelope/`, {
        method: 'POST',
        body,
        headers: {
          'Content-Type': 'application/x-sentry-envelope',
          'X-Sentry-Auth': `Sentry sentry_version=7, sentry_key=${key}, sentry_client=barber-functions/1.0`,
        },
        signal: AbortSignal.timeout(5000),
      }).catch(() => undefined));
    } catch { /* Reporting never affects the request. */ }
  };
}

// Reports thrown errors (then rethrows them, so behaviour is unchanged) and
// server-error answers (5xx except the deliberate 503). Client errors (4xx)
// are normal and not reported.
export function withErrorReporting(name: string, handler: Handler, options: Options = {}): Handler {
  const report = errorReporter(name, options);
  if (!report) return handler;
  return async (req: Request) => {
    try {
      const response = await handler(req);
      // 503 is the deliberate "turned off here" answer, not a fault.
      if (response.status >= 500 && response.status !== 503) report(req, null, response.status);
      return response;
    } catch (error) {
      report(req, error);
      throw error;
    }
  };
}
