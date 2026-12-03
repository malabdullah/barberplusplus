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

A pause (Test only, since Live never takes new payments) is set with the Function
secret `PAYMENTS_PAUSE_NEW` and, optionally, a website built with
`PAYMENTS_PAUSED=1` (`ops/cloud-test/assets.mjs`). Any value other than empty,
`false` or `off` pauses, so a typo fails closed.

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

Known limits while paused (see owner decisions):
- A subscription attempt still in `creating` (checkout never opened) stays
  unresolved until the pause ends, because finishing it would open a new invoice.
- Online-only shops get the existing "shop changed its payment methods" message,
  not the paused message.
- Admin goodwill credits are controlled by the separate Test database flag
  (`accept_new_payments`), not by `PAYMENTS_PAUSE_NEW`. They are not payments.
- The website hides "Resume payment" for an existing unpaid checkout; the
  MyFatoorah page itself stays payable until its expiry and is then reconciled.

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

The two newest Test migrations (`20261202160000_myfatoorah_wallet`,
`20261202170000_remove_upayments`) are still awaiting Codex's review and are not
applied on Test as of this note.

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
4. **Pause window (optional, short, reversible).** This does pause new sandbox
   payments while it runs, so agree a window first. Set `PAYMENTS_PAUSE_NEW=true`
   on the Test project and confirm:
   - `slots` for an enrolled shop reports no online, wallet or approval payment;
   - `online-start` answers 409 `PAYMENTS_PAUSED` and creates no attempt;
   - B-Wallet `start` answers 403 `WALLET_DISABLED` and creates no top-up;
   - subscription `start` answers 409 `PAYMENTS_PAUSED`;
   - an existing pending top-up or booking payment still resolves through `check`
     and the sweep, and a cancelled paid booking still gets its one refund;
   - pay at the shop still books.
   Then unset the secret and repeat step 2's quick checks.
5. **Live-like website without touching Test.** The Live website rules are
   covered by the unit tests in step 1 (production config: Soon row, no payment
   options). A deployed Live check belongs to the owner-approved Live release.

## Rollback

- Website and Functions: redeploy the previous artifacts. No customer write is
  lost, because this change adds no production data.
- Test pause: unset `PAYMENTS_PAUSE_NEW` (and rebuild the website without
  `PAYMENTS_PAUSED`). Pending attempts are untouched by the pause.
- No SQL to undo on Live.

## Release plan (short)

1. Codex reviews this draft PR.
2. Codex deploys the branch to hosted Test; Claude runs the strict release check.
3. Optional Test pause window (step 4 above).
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

## Owner decisions

1. **Production database for payments.** Build the reviewed production version
   of the wallet and payment tables now, or after MyFatoorah approves the merchant
   account? Nothing can be switched on Live without it.
2. **Online-only shops during a pause.** Today they cannot take online bookings
   while paused (customers are told online payment is unavailable). Alternative:
   let them accept pay at the shop until the pause ends.
3. **Approved bookings awaiting payment when a pause starts.** They cannot pay
   during the pause and lapse at their pay-by time. Alternative: extend their
   pay-by time when the pause ends.
4. **Subscriptions in the same pause.** Currently one switch also stops new
   subscription checkouts. Alternative: a separate switch.
