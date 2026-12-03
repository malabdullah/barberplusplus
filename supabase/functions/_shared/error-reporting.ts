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
const TEXT_RULES: [RegExp, string | ((match: string) => string)][] = [
  [/\beyJ[\w-]{4,}\.[\w-]{4,}\.[\w-]{4,}\b/g, '[token]'],
  [/\b(Bearer|Basic)\s+[\w.~+/=-]{8,}/gi, '$1 [token]'],
  [/\bsb_(publishable|secret)_[\w-]+/g, '[key]'],
  [/\b((?:pass(?:word)?|token|secret|key|code|otp|apikey|api_key)\s*[=:]\s*)[^\s&,;"']+/gi, '$1[redacted]'],
  [/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, '[email]'],
  [/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, '[id]'],
  [/\b[0-9a-f]{32,}\b/gi, '[secret]'],
  [/\b[A-Za-z0-9+/_-]{40,}={0,2}/g, '[secret]'],
  [/\b(?:\d[ -]?){12,18}\d\b/g, '[number]'],
  [/(?:\+|\b00)?\d(?:[\s-]?\d){6,}\b/g, (match) => (/^\d{4}-\d{2}-\d{2}$/.test(match) ? match : '[phone]')],
];
const URL_WITH_PARAMS = /\b(https?:\/\/[^\s?#"'<>]+)[?#][^\s"'<>]*/gi;

export function scrubText(value: unknown): string {
  let text = String(value ?? '').replace(URL_WITH_PARAMS, '$1');
  for (const [pattern, replacement] of TEXT_RULES) {
    text = text.replace(pattern, replacement as string);
  }
  return text.length > 2000 ? `${text.slice(0, 2000)}…` : text;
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
  const config = { environment: 'cloud-test', release: env.get('SENTRY_RELEASE')?.trim() || 'functions' };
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
// server-error answers (5xx). Client errors (4xx) are normal and not reported.
export function withErrorReporting(name: string, handler: Handler, options: Options = {}): Handler {
  const report = errorReporter(name, options);
  if (!report) return handler;
  return async (req: Request) => {
    try {
      const response = await handler(req);
      if (response.status >= 500) report(req, null, response.status);
      return response;
    } catch (error) {
      report(req, error);
      throw error;
    }
  };
}
