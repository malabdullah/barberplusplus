# B-Wallet and MyFatoorah: Live readiness (payments off)

> **Feature contract and release plan, 3 December 2026.** Draft for Codex review.
> It records what this branch changes and how to verify it. It is not release
> evidence: nothing here has been deployed to Test or Live yet. Live deployment
> and Live activation each need separate owner approval.

## What this change does

It brings the verified hosted-Test payment code onto a branch from current `main`
so that `main` can carry it with every new payment switched **off** on Live.

- Source of the carried code: `claude/project-thread-s9odzt` at `e0a0e1f`
  (MyFatoorah booking checkout and refunds, B-Wallet top-ups, wallet and split
  booking payments, MyFatoorah subscription checkout, UPayments removed).
- PR 202 (UPayments clean-up on `main`) stays open and unmerged; this branch does
  not depend on it.
- No file is added to `supabase/migrations/`. The payment database objects stay
  in `ops/cloud-test/migrations/` and exist only on hosted Test.
- The carrier's three duplicate production migrations (already on `main` as
  `20261126035529`, `20261126035546`, `20261126035547`, byte-identical) are dropped.

## Rules on Live

One non-payment item from the carried branch is kept Test-only: the atomic
staff "confirm booking" path (`confirm_pending_booking`). Live keeps its released
confirmation path unchanged.

| Area | Live behaviour |
|---|---|
| Customer account | Shows **B-Wallet — Soon** (English and Arabic) as plain text, never a link. |
| Booking checkout | Pay at the shop only. No card, wallet, split or pay-after-approval option is offered, even if a server reply claimed one. |
| Backend: booking | `customer-booking` refuses `online-start`, `online-check`, `online-request-approval` and `online-approval-checkout` with 404, even with the Test website or native wallet marker. `book` and `slots` behave as today. |
| Backend: B-Wallet | `b-wallet` serves 404 for every request. |
| Backend: subscriptions | `myfatoorah-subscription` serves 404 for every request. |
| Backend: other | `customer-auth` `wallet-cancel` and the deletion wallet-balance field are refused outside the hosted Test site (unchanged from Test). |
| Database | No wallet or payment tables, routines or grants are added to production. |
| Provider | No Live MyFatoorah configuration exists. The sandbox endpoint and token are reachable only from the hosted Test project and site. Missing or unexpected configuration fails closed; nothing falls back to the sandbox. |

The deciding check is in one place: `supabase/functions/_shared/payment-controls.ts`
(backend) and `onlinePaymentsEnabled` in `src/lib/runtimeConfig.js` (website).
Both are true only on the hosted Test project
`qvkucvcjmojjbphlzlks` at `barber-test.alabdullah-cs.workers.dev`.

Note: the production release bundles every Function folder, so `b-wallet` and
`myfatoorah-subscription` would be deployed to Live, where they answer 404. If
Codex prefers, they can be excluded from the Live bundle instead.

## Stopping new payments versus finishing old ones

A pause (Test only, since Live never takes new payments) is set with Function
secrets. Any value other than empty, `false` or `off` pauses, so a typo fails
closed. Owner decision 4 (3 December 2026): two separate switches plus one
override.

| Secret | Pauses |
|---|---|
| `PAYMENTS_PAUSE_CUSTOMER` | New customer payments: bookings (card, wallet, split, pay-after-approval) and B-Wallet top-ups |
| `PAYMENTS_PAUSE_SUBSCRIPTIONS` | New subscription and extra-place checkouts |
| `PAYMENTS_PAUSE_NEW` | Both (override) |

Checks, reconciliation sweeps and refunds run under every combination. The
website can be built to match with `PAYMENTS_PAUSED=1` (both), `customer` or
`subscriptions` (`ops/cloud-test/assets.mjs`); without that, it follows the
server's `paymentsPaused` replies.

| Paused (refused before anything is held or created) | Never paused |
|---|---|
| B-Wallet top-ups, including resuming an unpaid top-up checkout | `check` of a top-up and the `b-wallet/sweep` reconciliation, which still credit a top-up already paid at MyFatoorah |
| Card-only, wallet-only and split booking payments (`online-start`) | `online-check` of an existing booking payment and its receipt |
| Pay-after-approval requests and approved-booking checkouts | The booking sweep: reconciling pending/expired invoices and MyFatoorah refunds already owed (one request, then manual review on doubt) |
| Subscription and extra-place checkouts (`start`) | Subscription `check` of a pending invoice |
| | Customer cancellations that credit the wallet or refund the card (`wallet-cancel`) |

