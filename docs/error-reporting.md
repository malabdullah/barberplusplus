# Error reporting (Sentry), hosted Test and Live

Status (3 December 2026): website and Edge Function reporting verified on hosted
Test (Codex receipt, PR 207 at `34b5e4f`; both test events checked: no user, IP,
query, headers, cookies or body). The owner approved Live for the website and
server on 3 December. The Live switch is in PR 207, not yet merged or released;
Live reports nothing until the Live secrets below are set. The Sentry
organisation `barber-pp` (EU region) has projects `barber-web`,
`barber-functions`, `barber-ios` and `barber-android`; DSNs are held privately,
not in Git. Native apps remain Test-only (Apps Manager).

## What is reported

| Part | What reaches Sentry | Switch |
|---|---|---|
| Website (`src/lib/errorReporting.js`) | Uncaught errors and unhandled promise failures: error type, scrubbed message, stack locations (file path, function, line, column), page path, release (a commit hash) and Sentry SDK name/version. The Test relay drops everything else, including breadcrumbs and browser facts | `runtime-config.js` `sentryDsn`, accepted only when `environment` is `cloud-test` or `production` (`src/lib/runtimeConfigValidation.js`) |
| Edge Functions (`supabase/functions/_shared/error-reporting.ts`) | Errors any Function throws, and every 5xx answer except a 503 carrying the `x-barber-switched-off` marker, which only the "feature deliberately switched off here" paths set (`supabase/functions/_shared/switched-off.ts`; only explicit "off" settings, for example account deletion, booking email or push turned off). A real outage such as `WALLET_PROVIDER_UNAVAILABLE`, a broken configuration or failed configuration lookup, and a hosted Test deployment whose app or API address does not match its runtime (same error code and body, no marker) are reported. Contents: function name, method, URL path, status and error code, error type, scrubbed message, stack locations | Function secret `SENTRY_DSN_FUNCTIONS`, used only when `APP_ENV` is `cloud-test` (environment `test`) or `production` (environment `production`) |
| iOS and Android | See each native repository's crash-reporting document | Test builds only, managed through Apps Manager |

Errors only: no performance tracing, Session Replay, user feedback, session
tracking, screenshots or click/typing/console breadcrumbs. 4xx answers are
normal behaviour and are not reported.

## Privacy

Scrubbing is best-effort and errs toward removing too much. Reports carry no
user, cookies, request bodies or headers, and the rules below remove emails,
phones, card numbers, tokens and IP addresses. A name or street address written
inside an error message (Latin or Arabic) cannot always be recognised; our code
does not put them in error messages, and Test monitoring is there to catch any
that slip through. All reports use the Sentry environment `test`.

- `sendDefaultPii` is off; the user, request headers, cookies, body and server
  name are removed from every event.
- Website reports go through the Test Worker at `/test-monitoring`, behind the
  Test access gate. The Worker accepts envelopes for the configured project only,
  at most 256 KB. It never forwards what the browser sent: it reads exactly one
  error event (level error or fatal, or no level, with an exception) and builds a fresh
  envelope from the permitted fields listed in the table above, with the
  environment set to `test`. Text is scrubbed again by a compact second pass
  (tokens, keys, `key=value` secrets, query strings, emails, IDs, long hex/base64,
  IP addresses, and any run of 7+ digits as `[number]`) and cut to fixed lengths.
  File names are kept only for web addresses and plain paths, as a path; `data:`,
  `blob:` and other schemes become `<unknown>`. Release and SDK labels are kept
  only in the exact forms our build and the Sentry SDK produce.
  Attachments, sessions, transactions, client reports, user, tags, extra,
  contexts, breadcrumbs, request headers, cookies and data, stack-frame
  variables and source lines, and the browser's envelope metadata are dropped.
  Anything else is answered 202 and not sent. No client headers are forwarded,
  so Sentry never sees a visitor's IP address or cookies. The site CSP is unchanged.
- Query strings and fragments are stripped from every URL (payment returns,
  sign-in callbacks and shared booking links keep their secrets there).
- Text is cut to 4,000 characters before scrubbing, so long input cannot slow it
  down. It is then scrubbed of emails, phone-like digit runs (7+ digits, English,
  Arabic-Indic or Persian digits, with spaces, dashes, dots or brackets, `+965`),
  card-like 13–19 digit runs, IPv4/IPv6 addresses, JWTs, Bearer/Basic values,
  `sb_` keys, `key=value` secrets (including `access_token=` and
  `refresh_token=`), UUIDs and long hex/base64 strings. Query strings and
  fragments are removed from full and relative addresses. Field names are
  compared without case or separators, so `customer_phone`, `customerPhone`,
  `fullName` and any name ending in "name" become `[redacted]`.
