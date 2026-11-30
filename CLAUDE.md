# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Barber++ is a bilingual (English/Arabic) barbershop platform: customer booking and
accounts, shop/barber/admin dashboards, and the backend shared with the native apps.

## Read first

- `docs/handoff.md`: intake order, authority and safety. Onboarding authorizes no
  deployment, localhost/Docker, provider access or full regression.
- `docs/architecture.md`: module ownership, invariants and feature-contract index.
- `PRD.md`: what is production, Test-only, planned or retired. Code on `main` is not
  proof that a feature is live.
- `docs/environments.md`, `docs/cloud-test.md`: before touching any environment.

Working rules:

@AGENTS.md

## Commands

Safe offline checks:

```bash
npm ci                     # Node >=24.20 <25
npm run check              # Lint, Functions, unit, operational, migration/domain checks, build
npm run lint
npm run lint:functions && npm run check:functions
npm run check:domains      # Needs ripgrep
python3 scripts/verify-handoff-docs.py

# Single tests
npx vitest run src/utils/customerBooking.test.js              # add -t "name" for one case
npx deno test --frozen --allow-env supabase/functions/customer-booking/handler_test.ts
node --test scripts/normalize-schema.node-test.mjs
```

These reach a running environment. Inspect the target before running them:

| Command | Target |
|---|---|
| `test:release:cloud` | Hosted Test, read-only sign-in check; standing permission in `AGENTS.md` |
| `test:e2e:cloud`, `test:cloud-backend`, `test:cloud-customer`, `test:cloud-checkout` | Hosted Test, with private `.cloud-test/` credentials |
| `local:*`, `test:e2e`, `test:e2e:qa`, `test:local-*`, `check:schema`, `supabase test db` | Local runtime; only on explicit owner request |

`local:reset` destroys local Test data. `build:cloud-test` only prepares assets.

## Architecture

### One session, two modes

Staff and customers share one Supabase Auth session: `customerSupabase` is the same
client as `supabase`, or null when customer features are off. Switching mode never
changes the trusted role. Managers and barbers can also act as customers
(`customerCapable` in `src/lib/accountSession.js`). Provider order in `src/App.jsx`:
`AppProvider` (staff) → `CustomerAuthProvider` → `CustomerFavouritesProvider`.

- `AppContext`/`useApp()`: staff identity, MFA assurance, branches/barbers/services/
  bookings scoped by `selectedBranchId`, notifications and Realtime.
- `CustomerAuthContext`: customer profile. It clears booking drafts when the signed-in
  identity changes, so do not bypass it.

### Roles: stored names differ from app names

`src/lib/platformRoles.js` maps the `app_metadata` role to the role the UI uses:

| Stored | UI role | Home |
|---|---|---|
| `admin` | `super_admin` | `/admin` |
| `agent` | `admin` | `/admin` |
| `manager` | `manager` | `/dashboard` |
| `barber` | `barber` | `/barber` |

Database and Function code sees stored names, so "admin" means different roles on each
side. Stored `agent` is every ordinary Admin: do not remove it as a WhatsApp leftover.
The old `/agent` workspace is removed. `whatsapp_agent` is likewise the actor value database
routines would record for an Admin-saved booking; the UI shows Admin, but Admins have no
page to save bookings.
`super_admin` passes `admin` routes.
Platform roles need an `aal2` session, as does any staff account with a verified
factor; `ProtectedRoute` sends others to `/mfa-setup` and staff data is not loaded.
Route checks are UI only: RLS, private schemas, grants and server routines authorize.

### Data paths

- **Customers** call Edge Functions (`customer-auth`, `customer-booking`, ...) through
  `src/services/customer*.service.js`. Functions recheck identity and use service-role
  RPCs. A timed-out write may have committed: show "uncertain", do not blindly retry.
- **Staff** use Supabase queries and RPCs. Bookings are saved by `staff_save_booking`
  and completed by `staff_booking_completion`; capacity and state changes are enforced
  in the database. Do not add client-only rules or direct booking inserts.
- **Function calls** must use `src/lib/functionFetch.js`, which reroutes them to the
  gated `/test-api/` gateway in hosted Test.
- Services convert snake_case to camelCase (`toFrontend`/`toDatabase`). Keep queries
  out of components.

Functions with business logic separate `handler.ts` (dependencies injected, tested by
`*_test.ts`) from `index.ts` (Deno wiring).

### Runtime configuration

`src/lib/runtimeConfig.js` prefers an injected `window.__BARBER_CONFIG__` over `VITE_*`.
Environments are `development`, `test`, `cloud-test` and `production`. Validation throws
on load: development/test need loopback backends, and `cloud-test` must match its
selected project. Customer, subscription and settlement gates live in this file.

### Database

`supabase/migrations/` is timestamped, ordered and immutable once applied. A schema
change normally also needs `supabase/schema.expected.sql` (compared by `check:schema`)
and pgTAP permission/denial tests in `supabase/tests/`. Hosted-Test-only migrations are
in `ops/cloud-test/migrations/`. WhatsApp is retired; its historical
tables remain until a reviewed release (`docs/whatsapp-retirement.md`).

### Delivery

Hosted Test is a Cloudflare Worker (`ops/cloud-test/`) plus managed Supabase. Any push
to `main` triggers the production release workflow (`release.yml`, `ops/release/`).
`dev` pushes run CI. PR bodies must complete the `Documentation review` fields in
`.github/pull_request_template.md`; CI validates them against the diff.

## Easy to miss

- **Wording:** non-admin UI says shop/صالون. The `shopTerminology` i18n postprocessor
  (`src/utils/customerTerminology.js`) rewrites "branch" unless the role is `admin` or
  `super_admin`. Keep `branch` identifiers in code and the database.
- **Text:** add every key to both `en.json` and `ar.json`; check RTL and both themes.
- **Money and time:** financial values are integer fils; booking/report dates use
  Asia/Kuwait. Follow the existing helpers and feature contract.
- **Styling:** tokens in `src/styles/index.css`; shared components in `src/components/UI`.
- **Helpers:** `src/utils/security.js` for escaping, CSV/UUID safety, rate limiting and
  redaction; `loggingService` / `useLogger()` for batched activity logs.
- **Domains:** never hardcode production origins in app files; `check:domains` fails.
