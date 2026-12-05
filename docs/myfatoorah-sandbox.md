# MyFatoorah sandbox

Dedicated branch: `codex/myfatoorah-sandbox`. Hosted Test only:
`https://barber-test.alabdullah-cs.workers.dev`, Supabase `qvkucvcjmojjbphlzlks`.
The branch preserves the existing B-Wallet/UPayments Test baseline. It does not
select a production provider or change either native app.

## Implemented scope

Allowlisted synthetic managers see **MyFatoorah checkout** in **Billing &
Subscription**. They can buy a monthly/yearly subscription or additional places
within an active term, using MyFatoorah's hosted KNET or card checkout. Pricing,
proration, discount validation, billing invoices and capacity use the existing
Barber++ financial rules. The pilot discount `MYFTEST50` reduces one monthly
subscription payment by 50% and is restricted to the dedicated fixtures.
Mid-term, before offering a paid review, the page asks the existing read-only
billing `capacity-quote` action whether the plan already covers the wanted
number of places (the price does not rise, or billing is not enforced). If so it
says no purchase is needed, links to Manage barbers and offers no Review, since
the server would refuse that quote (`MYFATOORAH_CAPACITY_UNAVAILABLE`). If that
check cannot be read within 8 seconds, Review stays and the server decides.
When billing is not enforced the check says the places are allowed but still
priced; the page then shows "additional places are unavailable" instead of
"no purchase needed". Known limits, unchanged: within 2 minutes of the period
end Review is still offered and refused; and a business with more active
barbers than paid places at the same price only raises its paid places when a
barber is next added, not from this page.

The integration also supports website booking payments at the allowlisted
MyFatoorah Test shop: hosted KNET/card checkout, automatic confirmation after
verified payment, and payment after staff approval. B-Wallet funding/split
payments, MyFatoorah refunds, webhook configuration and production activation
remain separate work. Their existing UPayments Test flows
remain available on the preserved baseline. No MyFatoorah recurring charge is
enabled by a saved renewal preference.

## Payment integrity

- Only `https://apitest.myfatoorah.com/v3/` is used. Hosted checkout destinations
  must have the exact `https://demo.myfatoorah.com` origin and no URL credentials.
- Server-priced, manager-bound quotes and request IDs prevent amount edits and
  duplicate starts. Each attempt has a durable creation claim and provider
  idempotency key. An uncertain creation is held rather than blindly retried.
- MyFatoorah attempts and quotes live in the separate `myfatoorah_test` schema.
  UPayments attempts are never reinterpreted as MyFatoorah payments.
- A browser return is only a hint. The server fetches the payment and verifies
  invoice ID, external identifier, KWD amount, successful transaction and paid
  invoice before fulfilling anything. Repeated checks create no extra receipt.
- **Check payment** can recover via the stored invoice when the return URL is
  lost. Failed card attempts stay pending for retry on the same invoice. A
  verified terminal invoice may release the pending attempt.
- Raw provider/card data and secret keys never reach the browser or billing
  tables. The frontend receives only the safe attempt projection.
- RLS, live manager/session checks, explicit fixture ownership and the private
  Test gateway are required. Only the service-only provider RPC can fulfil a
  payment. Non-allowlisted businesses cannot start checkouts.

## Deployment

The secret `MYFATOORAH_SANDBOX_TOKEN` is installed only in hosted Test. Its
canonical local reference is in the ignored coordination credentials directory.
The approved sandbox key expires on 24 December 2026. Do not commit or print it.

Apply only `ops/cloud-test/migrations/*_myfatoorah_*.sql` to Test. Keep the source
filenames aligned with the versions returned by the migration tool. Deploy
`myfatoorah-subscription` with the Supabase connector, its `handler.ts` and shared
`test-boundary.ts`. JWT gateway validation is disabled because the function body
independently authenticates the private gateway and manager JWT/session.

