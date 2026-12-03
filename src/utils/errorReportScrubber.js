// Removes personal and secret data from error reports before they leave the
// browser. It errs toward removing too much: a report with a redacted number
// is still useful, a report with a customer's phone number is a leak.

const SENSITIVE_KEY = /(pass(word|code)?|secret|token|auth|cookie|session|e-?mail|phone|mobile|msisdn|whatsapp|(^|_|-)name$|^name|address|street|card|pan$|cvv|cvc|iban|account_?number|otp|code$|share|public_?id|customer|contact|api_?key|apikey|signature|invoice|payment_?id)/i;

// Diagnostic fields that look sensitive by name but never hold personal data.
const SAFE_KEYS = new Set(['status_code', 'method', 'level', 'category', 'type']);

// Order matters: tokens and emails before the generic digit rules.
const TEXT_RULES = [
  [/\beyJ[\w-]{4,}\.[\w-]{4,}\.[\w-]{4,}\b/g, '[token]'],
  [/\b(Bearer|Basic)\s+[\w.~+/=-]{8,}/gi, '$1 [token]'],
  [/\bsb_(publishable|secret)_[\w-]+/g, '[key]'],
  [/\b((?:pass(?:word)?|token|secret|key|code|otp|apikey|api_key)\s*[=:]\s*)[^\s&,;"']+/gi, '$1[redacted]'],
  [/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, '[email]'],
  [/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, '[id]'],
  [/\b[0-9a-f]{32,}\b/gi, '[secret]'],
  [/\b[A-Za-z0-9+/_-]{40,}={0,2}/g, '[secret]'],
  [/\b(?:\d[ -]?){12,18}\d\b/g, '[number]'],
  // Dates (2026-12-03) look like digit runs but are not personal.
  [/(?:\+|\b00)?\d(?:[\s-]?\d){6,}\b/g, (match) => (/^\d{4}-\d{2}-\d{2}$/.test(match) ? match : '[phone]')],
];

// Keeps the path of a URL, never its query string or fragment, where payment
// returns, sign-in callbacks and shared booking links carry their secrets.
const URL_WITH_PARAMS = /\b(https?:\/\/[^\s?#"'<>]+)[?#][^\s"'<>]*/gi;

export const stripUrl = (value) => {
  if (typeof value !== 'string') return value;
  return scrubText(value.split(/[?#]/)[0]);
};

export const scrubText = (value) => {
  if (typeof value !== 'string') return value;
  let text = value.replace(URL_WITH_PARAMS, '$1');
  for (const [pattern, replacement] of TEXT_RULES) text = text.replace(pattern, replacement);
  return text.length > 2000 ? `${text.slice(0, 2000)}…` : text;
};

export const scrubValue = (value, depth = 0) => {
  if (depth > 6) return '[truncated]';
  if (typeof value === 'string') return scrubText(value);
  if (Array.isArray(value)) return value.slice(0, 50).map((item) => scrubValue(item, depth + 1));
  if (value && typeof value === 'object') {
    const result = {};
    for (const [key, item] of Object.entries(value)) {
      result[key] = !SAFE_KEYS.has(key) && SENSITIVE_KEY.test(key) ? '[redacted]'
        : /url$|^to$|^from$|href|path/i.test(key) && typeof item === 'string' ? stripUrl(item)
          : scrubValue(item, depth + 1);
    }
    return result;
  }
  return value;
};

// Context blocks the SDK fills with device facts only. Anything else is
// treated as free-form data.
const DEVICE_CONTEXTS = new Set(['browser', 'os', 'device', 'runtime', 'culture', 'trace', 'react']);

export const scrubBreadcrumb = (breadcrumb) => {
  if (!breadcrumb) return breadcrumb;
  // Clicks and typing can carry what a customer entered; console output can
  // carry anything. Neither is needed to diagnose a crash.
  if (/^ui\./.test(breadcrumb.category || '') || breadcrumb.category === 'console') return null;
  const result = { ...breadcrumb };
  if (result.message) result.message = scrubText(result.message);
  if (result.data) result.data = scrubValue(result.data);
  return result;
};

export const scrubEvent = (event) => {
  if (!event) return event;
  const result = { ...event };
  delete result.user;
  delete result.server_name;
  if (result.request) result.request = result.request.url ? { url: stripUrl(result.request.url) } : undefined;
  if (result.message) result.message = scrubText(result.message);
  if (result.logentry) {
    result.logentry = { ...result.logentry, message: scrubText(result.logentry.message), params: undefined };
  }
  if (result.transaction) result.transaction = stripUrl(result.transaction);
  if (result.exception?.values) {
    result.exception = {
      ...result.exception,
      values: result.exception.values.map((exception) => ({
        ...exception,
        value: scrubText(exception.value),
        stacktrace: exception.stacktrace && {
          ...exception.stacktrace,
          frames: (exception.stacktrace.frames || []).map((frame) => {
            const { vars: _vars, ...rest } = frame;
            return { ...rest, abs_path: stripUrl(rest.abs_path), filename: stripUrl(rest.filename) };
          }),
        },
      })),
    };
  }
  if (result.tags) result.tags = scrubValue(result.tags);
  if (result.extra) result.extra = scrubValue(result.extra);
  if (result.contexts) {
    result.contexts = Object.fromEntries(Object.entries(result.contexts)
      .map(([key, value]) => [key, DEVICE_CONTEXTS.has(key) ? value : scrubValue(value)]));
  }
  if (result.breadcrumbs) {
    result.breadcrumbs = result.breadcrumbs.map(scrubBreadcrumb).filter(Boolean);
  }
  return result;
};
