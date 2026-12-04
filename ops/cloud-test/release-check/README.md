# Hosted Test release check

```bash
npm run test:release:cloud -- --release=<full 40-character deployed commit> [--worker=<Worker version ID>]
```

Signs in to hosted Test as each dedicated automation account, proves its main pages
loaded, and checks role boundaries. Public pages are checked in English/Arabic and
light/dark. Exit code 0 means everything passed, 1 a failure, 2 something blocked
or not run. Blocked is never a pass. This is a page smoke check, not full regression,
and does not authorize a release.

## Preflight

Before any role signs in, the run stops unless the gate is closed to anonymous
visitors, the private credential returns one valid secure cookie, and the runtime's
environment, origins, project and full commit all match. Runtime identity is checked
again before each role and at the end. `--worker` is only recorded; the operator
confirms it with Wrangler.

## What counts as loaded

Each page needs its own visible content, its named data responses, no error message
that stays, no unexpected HTTP error and no unexpected refused request, including late
ones. The session must be the reserved user ID, email and role according to the Auth
server. Administrator management must be denied with the routine's own
`SUPER_ADMIN_REQUIRED` to every role except Super Admin; for Admin an allowed admin
request in the same session proves the denial is about permission. Two-step roles must
be refused admin data before two-step, reach `aal2`, and then succeed.

## Requests and allowed effects

`policy.mjs` refuses everything not listed for that role. `boundary.mjs` judges each
request before it leaves and never follows a redirect; `npm run test:release:boundary`
proves with local listeners that a redirect target receives nothing.

Allowed effects are limited to: one password sign-in for the reserved identity (the
Customer also signs in once to prove its profile exists), two-step verification,
session sign-out, and server rate-limit counters used by customer sign-in and listing
barber invitations. Customer sign-in can create a missing profile, so it runs only after
a read that cannot create one confirms the reserved profile. Staff accounts are kept out
of customer mode for the same reason. Before two-step a platform role may only verify
and receive the named settings denial; any protected data answered then is a failure.
Fonts, live updates, activity logs and staff customer mode are refused as expected and
counted. Admin and Super Admin also open Book, choose a shop, a city and the shop list:
shop search must go without their work token (it is refused if sent) and the page must
show the work-account guidance. Add an entry only after reviewing the server operation for that role.

## Private file

Default: `.cloud-test/release-check.json` in the main checkout, shared by every
worktree. Override with `BARBER_TEST_CHECK_FILE`. Mode 600, outside Git, requested
through the coordinator; never paste its contents.

```json
{
  "appUrl": "https://barber-test.alabdullah-cs.workers.dev",
  "projectRef": "qvkucvcjmojjbphlzlks",
  "reservedFor": "hosted-test-release-check",
  "accessPassword": "...",
  "accounts": {
    "agent": { "userId": "<Auth user ID>", "email": "release-check-agent-<digits>@example.test", "password": "...", "totpSecret": "..." }
  }
}
```

Roles: `customer`, `barber`, `manager`, `agent` (ordinary Admin) and `admin` (Super
Admin). Emails must match `release-check-<role>-<digits>@example.test`, so a shared,
seeded or owner login is never accepted, and `userId` pins the exact identity. `agent` and `admin` need `totpSecret`.
Each password is tried once; a factor is verified, never enrolled.

## Results and limits

Redacted results with counts per role, tested commit, runner commit and runner file digests are saved under
the ignored `.cloud-test/release-checks/`. Not covered: saving, payments, real
Apple/Google prompts, email, push, mobile layout, signed-in Arabic/dark, native apps
and production.