**Do not run Supabase remote commands from the repository's local configuration.**
Its `[edge_runtime.secrets]` contains local defaults; the CLI can import those
over hosted settings even during a secrets/deploy command. Use the connector,
or an isolated remote work directory with no local secret defaults and an
explicit Test project reference. Verify `APP_ENV=cloud-test`, the hosted
`APP_URL`, and the gateway after any secret change.

Build with `npm run build:cloud-test` and deploy the existing Test Worker via
`wrangler deploy --config wrangler.cloud-test.jsonc`. Preserve the current Test
baseline, Worker secrets, access gate, private inbox and native Test gateway.
Do not deploy this branch or these provider migrations to production.

## Verification

- `npm run check` and `npm run test:cloud-gateway`.
- `ops/cloud-test/tests/myfatoorah-subscription.sql` creates disposable fixtures
  inside a rollback transaction. Its 31 scenario groups include the original 16
  pricing/ownership/fulfilment/privilege assertions and expanded UPayments parity
  checks. It does not reset the owner's subscription or payment history.
- `ops/cloud-test/tests/myfatoorah-booking-matrix.sql` adds 17 disposable,
  rollback-only booking scenarios. Run the existing `myfatoorah-booking.sql`
  and `myfatoorah-booking-approval.sql` suites alongside it.
- Handler tests cover sandbox origin pinning, exact KWD, idempotent creation,
  foreign evidence rejection, successful capture, declined retry, return-loss
  recovery, cancellation, transport failures and verified terminal invoices.
  Pending invoices with `CANCELED` transactions remain retryable. They must not
  be treated as paid or as terminal merely because the customer cancelled KNET.
- Hosted browser: discounted KNET subscription, card/3-D Secure extra place,
  declined 3-D Secure without activation, PDF download, mobile, English/Arabic,
  light/dark. Private test references/results stay under `.cloud-test/`.

