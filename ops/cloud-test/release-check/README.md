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

Each page needs its own visible content, its named data responses, no error message,
no unexpected HTTP error and no unexpected refused request. The session's role is
read from the Auth server, not the page. Administrator management must be explicitly
denied by the server to every role except Super Admin; for Admin an allowed admin
request in the same session proves the denial is about permission. Two-step roles
must reach `aal2`.

## Requests

`policy.mjs` refuses everything not listed: only the Test site, reviewed reads on the
Test project, sign-in, two-step verification and sign-out of this run's session.
Fonts, live updates and activity logs are refused as expected and counted. Redirect
targets are judged after the fact and fail the run. Add an entry only after reviewing
that the operation reads.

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
    "agent": { "email": "release-check-agent-<digits>@example.test", "password": "...", "totpSecret": "..." }
  }
}
```

Roles: `customer`, `barber`, `manager`, `agent` (ordinary Admin) and `admin` (Super
Admin). Emails must match `release-check-<role>-<digits>@example.test`, so a shared,
seeded or owner login is never accepted. `agent` and `admin` need `totpSecret`.
Each password is tried once; a factor is verified, never enrolled.

## Results and limits

Redacted results with counts per role, tested commit and runner commit are saved under
the ignored `.cloud-test/release-checks/`. Not covered: saving, payments, real
Apple/Google prompts, email, push, mobile layout, signed-in Arabic/dark, native apps
and production.
