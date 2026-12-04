// Live website error reports. The browser posts Sentry envelopes here instead of
// to Sentry, so a visitor's address and cookies never reach Sentry. Like the
// hosted Test relay (ops/cloud-test/worker.js, which keeps its own copy so the
// Worker stays one self-contained module), it never forwards what the browser
// sent: it reads one error event and builds a fresh envelope from an explicit
// list of diagnostic fields, scrubbing text a second time.
//
// It runs only when APP_ENV is production and SENTRY_DSN_WEB holds a Sentry
// address; otherwise it answers 404. Hosted Test uses the Worker relay instead.

type Send = (url: string, init: RequestInit) => Promise<Response>;
type Dependencies = { environment: string; appUrl: string; dsn: string; send?: Send };

const SENTRY_DSN = /^https:\/\/([0-9a-f]{32})@(o\d+\.ingest(?:\.[a-z]{2})?\.sentry\.io)\/(\d+)$/;
const MAX_REPORT_BYTES = 256 * 1024;
async function readLimited(request: Request): Promise<Uint8Array | null> {
  if (Number(request.headers.get('content-length') || 0) > MAX_REPORT_BYTES) return null;
  if (!request.body) return new Uint8Array(0);
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const {done, value} = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MAX_REPORT_BYTES) { await reader.cancel(); return null; }
    chunks.push(value);
  }
  const body = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { body.set(chunk, offset); offset += chunk.length; }
  return body;
}
// The relay never forwards what the browser sent. It reads one error event and
// builds a fresh envelope from an explicit list of diagnostic fields. Everything
// else is dropped: attachments, sessions, replays, client reports, user, tags,
// extra, contexts, breadcrumbs, request headers and data, stack-frame variables
// and source lines, SDK integrations and the browser's envelope metadata. Text
// fields are scrubbed again here and cut to a fixed length.
const EVENT_ID = /^[0-9a-f]{32}$/;
const SAFE_LABEL = /^[\w.:-]{1,50}$/;
const label = (value: any) => typeof value === 'string' && SAFE_LABEL.test(value);
// Only the forms our build and the Sentry browser SDK produce are forwarded.
const RELEASE = /^[0-9a-f]{7,40}$/;
const SDK_NAME = /^sentry\.javascript\.[a-z-]{1,40}$/;
const SDK_VERSION = /^\d{1,3}\.\d{1,3}\.\d{1,3}(?:-[a-z0-9.]{1,20})?$/;
const matches = (pattern: RegExp, value: any) => typeof value === 'string' && pattern.test(value);
const limitText = (value: any, max: number) => (typeof value === 'string' ? value.slice(0, max) : '');
// A compact second pass of the browser scrubber (src/utils/errorReportScrubber.js),
// kept here so the Worker stays one self-contained module.
const RELAY_TEXT_RULES: [RegExp, any][] = [
  [/\beyJ[\w-]{4,2000}\.[\w-]{4,2000}\.[\w-]{4,2000}/g, '[token]'],
  [/\b(Bearer|Basic)\s{1,5}[\w.~+/=-]{8,2000}/gi, '$1 [token]'],
  [/\bsb_(publishable|secret)_[\w-]{1,200}/g, '[key]'],
  [/((?:[a-z]{1,20}_){0,3}(?:pass(?:word)?|token|secret|key|code|otp|apikey|jwt)\s{0,3}[=:]\s{0,3})[^\s&,;"']{1,2000}/gi, '$1[redacted]'],
  [/(https?:\/\/[^\s?#"'<>]{1,2000})[?#][^\s"'<>]{0,4000}/gi, '$1'],
  [/(^|[\s"'(=])(\/[^\s?#"'<>]{0,2000})[?#][^\s"'<>]{0,4000}/g, '$1$2'],
  [/[\w.+-]{1,64}@[\w-]{1,253}(?:\.[\w-]{1,63}){1,10}/g, '[email]'],
  [/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, '[id]'],
  [/\b[0-9a-f]{32,4000}\b/gi, '[secret]'],
  [/\b[A-Za-z0-9+/_-]{40,4000}={0,2}/g, '[secret]'],
  [/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, '[ip]'],
  [/(?<![\w:])(?:[0-9a-f]{0,4}:){2,7}[0-9a-f]{0,4}(?![\w:])/gi, (match: string) => (match.includes('::') || match.split(':').length === 8 ? '[ip]' : match)],
  [/(?<![0-9٠-٩۰-۹\w])[0-9٠-٩۰-۹](?:[\s.()-]{0,2}[0-9٠-٩۰-۹]){6,18}(?![0-9٠-٩۰-۹])/g, '[number]'],
];
const scrubRelayText = (value: any, max: number) => {
  let text = limitText(value, 4000);
  const dates: string[] = [];
  text = text.replace(/\b(?:19|20)\d{2}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])\b/g, (date: string) => { dates.push(date); return `\uE000${dates.length - 1}\uE000`; });
  for (const [pattern, replacement] of RELAY_TEXT_RULES) text = text.replace(pattern, replacement);
  return text.replace(/\uE000(\d+)\uE000/g, (_: string, index: string) => dates[Number(index)]).slice(0, max);
};
// Page and script addresses keep only their path: no origin, query or fragment.
// Only web addresses and plain paths are accepted; data:, blob: and other
// schemes (which can hold inline content) and labels like <anonymous> are not.
const pathOnly = (value: any) => {
  if (typeof value !== 'string' || !value) return '';
  const text = value.slice(0, 2000);
  if (!/^(?:https?:\/\/|\/(?!\/))/i.test(text)) return '';
  let path;
  try { path = new URL(text, 'https://relay.invalid').pathname; } catch { return ''; }
  return scrubRelayText(path, 500);
};
const whole = (value: any) => (Number.isInteger(value) && value >= 0 && value < 1e7 ? value : undefined);

function relayFrame(frame: any) {
  if (!frame || typeof frame !== 'object') return null;
  return {
    filename: pathOnly(frame.filename || frame.abs_path) || '<unknown>',
    function: scrubRelayText(frame.function, 200) || '<anonymous>',
    lineno: whole(frame.lineno),
    colno: whole(frame.colno),
    in_app: frame.in_app === true,
  };
}

function relayException(exception: any) {
  if (!exception || typeof exception !== 'object') return null;
  const frames = Array.isArray(exception.stacktrace?.frames) ? exception.stacktrace.frames.slice(-100).map(relayFrame).filter(Boolean) : [];
  const mechanism = exception.mechanism && typeof exception.mechanism === 'object' ? {
    type: label(exception.mechanism.type) ? exception.mechanism.type.slice(0, 50) : 'generic',
    handled: exception.mechanism.handled === true,
  } : undefined;
  return {
    type: scrubRelayText(exception.type, 200) || 'Error',
    value: scrubRelayText(exception.value, 2000),
    ...(mechanism ? {mechanism} : {}),
    ...(frames.length ? {stacktrace: {frames}} : {}),
  };
}

// Returns the event to forward, or null when the report is not a supported error event.
function relayEvent(event: any, eventId: string, environment: string) {
  if (!event || typeof event !== 'object' || Array.isArray(event)) return null;
  const level = event.level === undefined ? 'error' : event.level;
  if (!['error', 'fatal'].includes(level) || (event.type !== undefined && event.type !== 'event')) return null;
  const values = Array.isArray(event.exception?.values) ? event.exception.values.slice(-10).map(relayException).filter(Boolean) : [];
  if (!values.length) return null;
  const timestamp = Number.isFinite(event.timestamp) ? event.timestamp : Date.now() / 1000;
  const sdk = event.sdk && matches(SDK_NAME, event.sdk.name) && matches(SDK_VERSION, event.sdk.version)
    ? {name:event.sdk.name, version:event.sdk.version} : undefined;
  const page = pathOnly(event.request?.url);
  return {
    event_id:eventId,
    timestamp,
    platform:'javascript',
    level,
    environment,
    ...(matches(RELEASE, event.release) ? {release:event.release} : {}),
    ...(sdk ? {sdk} : {}),
    ...(page ? {request:{url:page}} : {}),
    exception:{values},
  };
}

// Splits a Sentry envelope into its header and items. An item header may give a
// byte length (used for attachments, which may contain new lines).
function parseEnvelope(body: Uint8Array) {
  const decoder = new TextDecoder();
  const line = (start: number) => {
    const end = body.indexOf(10, start);
    return {text:decoder.decode(body.subarray(start, end === -1 ? body.length : end)), next:end === -1 ? body.length : end + 1};
  };
  const first = line(0);
  const header = JSON.parse(first.text);
  const items: { type: unknown; payload: Uint8Array }[] = [];
  let offset = first.next;
  while (offset < body.length && items.length < 20) {
    const head = line(offset);
    if (!head.text.trim()) { offset = head.next; continue; }
    const itemHeader = JSON.parse(head.text);
    let payload: Uint8Array;
    if (Number.isInteger(itemHeader?.length) && itemHeader.length >= 0) {
      payload = body.subarray(head.next, head.next + itemHeader.length);
      offset = head.next + itemHeader.length;
      // The new line after a sized item is optional.
      if (body[offset] === 10) offset += 1;
    } else {
      const content = line(head.next);
      payload = body.subarray(head.next, content.next);
      offset = content.next;
    }
    items.push({type:itemHeader?.type, payload});
  }
  return {header, items};
}

export function createBrowserErrorReportHandler(deps: Dependencies) {
  const dsn = deps.dsn.trim();
  let appOrigin = '';
  try { appOrigin = new URL(deps.appUrl).origin; } catch { /* Missing APP_URL leaves the relay off. */ }
  const target = deps.environment === 'production' && appOrigin !== '' && appOrigin === deps.appUrl ? SENTRY_DSN.exec(dsn) : null;
  const send = deps.send ?? fetch;
  const cors = {
    'Access-Control-Allow-Origin': deps.appUrl,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Expose-Headers': 'x-sentry-rate-limits, retry-after',
    'Cache-Control': 'no-store',
    'Vary': 'Origin',
  };
  const answer = (status: number, extra: Record<string, string> = {}) => new Response(null, { status, headers: { ...cors, ...extra } });

  return async (request: Request): Promise<Response> => {
    if (!target) return answer(404);
    // Strict origin check, before reading anything: the Origin header must be
    // exactly the Barber++ app origin. A missing, empty, "null" or different
    // Origin is refused. Browsers set this header themselves, so this keeps
    // other websites out; a script outside a browser can still supply it, so
    // the project check below and Sentry's own quota remain the backstop.
    if (request.headers.get('origin') !== deps.appUrl) return answer(403);
    if (request.method === 'OPTIONS') return answer(204);
    if (request.method !== 'POST') return answer(405);
    let body: Uint8Array | null;
    try { body = await readLimited(request); } catch { return answer(400); }
    if (!body) return answer(413);
    if (!body.length) return answer(400);
    let envelope: ReturnType<typeof parseEnvelope>;
    try { envelope = parseEnvelope(body); } catch { return answer(400); }
    if (envelope.header?.dsn !== dsn) return answer(403);
    const eventId = String(envelope.header.event_id || '');
    const events = envelope.items.filter((item) => item.type === 'event');
    let event = null;
    if (EVENT_ID.test(eventId) && events.length === 1) {
      try { event = relayEvent(JSON.parse(new TextDecoder().decode(events[0].payload)), eventId, 'production'); } catch { event = null; }
    }
    // Anything that is not one supported error event is accepted and dropped, so
    // the browser does not retry it, and nothing is sent to Sentry.
    if (!event) return answer(202);
    const outbound = [
      JSON.stringify({ event_id: eventId, sent_at: new Date().toISOString(), dsn }),
      JSON.stringify({ type: 'event' }),
      JSON.stringify(event),
    ].join('\n');
    const [, , host, project] = target;
    const upstream = await send(`https://${host}/api/${project}/envelope/`, {
      method: 'POST', body: outbound, headers: { 'Content-Type': 'application/x-sentry-envelope' }, signal: AbortSignal.timeout(10000),
    }).catch(() => null);
    if (!upstream) return answer(502);
    upstream.body?.cancel().catch(() => {});
    // Pass Sentry's rate limits back so the browser SDK backs off.
    const limits: Record<string, string> = {};
    for (const name of ['x-sentry-rate-limits', 'retry-after']) {
      const value = upstream.headers.get(name);
      if (value) limits[name] = value;
    }
    return answer(upstream.status, limits);
  };
}