The [verification report](myfatoorah-sandbox-verification.md#upayments-scenario-parity--25-november-2026)
separates actual sandbox journeys, SQL contract tests, mocked provider checks and
unimplemented refund/webhook/wallet scenarios. A passing guard is not evidence
that the corresponding MyFatoorah payment feature exists.

Official references: [Hosted payment page](https://docs.myfatoorah.com/docs/v3-hosted-payment-page),
[Create payment](https://docs.myfatoorah.com/reference/create-payment),
[Payment details](https://docs.myfatoorah.com/reference/get-payment-details),
[Invoice details](https://docs.myfatoorah.com/reference/get-invoice-by-invoiceid),
[Idempotency](https://docs.myfatoorah.com/docs/idempotency),
[Test cards](https://docs.myfatoorah.com/docs/test-cards).


## Website booking pilot — 25 November 2026

The owner's **MyFatoorah Sandbox — card** shop is enabled for website booking
payments, with Jassim Mohammad, Beard Trim and Haircut. Its manager can choose
pay at shop, online, or both using the existing Test payment settings. It is
currently published, with both methods and Jassim's auto-confirmation enabled.

The server chooses the gateway by the private shop allowlist; a customer cannot
switch another shop's provider. Only the authenticated Test website uses the
MyFatoorah adapter. Native and legacy clients keep the previous adapter.

The existing Test booking-attempt table is shared so every booking writer honors
the same reservation locks. Each attempt has an explicit provider; MyFatoorah
invoice IDs and creation claims are stored separately in the closed
`myfatoorah_test` schema. UPayments cannot capture, inquire or refund those
attempts. Settlement receipts have a MyFatoorah-specific source reference.

The customer selects KNET or card on the hosted MyFatoorah invoice. No customer
contact or card details are included in the provider create call. A browser
return cannot confirm anything; the stored invoice and successful transaction
are fetched server-side and checked against the exact KWD amount, identifiers,
paid invoice and successful transaction. Duplicate checks preserve one booking
and one receipt. Declined cards can retry the same invoice within the hold.
Uncertain creation never blindly issues another invoice. Check payment status
can recover without the provider return query. The existing authenticated Test
sweep also performs bounded MyFatoorah inquiries; it never posts a second create
or sends MyFatoorah refunds to UPayments.

Unfulfilled/late paid captures and cancelled paid MyFatoorah bookings are flagged
for refund review. Automatic MyFatoorah refunds are not implemented by this
booking-payment pilot. Do not describe this as a complete production payment
integration or release it to production.

Apply the two `*_myfatoorah_booking_*.sql` migrations only to hosted Test.
`ops/cloud-test/tests/myfatoorah-booking.sql` and
`myfatoorah-booking-approval.sql` run transactionally and roll back their fixtures.
The allowlist and synthetic settlement configuration are separately prepared
Test data, not hardcoded into those migrations.


## Choosing the payment method on Barber++ — 4 December 2026

Owner request, 4 December 2026: the customer picks the payment method on the
Barber++ website, then goes straight to that method at MyFatoorah.

- `_shared/myfatoorah-methods.ts` reads `GET /v3/payment-methods` with the
  sandbox token (cached 10 minutes per running copy; a failure is cached for 30
  seconds). Only methods enabled on the account **and** on Barber++'s reviewed
  list are offered: `KNET`, `CARD`, `APPLE_PAY`, `GOOGLE_PAY` (provider
  `ApiName` values `KNET`, `CARD`, `APPLEPAY`, `GOOGLEPAY`), KWD only.
- `customer-booking` action `online-payment-methods` (Test website only) and
  `b-wallet` action `methods` (signed-in, gated) return the list; both return
  an empty list while new customer payments are paused.
- `online-start`, `online-approval-checkout` and top-up `start` accept an
  optional `paymentMethod`. A malformed value is refused (400). A method that is
  not enabled right now, or an unreadable list, falls back to the previous
  hosted page (`DisplayPaymentMethods: knet, card`), so the list can never block
  a payment. An enabled choice is sent as `PaymentMethod` on create.
- The choice applies only when that request creates the invoice. Resuming an
  attempt keeps its existing invoice and method; no second invoice is created.
- Apple Pay is shown only where the browser reports `ApplePaySession`
  support. Native app requests never send a method and are unchanged.
  Subscription checkout: see "Subscription checkout uses the same list" below.
- Amounts, idempotency keys, server-side verification, refunds and the sweep are
  unchanged. No database change.

Design update, 4 December 2026 (owner's mock-up): the picker is a "Select
payment method" card with one full-width row per method (radio, logo, name,
currency) and the selected row highlighted; the button reads "Pay now". The
server inlines each method's MyFatoorah logo as a small `data:` image (only
`https://*.myfatoorah.com`, PNG/JPEG/WebP/GIF/SVG, at most 24 KB, no token sent),
so the Test Worker's image policy is unchanged; a missing logo shows a text badge.

Hosted Test result (Codex check, 4 December 2026; Worker `e12df84a`,
`customer-booking` v62, `b-wallet` v13): pay at the shop, KNET, card, an
expired card, and a B-Wallet plus card split each produced one booking and one
receipt. Not covered: Apple Pay, Google Pay, refunds from these flows, and the
native apps. The code reached `main` in PR 209 (4 December 2026); Live payments
stay off and every Live payment Function returns 404.

One payment list, 4 December 2026 (owner request via Codex 032): booking review
shows a single "Select payment method" group: Pay at the shop (only where the
shop accepts it), each enabled provider method, and eligible B-Wallet and split
rows. Pay at the shop keeps Confirm booking and never creates an invoice; a
provider row uses Pay now. A split shows the remainder and its own provider
choice. While the list loads, a loading line replaces the rows and Pay now waits;
if it cannot load, one clearly labelled fallback row sends the customer to
MyFatoorah's own page. The pay-after-approval page uses the same list.

## Subscription checkout uses the same list — 4 December 2026

Owner request, 4 December 2026: manager subscription and extra-place checkout
uses the same "Select payment method" card as customer booking, with the same
rows and logos, offering only the methods enabled on the MyFatoorah account.

- One shared component: `src/components/Payments/PaymentMethodPicker.jsx`
  (moved from `components/Customer`) holds the rows, logos, loading line and
  "can't load" fallback. Customer booking, pay-after-approval, B-Wallet top-up
  and manager subscriptions all use it; the booking and pay-after-approval
  pages share its `ProviderOptions` piece instead of repeating the
  loading/rows/fallback logic. Behaviour of the customer pages is unchanged,
  except that the pay-after-approval split section now also shows the loading
  line while the list loads, as booking already did.
- `myfatoorah-subscription` adds a `methods` action. It first runs the same
  database `read` check as the page (signed-in manager allowed to check out for
  that business) and returns `{ methods, known }`. `known: true` means
  MyFatoorah's list was read (even an empty one); `known: false` means the
  lookup failed. Anyone else, and everyone while subscription payments are
  paused, gets an empty known list (with `paymentsPaused: true` while paused,
  so the page shows the paused message). A website reply without `known`
  (an older Function) counts as read when it lists at least one method.
- A subscription always pays with a named method. A read list that offers
  nothing usable on this device (empty, or Apple Pay alone on a browser
  without Apple Pay) shows "No payment method is available on this device
  right now." and "Review total" stays disabled (while paused, the paused
  message is shown instead). Only a failed lookup offers KNET and card
  (assumed enabled on every account; if one is not, MyFatoorah refuses the
  invoice and nothing is charged). Until the list loads "Review total" waits.
  A refused method shows "This payment method is not available right now.
  Choose another one." and creates nothing. Customer pages keep their own
  rule: an empty or unreadable list sends the customer to MyFatoorah's choice
  page, as before.
- Start sends the method the quote bound, so it can never differ from the
  quote (the database also refuses a mismatch).
- The quote binds the method, as before. `quote` refuses a malformed method
  (400) and a method it may not use (`MYFATOORAH_METHOD_DISABLED`, 409): when
  the list was read, any method not on it (so an empty list allows nothing);
  when the lookup failed, anything but KNET and card. An omitted or null
  method is checked as KNET, the database's default, so it cannot reach a
  disabled method by leaving the field out. Codex review, 4 December 2026
  (mailbox 037), found the earlier version allowed all four codes for both an
  empty and a failed list and skipped the check for an omitted method.
  The same rule runs again in `start`, right after the Function claims a new
  attempt's single invoice creation and before any MyFatoorah request, because
  a start can carry a quote the Function never issued (for example one built in
  the browser or quoted straight through the database). A refused method closes
  that attempt as failed (`create-rejected`, nothing was sent to MyFatoorah)
  and returns `MYFATOORAH_METHOD_DISABLED`. An attempt whose creation was
  already claimed, a pending attempt, a resume or a reconciliation is never
  re-checked, so nothing already created is hidden or duplicated. A method switched off on the MyFatoorah
  account within the 10-minute list cache can still reach MyFatoorah, which
  refuses it; no charge results. Changing method clears the quote, so a new
  quote and a new request are needed.
- Apple Pay and Google Pay now pass the database quote check. Hosted-Test-only
  migration `20261205071702_myfatoorah_subscription_payment_methods.sql`
  (renamed from `20261204200000` to the version hosted Test recorded when it
  was applied on 5 December 2026) rewrites the single `payment_method not in ('KNET','CARD')` check inside
  `myfatoorah_test.manager_api` to also accept `APPLE_PAY` and `GOOGLE_PAY`,
  does nothing if already applied, and stops if the original check is missing
  or appears more than once. Grants,
  ownership and `security definer` are kept (rehearsed in a rolled-back
  transaction on hosted Test, 4 December 2026). Amounts, idempotency keys
  (`barber-test-<attempt>`), single-attempt rules and server-side verification
  are unchanged. Rehearsed again after the re-run guard: running it twice in
  one rolled-back transaction applied once and left the live function as it
  was.
- Apple Pay and Google Pay have not been paid end to end on hosted Test for
  customers or subscriptions: unknown until tested.
- Hosted Test deployment and verification of this change: pending (Codex).
