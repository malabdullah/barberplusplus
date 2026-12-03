# Error reporting (Sentry), hosted Test only

Status (3 December 2026): code in a draft PR, not merged, not deployed. The
Sentry organisation `barber-pp` (EU region) has projects `barber-web`,
`barber-functions`, `barber-ios` and `barber-android`; their DSNs are held
privately, not in Git. Live has no error reporting and this change does not
add any: enabling it on Live needs a separate owner decision and a privacy review.

## What is reported

| Part | What reaches Sentry | Switch |
|---|---|---|
| Website (`src/lib/errorReporting.js`) | Uncaught errors and unhandled promise failures, with stack, browser/OS facts, release, and scrubbed page and network breadcrumbs | `runtime-config.js` `sentryDsn`, accepted only when `environment` is `cloud-test` (`src/lib/runtimeConfigValidation.js`) |
| Edge Functions (`supabase/functions/_shared/error-reporting.ts`) | Errors any Function throws, and 5xx answers except the deliberate 503 "turned off here" answer: function name, method, URL path, error type, scrubbed message, stack locations | Function secret `SENTRY_DSN_FUNCTIONS`, used only when `APP_ENV` is `cloud-test` |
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
  Test access gate. The Worker forwards only envelopes for the configured
  project, at most 256 KB, with no client headers, so Sentry never sees a
  visitor's IP address or cookies. The site CSP is unchanged.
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
- ISO dates, times, versions and short numbers (HTTP status, error codes, line
  numbers) stay readable.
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

A missing or malformed DSN turns reporting off; it never stops the site or a
Function. Removing the secrets (and rebuilding the website without
`SENTRY_DSN_WEB`) turns it off again.

## Checking it works on Test

After deploying with the secrets set, trigger a harmless error on hosted Test
(for example, run `setTimeout(() => { throw new Error('Sentry Test check 2026-12-03') })`
in the browser console on the Test site) and confirm the event appears in the
Sentry website project with `environment: cloud-test`, no user, and no query
strings. For Functions, confirm a deliberately failing synthetic request appears
in the Functions project.