A retry of something that may already exist is never hidden by the pause: a
booking payment or approved-booking checkout retried with the same capability,
or a top-up retried with the same id, gets the existing attempt back read-only
(for example after a timeout where the invoice was created). Only a brand-new
attempt is refused.

Shop payment policy stands during a pause (owner decision 2). A shop that
allows pay at the shop still books that way. An online-only shop is never
switched to cash: the customer sees "Online payment is temporarily unavailable.
Please try again later." / "الدفع الإلكتروني غير متاح مؤقتاً. يرجى المحاولة لاحقاً."

On the booking-return page, a server-reported pause hides "Resume payment" but
keeps "Check payment status" (regression test in
`src/components/Customer/BookingPaymentReturn.test.jsx`).

Known limits while paused:
- A subscription attempt still in `creating` (checkout never opened) stays
  unresolved until the pause ends, because finishing it would open a new invoice.
- Admin goodwill credits are controlled by the separate Test database flag
  (`accept_new_payments`), not by the pause secrets. They are not payments.
- The website hides "Resume payment" for an existing unpaid checkout; the
  MyFatoorah page itself stays payable until its expiry and is then reconciled.

### Approved bookings awaiting payment (owner decision 3)

Test migration `ops/cloud-test/migrations/20261203090000_customer_payment_pause_hold.sql`
(awaiting Codex review; not applied) with the rolled-back suite
`ops/cloud-test/tests/customer-payment-pause-hold.sql`:

- **Short pause.** A booking's pay-by time does not lapse while customer
  payments are paused. When the pause ends it gets back the time it had left when
  the pause began. Example: 15 minutes left at the start of a 20-minute pause, so
  15 minutes again after it. A booking approved during the pause keeps its own
  full 30 minutes, counted from approval.
- **Maximum hold: 60 minutes per booking**, counted from when its wait in the
  pause began (the pause start, or its approval if later). After that it is
  released, and ending the pause does not extend it. Whatever happens, a slot is
  released one minute before the appointment, and a resumed pay-by time never
  goes past that cutoff.
- **In-flight payment first.** A slot whose checkout is creating, pending or
  finalizing is not released until 10 minutes after its hold. During that time
  the booking sweep reconciles the payment with MyFatoorah.
- **No resurrection.** Released bookings are cancelled/expired and ending a
  pause never touches them.

How the database learns of the pause: while `PAYMENTS_PAUSE_CUSTOMER` or
`PAYMENTS_PAUSE_NEW` is set, `customer-booking` records the pause through the
service-role routine `payments_test_sync_customer_pause(true)` when it starts and
after each booking sweep (a repeat keeps the first start time; a failure is
logged and never blocks a reply). The Function never ends a pause, so an old
copy still reading the secret cannot flip it back and forth. Pause runbook:

1. Set the secret. Then run `select public.payments_test_sync_customer_pause(true);`
   with the service role (the Function also records it, but only when it starts
   or sweeps).
2. To end it, unset the secret, then run
   `select public.payments_test_sync_customer_pause(false);`. The reply shows how
   many bookings got their time back (`resumed`) and any that could not be
   updated (`skipped`, normally 0).

If step 2's database call is forgotten, nothing is held forever: each booking is
still released at its 60-minute maximum, and a booking approved later is held at
most 60 minutes from its approval. Until the call is made, a customer whose
pay-by time passed during the pause cannot pay yet (the checkout says the window
closed), so make the call straight after unsetting the secret.

While paused, `slots` reports `online_payment`, `wallet_payment` and
`approval_payment` as false, so the website offers pay at the shop where the shop
allows it. Refused calls answer `409 PAYMENTS_PAUSED` (booking, subscriptions) or
`403 WALLET_DISABLED` (top-ups), and the website shows a clear message.

## Verified rules carried across unchanged

These come from the Test implementation and its rolled-back SQL suites; this
branch does not change them.

- A top-up is credited once, only after the invoice and its successful payment
  are verified with MyFatoorah (never from the browser return).
- Wallet-only cancellation restores each unexpired credit's original expiry; an
  already expired credit gets the agreed 30-day grace.
- Split cancellation credits the full booking amount to the wallet once, with a
  fresh expiry.
- Card-only cancellation keeps the customer's refund choice. With original-method
  refund, MyFatoorah receives one refund request against the original payment.

The two Test migrations `20261202160000_myfatoorah_wallet` and
`20261202170000_remove_upayments` were applied on hosted Test on 2 December 2026.
The project's migration ledger records them as `20261202173325` and
`20261202173352`, and the source SQL hashes match the release receipt (receipt
SHA-256 `b8b468efc4043eaa765b0ee4fa7855fef989010ca7ac877a6cb9bc69794f52f0`).
Codex should verify those ledger entries against the receipt and must not replay
them under their file names.

