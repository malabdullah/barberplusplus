// Removes personal and secret data from error reports before they leave the
// browser. It errs toward removing too much: a report with a redacted number
// is still useful, a report with a customer's phone number is a leak.

// Field names are compared lower-case with _ - . and spaces removed, so
// customer_phone, customerPhone and customer-phone all match.
const SENSITIVE_KEY = /(password|passcode|secret|token|auth|cookie|session|email|phone|mobile|msisdn|whatsapp|address|street|card|cvv|cvc|iban|accountnumber|otp|share|publicid|customer|contact|apikey|signature|invoice|paymentid|clientip|^ip$|^user$|^code$|^pan$)/;
// Diagnostic fields that look sensitive by name but never hold personal data.
const SAFE_KEYS = new Set(['statuscode', 'method', 'level', 'category', 'type', 'filename', 'functionname', 'classname', 'componentname', 'modulename', 'typename', 'appname']);
const normalizeKey = (key) => key.toLowerCase().replace(/[_\-. ]/g, '');
const sensitiveKey = (key) => {
  const name = normalizeKey(key);
  return !SAFE_KEYS.has(name) && (SENSITIVE_KEY.test(name) || name.endsWith('name'));
};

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
const TEXT_RULES = [
  [/\beyJ[\w-]{4,2000}\.[\w-]{4,2000}\.[\w-]{4,2000}/g, '[token]'],
  [/\b(Bearer|Basic)\s{1,5}[\w.~+/=-]{8,2000}/gi, '$1 [token]'],
  [/\bsb_(publishable|secret)_[\w-]{1,200}/g, '[key]'],
  [/((?:[a-z]{1,20}_){0,3}(?:pass(?:word)?|token|secret|key|code|otp|apikey|jwt)\s{0,3}[=:]\s{0,3})[^\s&,;"']{1,2000}/gi, '$1[redacted]'],
  [/[\w.+-]{1,64}@[\w-]{1,253}(?:\.[\w-]{1,63}){1,10}/g, '[email]'],
  [/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, '[id]'],
  [/\b[0-9a-f]{32,4000}\b/gi, '[secret]'],
  [/\b[A-Za-z0-9+/_-]{40,4000}={0,2}/g, '[secret]'],
  [/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, '[ip]'],
  [/(?<![\w:])(?:[0-9a-f]{0,4}:){2,7}[0-9a-f]{0,4}(?![\w:])/gi, (match) => (match.includes('::') || match.split(':').length === 8 ? '[ip]' : match)],
  [new RegExp(`${NOT_DIGIT_BEFORE}${D}(?:[ -]?${D}){12,18}${NOT_DIGIT_AFTER}`, 'g'), '[number]'],
  [new RegExp(`(?:\\(?\\+|${NOT_DIGIT_BEFORE}00|\\()?${NOT_DIGIT_BEFORE}${D}(?:[\\s.()-]{0,2}${D}){6,18}${NOT_DIGIT_AFTER}`, 'g'), '[phone]'],
];

// Keeps the path of a URL, never its query string or fragment, where payment
// returns, sign-in callbacks and shared booking links carry their secrets.
const URL_WITH_PARAMS = /\b(https?:\/\/[^\s?#"'<>]{1,2000})[?#][^\s"'<>]{0,4000}/gi;
const PATH_WITH_PARAMS = /(^|[\s"'(=])(\/[^\s?#"'<>]{0,2000})[?#][^\s"'<>]{0,4000}/g;

const applyRules = (value) => {
  const capped = value.length > MAX_INPUT ? value.slice(0, MAX_INPUT) : value;
  const dates = [];
  let text = capped
    .replace(URL_WITH_PARAMS, '$1')
    .replace(PATH_WITH_PARAMS, '$1$2')
    .replace(ISO_DATE, (date) => { dates.push(date); return `\uE000${dates.length - 1}\uE000`; });
  for (const [pattern, replacement] of TEXT_RULES) text = text.replace(pattern, replacement);
  text = text.replace(/\uE000(\d+)\uE000/g, (_, index) => dates[Number(index)]);
  return value.length > MAX_INPUT ? `${text}…[truncated]` : text;
};

export const scrubText = (value) => (typeof value === 'string' ? applyRules(value) : value);

export const stripUrl = (value) => (typeof value === 'string' ? scrubText(value.slice(0, MAX_INPUT).split(/[?#]/)[0]) : value);

export const scrubValue = (value, depth = 0) => {
  if (depth > 6) return '[truncated]';
  if (typeof value === 'string') return scrubText(value);
  if (Array.isArray(value)) return value.slice(0, 50).map((item) => scrubValue(item, depth + 1));
  if (value && typeof value === 'object') {
    const result = {};
    for (const [key, item] of Object.entries(value)) {
      result[key] = sensitiveKey(key) ? '[redacted]'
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
