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
with the rolled-back suite `ops/cloud-test/tests/customer-payment-pause-hold.sql`.
Applied to hosted Test only (Codex receipt, 3 December 2026): the suite passed in a
rolled-back transaction, then the migration was applied once as
`customer_payment_pause_hold` with hosted ledger version `20261203083258` (the
source filename is not the ledger version), taking the ledger from 260 to 261, and
its SQL hash matched the reviewed file. Not applied to production; Live payments
remain disabled.

- **Short pause.** A booking's pay-by time does not lapse while customer
  payments are paused. When the pause ends it gets back the time it had left when
  its wait began, counted from the end of the pause. Example: 15 minutes left at
  the start of a 20-minute pause, so 15 minutes again after it. A booking
  approved during the pause keeps its own full 30 minutes.
- **Maximum hold: 60 minutes per booking** (accepted by the owner, 3 December 2026), counted
  from when its wait in the pause began (the pause start, or its approval if
  later). After that the unpaid booking is released and ending the pause does
  not extend it. A slot is always released one minute before the appointment
  unless money is unresolved (next point), and a restored pay-by time never goes
  past that cutoff.
- **Money first, paused or not.** If the booking's checkout may have reached
  MyFatoorah (an attempt being created, pending, finalizing, or locally expired
  with an invoice), the timer never releases it. Only MyFatoorah decides: the
  booking sweep either captures a verified payment, which now confirms the
  booking while the database is still holding it (even after the checkout hold
  or pay-by time passed), or records a provider-closed invoice as failed, which
  releases it. Local expiry is never treated as proof that nothing was paid.
- **Still undecided at the appointment cutoff, or two hours after the checkout
  hold** (the sweep asks every minute, so MyFatoorah is not answering or does not
  know the invoice): the slot is released and the booking is listed in
  `payments_test.payment_release_review` for manual follow-up. A
  payment that arrives later goes to the existing review and one-refund path; it
  never confirms the released booking.
- **No resurrection.** Released bookings are cancelled/expired and ending a
  pause never touches them.
- **Admin can free a slot early** (owner, 3 December 2026). On the Test Admin
  wallet page, Admin and Super Admin (MFA session) see approved bookings waiting
  for payment and can free one with a reason (3 to 240 characters). This cancels
  the booking like an expiry. It is refused while a payment may still be coming
  through (`WALLET_PAYMENT_UNRESOLVED`), takes the same per-booking lock as a
  payment capture, is idempotent per request id, and every release is recorded
  in `payments_test.hold_release_audit` (who, booking, reason, time, the payment
  state and pay-by time it replaced, whether a pause was on). Refused tries are
  recorded in `payments_test.hold_release_refusals`. Neither table is tied to
  the booking row, so the records outlive it. The customer sees the booking as
  expired, the same as a timed-out payment window. An invoice request that was
  sent but never answered counts as possibly paid at any age: Admin can never
free it, and the timer releases it two hours after the hold with a review entry.
- **Known limit (existing rule).** An approved booking has one checkout. If the
  customer opened it and MyFatoorah closes the invoice unpaid, the booking is
  released, pause or not.

Recording the pause. One row holds the current pause. The operator is the only
one who ends it. `customer-booking` also reports a start when it boots and after
each booking sweep while `PAYMENTS_PAUSE_CUSTOMER` or `PAYMENTS_PAUSE_NEW` is
set, sending its boot time. The database ignores a start report from a copy that
booted before the last end plus five minutes (a boot time ahead of the database
clock counts as now), so an old copy still reading the paused secret cannot
restart an ended pause. A failed report is logged and never
blocks a reply.

Ending is recoverable. Every booking to restore is first queued with the pause
start, the moment the pause ended and the time it had left, then restored one by
one as end time plus time left. If a new pause starts while a booking is still
queued, ending that pause carries over what it had left when the new pause
began (for example 8 minutes left, the second pause starts a minute after the
first ended, so 7 minutes after the second). Between pauses, a booking whose restore keeps failing
still ends at its own restored pay-by time. The 60-minute maximum limits how
long a booking is held during a pause; after the pause it gets back its own
remaining time (at most its original 30 minutes), so the longest total is about
90 minutes from when its wait began, never past the appointment cutoff. A booking that
cannot be updated stays queued, keeps being held under its own 60-minute
maximum, and is restored by the next end call (a new pause start also retries
the queue first). A restored booking leaves the
queue, so a retry never extends it twice.

Pause runbook:

1. Set the secret, then run `select public.payments_test_sync_customer_pause(true);`
   with the service role.
2. To end it, unset the secret, then run
   `select public.payments_test_sync_customer_pause(false);`. The reply gives
   `restored`, `failed` and `outstanding`. If `outstanding` is above 0, run it
   again; each run retries only the bookings still queued.
3. Check `select * from payments_test.payment_release_review` for any booking
   released at its cutoff while MyFatoorah had not answered.

If step 2 is forgotten, nothing is held forever: each booking is released at
its 60-minute maximum (money-first holds excepted), and a booking approved later
is held at most 60 minutes from its approval.

The website follows the server without a rebuild. The wallet page reads
`acceptsNew` from every top-up reply and checks again every minute while paused.
The approved-booking page reads `held` (past pay-by and held because of a pause,
a queued restore or an undecided payment), `checkingPayment` and
`paymentsPaused` from the booking view, checks every 30 seconds while waiting,
and looks again when the pay-by time arrives. A `PAYMENTS_PAUSED` refusal from
the payment service is trusted over the view for two minutes. Pay now stays
available before the pay-by time so a customer can go back to an open checkout. A booking past
its pay-by time that the database still holds is shown as paused or "confirming
a payment", not as expired, and Pay now is hidden during any server pause.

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
4. **Pause hold migration.** Done on hosted Test, 3 December 2026 (see above). For
   any future environment: after review, run the rolled-back suite
   `ops/cloud-test/tests/customer-payment-pause-hold.sql` against the migration
   in one transaction first, then apply
   `20261203090000_customer_payment_pause_hold.sql`.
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
- Pause-hold migration: end any pause first (step 2 of the runbook) so no
  booking is left queued. Then restore the previous bodies of
  `private.b_wallet_expire_approvals`, `payments_test.booking_with_wallet` and
  `b_wallet_api.booking`, and drop the public wrapper, `payments_test.sync_customer_pause`,
  the helper functions and the three new tables (export
  `payment_release_review` first if it has rows).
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

## Open items before Live activation

- **Booking invoice with an unusable checkout link (pre-existing, found by Codex
  in the PR 212 review, 4 December 2026).** In `customer-booking`, if MyFatoorah
  creates the invoice but its `PaymentURL` fails the checkout-address check, the
  attempt stays claimed without its invoice number attached, so reconciliation
  cannot look it up. No double charge follows (the customer never receives the
  link), but the slot waits for the hold to expire and the provider invoice is
  left unlinked. Fix before activation: attach the invoice number before
  validating the link, then mark the attempt failed or uncertain. Not fixed yet.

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