- Real calendar dates (19xx/20xx, valid month and day), times, versions and short
  numbers (HTTP status, error codes, line numbers) stay readable. A phone number
  written like a date, such as 6555-12-34, is still removed.
- Errors thrown before the on-demand SDK has loaded (the first moments of a page
  load) are not reported.

Required Sentry settings before any DSN is used (organisation and each project,
Security & Privacy): Data Scrubber on, Use Default Scrubbers on, Prevent Storing
of IP Addresses on, Store Native Crash Reports off, and the shortest practical
data retention.

## Configuration (no value is stored in Git)

| Where | Name | Value |
|---|---|---|
| Test build environment | `SENTRY_DSN_WEB` | Website project DSN, written into the Test `runtime-config.js` by `npm run build:cloud-test` |
| Test Worker secret | `SENTRY_DSN_WEB` | The same DSN; without it `/test-monitoring` answers 404 and reports are dropped |
| Test Supabase Function secret | `SENTRY_DSN_FUNCTIONS` | Functions project DSN |
| Test Supabase Function secret (optional) | `SENTRY_RELEASE` | The deployed commit, to group Function errors by release |
| Live frontend container (Dokploy) | `SENTRY_DSN_WEB` | Website project DSN, written into Live `runtime-config.js` by `docker/20-configure-runtime.sh`. Spaces and line breaks are removed; any other value is ignored with a warning and reporting stays off (the site still starts). Remove it and restart the container to turn reporting off |
| Live Functions container | `SENTRY_DSN_WEB` | The same DSN, for the `browser-error-report` relay; without it the relay answers 404 |
| Live Functions container | `SENTRY_DSN_FUNCTIONS` | Functions project DSN |
| Live Functions container (optional) | `SENTRY_RELEASE` | Set by hand; automatic releases do not update it, so leave it unset unless it is kept current |

## Live relay

Live browsers never send to Sentry directly. They post to the
`browser-error-report` Edge Function (`supabase/functions/browser-error-report/`)
on the Live Supabase address, which the site CSP already allows, with the
public `apikey` header (the same cross-origin, preflighted call shared booking
links already make on Live). The Function runs only when `APP_ENV` is `production`
and `SENTRY_DSN_WEB` and `APP_URL` are valid (otherwise it answers 404),
requires the `Origin` header to be exactly the Barber++ app origin for every
POST and preflight (a missing, empty, `null` or different `Origin` gets 403
before anything is read or forwarded), accepts and envelopes
for that project (256 KB at most), rebuilds one error event from the same
permitted fields as the Test relay with environment `production`, and forwards
it with no client headers, so Sentry never receives a visitor's IP address or
cookies. It must be reachable without a user sign-in: `verify_jwt = false` in
`supabase/config.toml` covers hosted Supabase only; on self-hosted Live the
separately managed `main` Function and the gateway decide, as they already do for
shared booking link views. On hosted Test it is deployed but always answers
404 (Test uses the Worker relay), so its first full check happens on Live. It is public by design. The origin check keeps other
websites out because browsers set `Origin` themselves, but a script outside a
browser can send any `Origin` it likes, so it is not authentication: the
project check, the size limit, and Sentry's spike protection and quota are the
backstop against abuse. Only the single configured `APP_URL` origin can
report: if Live is ever served from a second host (for example www and the bare
domain), that host's reports get 403 until the relay is changed. It is not wrapped in Function error reporting, so it cannot
report itself in a loop.

A missing or malformed DSN turns reporting off; it never stops the site or a
Function. Removing the secrets (and rebuilding the website without
`SENTRY_DSN_WEB`) turns it off again.

## Checking it works on Test and Live

After deploying with the secrets set, trigger a harmless error on hosted Test
(for example, run `setTimeout(() => { throw new Error('Sentry Test check 2026-12-03') })`
in the browser console on the Test site) and confirm the event appears in the
Sentry website project (`barber-web`) under environment `test`, with no user,
no breadcrumbs and no query strings. For Functions, confirm a deliberately
failing synthetic request appears in the Functions project (`barber-functions`),
also under environment `test`. Every report from both projects uses the Sentry
environment `test`; `cloud-test` is only the runtime setting that turns
reporting on for hosted Test, and never appears as a Sentry environment.

On Live, after the secrets are set and the release is verified, a harmless check
in the browser console on the Live site
(`setTimeout(() => { throw new Error('Sentry Live check') })`), in Safari (iPhone)
and Chrome, must appear in `barber-web` under environment `production` with no
user, no IP address and no query string. Before the secrets are set, a POST to
the relay from the app origin answers 404 with `Cache-Control: no-store`; after,
a junk body answers 400 or 403 (401 means the gateway is blocking it). No customer data or production mutation is involved.