## How Codex can verify on Test

Nothing below needs Live access.

1. **Unit and Function tests (no environment).** `npx deno test --frozen
   --allow-env supabase/functions` and `npx vitest run`. The pause and Live cases
   are in `_shared/payment-controls_test.ts`, `b-wallet/handler_test.ts`,
   `customer-booking/{handler,myfatoorah}_test.ts`,
   `myfatoorah-subscription/handler_test.ts`, `src/lib/runtimeConfig*.test.js`,
   `src/pages/CustomerAccount.test.jsx` and `src/pages/CustomerBooking.test.jsx`.
2. **Deploy to Test unchanged.** With `PAYMENTS_PAUSE_NEW` unset, the sandbox
   behaves exactly as before: run the strict release check
   (`npm run test:release:cloud`) and the existing wallet/booking SQL suites.
3. **Pay at the shop.** Book a synthetic shop that allows pay at the shop: the
   booking completes with no payment step.
4. **Pause hold migration.** After review, apply
   `20261203090000_customer_payment_pause_hold.sql` and run
   `ops/cloud-test/tests/customer-payment-pause-hold.sql` (rolled back).
5. **Pause window (optional, short, reversible).** This does pause new sandbox
   payments while it runs, so agree a window first. Try each switch in turn:
   `PAYMENTS_PAUSE_CUSTOMER`, then `PAYMENTS_PAUSE_SUBSCRIPTIONS`, then
   `PAYMENTS_PAUSE_NEW`, and confirm:
   - `slots` for an enrolled shop reports no online, wallet or approval payment;
   - `online-start` answers 409 `PAYMENTS_PAUSED` and creates no attempt;
   - B-Wallet `start` answers 403 `WALLET_DISABLED` and creates no top-up;
   - subscription `start` answers 409 `PAYMENTS_PAUSED`;
   - an existing pending top-up or booking payment still resolves through `check`
     and the sweep, and a cancelled paid booking still gets its one refund;
   - pay at the shop still books, and an online-only shop shows the paused message;
   - with only one switch set, the other kind of payment still starts;
   - `select paused_since from payments_test.customer_pause` is set while
     customer payments are paused and cleared afterwards.
   Then unset the secret and repeat step 2's quick checks.
6. **Live-like website without touching Test.** The Live website rules are
   covered by the unit tests in step 1 (production config: Soon row, no payment
   options). A deployed Live check belongs to the owner-approved Live release.

## Rollback

- Website and Functions: redeploy the previous artifacts. No customer write is
  lost, because this change adds no production data.
- Test pause: unset the pause secrets (and rebuild the website without
  `PAYMENTS_PAUSED`), then run `select public.payments_test_sync_customer_pause(false)`.
  Pending attempts are untouched by the pause.
- Pause-hold migration: restore the previous `private.b_wallet_expire_approvals`
  body and drop `payments_test.customer_pause`, `payments_test.awaiting_release_due`,
  `payments_test.sync_customer_pause` and its public wrapper. No data moves.
- No SQL to undo on Live.

## Release plan (short)

1. Codex reviews this draft PR.
2. Codex deploys the branch to hosted Test; Claude runs the strict release check.
3. Codex applies the pause-hold migration on Test; optional pause window (steps 4 and 5).
4. Owner approves the merge to `main`. Because `main` releases to Live
   automatically, that approval is also the Live deployment approval for this
   payments-off code.
5. Codex verifies on Live, with owner-approved access, that the account shows
   B-Wallet — Soon, checkout is pay-at-shop only and `b-wallet` /
   `myfatoorah-subscription` answer 404.

Activation is a later, separate release and needs, in order: a reviewed
production database release for the wallet and payment objects; a Live
MyFatoorah configuration path (Live API and key, never the sandbox); MyFatoorah
merchant approval; and an owner-approved small real payment and refund.

## Owner decisions (agreed 3 December 2026, relayed by Codex)

1. **Production database for payments.** Prepare the production design now as a
   separate reviewable change, rehearsed with synthetic data only. Install and
   activate it later, after MyFatoorah merchant approval. Not part of this PR.
2. **During a pause each shop's payment policy stands.** Online-only shops show
   the "temporarily unavailable, try again later" message and are never switched
   to cash. Done in this PR.
3. **Approved bookings awaiting payment keep their remaining time** across a
   short pause, capped at the appointment, with a 60-minute maximum hold; an
   in-flight payment is reconciled first; a released slot is never resurrected.
   Done in this PR (Test migration awaiting review).
4. **Separate switches** for customer payments and subscription payments, plus
   one override. Done in this PR.
