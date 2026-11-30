# Hosted Test release check

```bash
npm run test:release:cloud -- --release=<deployed commit>
```

Signs in to hosted Test as each role, opens its main pages and checks role
boundaries. Public pages are checked in English/Arabic and light/dark. Exit code
0 means everything passed, 1 means a failure, 2 means something was blocked or not
run. Blocked is never a pass. This is not the full regression campaign and does not
authorize a release.

## Private file

Default: `.cloud-test/release-check.json` in the main checkout, so every worktree
shares it. Override with `BARBER_TEST_CHECK_FILE`. It must be mode 600 and stay out
of Git. Request its contents through the coordinator; never paste them in chat.

```json
{
  "appUrl": "https://barber-test.alabdullah-cs.workers.dev",
  "projectRef": "qvkucvcjmojjbphlzlks",
  "accessPassword": "...",
  "accounts": {
    "customer": { "email": "...@barber.test", "password": "..." },
    "barber": { "email": "...@barber.test", "password": "..." },
    "manager": { "email": "...@barber.test", "password": "..." },
    "agent": { "email": "...@barber.test", "password": "...", "totpSecret": "..." },
    "admin": { "email": "...@barber.test", "password": "...", "totpSecret": "..." }
  }
}
```

Stored `agent` is the ordinary Admin; stored `admin` is the Super Admin. Use
accounts reserved for automation so nobody changes their passwords. An older
`credentials.json` with one `staffPassword` also works, but admin roles are then
BLOCKED at two-step.

## Safety

- The target site and project are fixed in code; only `.test` accounts are accepted.
- Requests to production hosts are stopped and reported as a failure.
- Direct table, storage and account writes are stopped in the browser. Database
  routines and Functions stay reachable because pages read through them, so add
  only pages that do not change data when opened.
- Each password is tried once. Two-step is verified, never enrolled or removed.
- Sign-ins create ordinary sessions in Test. Results are redacted and saved under
  the ignored `.cloud-test/release-checks/`.

## Not covered

Real Apple/Google prompts, payments, saving actions, native apps and production.
