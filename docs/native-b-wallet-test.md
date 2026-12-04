# B-Wallet native Test contract

This contract is for Barber++ Test only. Its Supabase project is
`qvkucvcjmojjbphlzlks`. The app uses its existing approved Test API transport
and gate. The gated website proxy forwards the explicit marker for these two
functions. Ordinary web requests continue to receive the website marker.
Requests to `customer-booking` and `b-wallet` opt in with
`X-Barber-Native-Wallet: 2` (builds with MyFatoorah checkout and the payment
method list, from 4 December 2026). Value `1` is kept for earlier installed Test
builds: they get pay at the shop for bookings, no method list, and MyFatoorah's
own page for top-ups. This is a compatibility marker. It does not replace
the gate or the current customer's Supabase access token. Do not send the
website marker, Test or Auth headers, or app credentials to the payment browser.

## Prices and payment choices

Money is integer KWD fils. Use integer or losslessly parsed decimal strings for
the returned fils and localized KWD with three decimal places for display.

`POST customer-booking` uses the existing booking selection shape
`{branchId, barberId, serviceIds, date}`, with the existing package fields when
applicable. `action: "slots"` returns the ordinary slot quote plus
`pay_at_shop`, `online_payment`, `wallet_payment`, and
`confirmation_required`. Pay at the shop uses the existing `book` action over
the same opted-in transport. A shop change can return
`SHOP_PAYMENT_CHANGED`, which requires reloading the available options.

Online payments in this first native version require a customer account.
If cash is available, guests can still use it. For online-only shops the guest
must sign in. Keep the selection during sign-in. A signed-in customer can choose
a valid B-Wallet amount and pay the rest through MyFatoorah (the only gateway
since 2 December 2026). Shop managers control the
type of payment and barbers control whether approval is required.

## Payment method list (4 December 2026)

The apps show the same "Select payment method" list as the website: one
full-width selectable row per option (radio, logo, name, currency), the chosen
row highlighted in Barber++ gold, in this order: Pay at the shop (only when
`pay_at_shop` is true), each listed MyFatoorah method, then B-Wallet and
B-Wallet plus card when eligible. The button reads **Pay now** for an online
row and **Confirm booking** for Pay at the shop.

Build the list once per app as one reusable component and use it for booking
checkout, pay-after-approval and B-Wallet top-up, so options, order and look
stay the same everywhere. (Subscriptions are a manager website feature and are
not in the customer apps.)

- `customer-booking` action `online-payment-methods` (marker `2`, no
  body fields) returns `{methods:[{code,currency,logo}]}`. `code` is one of
  `KNET`, `CARD`, `APPLE_PAY`, `GOOGLE_PAY`; `logo` is a small
  `data:image/...;base64` string or null (show the method name then). The list
  is empty while new payments are paused. Ignore unknown codes; keep the
  server's order. `b-wallet` action `methods` returns the same list for top-ups.
- Hide `GOOGLE_PAY` on iOS and `APPLE_PAY` on Android. Show Apple Pay on iOS
  only when the device can pay with Apple Pay and the checkout browser used
  supports it (see the device notes in the native handoff).
- Send the chosen code as `paymentMethod` on `online-start`,
  `online-approval-checkout` and top-up `start`. A malformed value returns
  400 `PAYMENT_METHOD_INVALID` (`WALLET_INVALID` for top-ups). A method not
  enabled right now falls back to MyFatoorah's own choice page; never block on
  the list. Omit the field to use MyFatoorah's own page, as older apps do.
  With marker `1` the field is ignored on top-ups and refused nowhere.
- An empty list never enables online payment by itself (it is empty during a
  pause). Only when slots say `online_payment` is true and `payments_paused` is
  absent (for top-ups: `acceptsNew` is true) and the list request failed or came
  back empty, show one row "Pay online" that starts without `paymentMethod`.
- The method only applies when the request creates the invoice. A retry with
  the same booking `capability` (or top-up `id`) keeps the original invoice and
  method, so the customer cannot switch method on that attempt until it ends.
  That is why hiding Apple Pay or Google Pay where they cannot work matters: the
  server cannot tell which browser the app will use.

## Booking routes

Use the existing signed `account-proof` and selection validation. Build the
normal booking payload with date, Kuwait local time, expected duration and
price, the policy quote, language, and the verified proof.

| State or action | Test request |
| --- | --- |
| Auto-confirm on and pay online | `customer-booking` action `online-start`, the booking payload, a client-generated UUID `capability`, and integer `walletFils`. Send `0` for gateway-only. |
| Auto-confirm off and pay online | `online-request-approval` with the normal signed booking payload. Returns `attempt.state = approval_requested`. No payment or debit occurs until approval. |
| Approved, awaiting payment | `online-approval-checkout` with `{bookingId, capability, walletFils, language}`. The server validates ownership and the current payment deadline. |
| Check a payment, including a browser return | `online-check` with the same `capability` and the current account Bearer token. |
| Open appointment details | Supabase RPC `b_wallet_booking` with `{p_action:"view",p_id:bookingId,p_data:{}}`. Returns `state`, nullable `payBy`, `totalFils` as a decimal string, and nullable `refundState`, `refundChoice`, and `refundToWallet` for an owned appointment. |
| Cancel a paid booking | `customer-auth` action `wallet-cancel` with `{bookingId, expectedDate, expectedTime, destination}`. Send the booked date (`YYYY-MM-DD`), Kuwait time (`HH:MM`), and `wallet` or `gateway`. The server enforces the shop cutoff. Refresh the booking after `BOOKING_CHANGED`, `BOOKING_CUTOFF_PASSED`, or `BOOKING_NOT_MANAGEABLE`. |

Keep the UUID capability and pending action in secure, account-scoped storage
before opening checkout. On retry, reuse the same payload and capability. A
signed-in owner remains required for lookup. Scope pending tracking to backend
and account, and clear it on sign-out. Do not act on history owned by another
account. Never copy the capability into a URL or log.

If a manual approval request is interrupted, send `recover-booking` with the
original `verification` proof and current Bearer token for the same account.
The proof binds the booking ID, and recovery remains available for 24 hours
after proof expiry. If `found` is true, use the receipt ID to look up payment
state through `b_wallet_booking`. If `found` is false, the original request
may still be in flight. While the proof and its original session are valid,
retry with the exact original proof and booking payload. If abandoning the
attempt, or if the proof or original session expired, call `resolve-booking`
with the original proof and account. Start a new attempt only after the server
reports `found: false, closed: true` or the original booking is known to be
terminal. This recovery applies to manual approval before the payment attempt.

Once `online-start` or `online-approval-checkout` begins, use `online-check`
with the original capability. A null attempt is only a point-in-time result.
Retry the original request unchanged while its original proof and session
remain valid where required. Retain uncertain attempts through browser cancel,
network errors and session refresh. Discard a first request only after a
verified pre-payment rejection. An attempt in `review` needs reconciliation
before starting another payment. Call `resolve-booking` only for unpaid booking
submission recovery. It can close a booking ID while a provider payment for
that ID is still pending, diverting the payment into a refund or review.

Booking payment attempts include `id`, `state`, `totalFils`,
`externalFils`, `holdUntil`, `checkoutUrl`, `refundState` and
`accountSaved`. Handle `creating`, `pending`, `paid`, `failed`,
`expired`, and `review`; handle a pending retryable failure without creating
a duplicate. Use the verified paid result and receipt, rather than a browser
success page, to confirm. Approved appointments can await payment for up to
30 minutes, capped before the appointment. The online check enforces the actual
hold and the server can release an unpaid slot or refund a late capture.

## Wallet

- Test Supabase RPC `b_wallet` uses `{p_action:"status"|"summary",p_data:{}}`.
  For more history send the returned `nextBefore` as `p_data.before`.
- `POST b-wallet` with the opt-in marker and current account token uses
  `{action:"start",id:<new UUID>,amountFils:<1000..100000>,language:"en"|"ar"}`,
  `{action:"check",id}`, or `{action:"latest"}`. Reuse the UUID when a
  request is interrupted, including when the outcome is uncertain.
- Top-up states are `creating`, `pending`, `credited`, `failed`, and
  `review`. Credit the visual balance only after fetching the server summary.
- When `linkExpired` is true, the checkout link is unavailable while the
  top-up is unresolved. Keep the same ID and use `check`. Show that the
  payment outcome is being verified and keep new top-ups disabled until the
  original outcome is confirmed. A missing link alone does not mean failure.
- Wallet-only and split refunds, and gateway-only refund destination selection,
  use the existing website rules. `refundChoice: true` means a paid gateway-only
  booking can offer a destination choice. `refundToWallet: true` means a paid
  wallet-only or split booking refunds to the wallet. These fields describe
  refund routing. The server determines cancellation eligibility. A provider
  refund can remain pending.

## Return link and device checks

Open only an HTTPS checkout returned by the Test server, on exactly
`https://demo.myfatoorah.com` (the MyFatoorah sandbox; the server already refuses
any other origin). UPayments was removed on 2 December 2026.
Let the external browser follow provider-controlled navigation, including KNET
and Mastercard 3-D Secure. The provider returns to the public Test
`https://barber-open-test.alabdullah-cs.workers.dev/payments/provider-return`.
That endpoint discards query data and issues a fixed redirect to the canonical
verified app link `https://barber-open-test.alabdullah-cs.workers.dev/payments/return`.
The app claims only the canonical path with no query or fragment. The link
contains no payment ID, credential, outcome, or account information.

On app link, foreground, or cold start, recheck the pending attempt through the
authenticated Test API. Also support manual checking if the OS leaves the user
in the browser. The fallback offers **Open Barber++ Test app**, which opens a
neutral page on the separate Test website origin. Its **Open the Test app**
link gives the OS an explicit cross-origin tap to open the canonical app link.
No browser cookies are required for native verification.
Production clients and Test clients without the opt-in retain their existing
checkout behavior.

Use Test Fahaheel — Classic Cuts 01. Omar — Fahaheel 01 has been used for manual
approval with Classic haircut (KD 5.000). Set the Test shop mode deliberately for
each scenario and restore it after testing. Use only MyFatoorah's published
sandbox test cards. Verify available payment options, a cancelled browser checkout,
payment after approval, a cold-start return, exact final booking state,
wallet/split debits, and no duplicate submission on iOS and Android.
