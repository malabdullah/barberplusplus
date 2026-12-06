# Group booking and saved people

Status: built on branch `claude/project-thread-tnd9e4`, 5 December 2026. Not yet
applied to hosted Test and not in production. The owner approved building it on
5 December 2026 (project thread "Plan booking for more than one person").

## What customers get

- **Saved people** (`/customer/people`, linked from the account page): a signed-in
  customer keeps names of people they often book for, such as their children.
  Names only (1 to 40 characters, no `<` or `>`), private to the customer, no
  contact details or account link. Limit: `admin_settings.customer_saved_people_limit`,
  default 6, editable 1 to 20 by Admin and Super Admin in Global settings. Lowering
  the limit keeps names already saved; it only blocks new ones. Account deletion
  removes the names in the same transaction (trigger on `customers.account_deleted_at`).
- **Group booking** (`/book/group?shop=…&barber=…`, linked from the services step
  of `/book`): the customer picks service quantities (for example 2 haircuts and
  1 beard trim), says who each service is for (Me, a saved person, or a typed
  name with an option to save it), picks a time that fits everyone, and confirms
  once. Signed-in customers only.

## Rules

| Rule | Behavior |
|---|---|
| Layout | Back to back with the same barber. Each next person starts on the next 15-minute step after the previous person ends (for example a 20-minute service at 11:00 puts the next person at 11:30). |
| Size | 2 to `admin_settings.customer_group_booking_max_people` people, default 4, editable 2 to 10 by Admin and Super Admin. |
| All or nothing | One database transaction. If any person's time, price, duration or the shop's policy fails, nobody is booked. The whole padded visit must be free when booking. |
| Retries | Each person's booking ID derives from the signed checkout (HMAC). A retry of the same checkout returns the stored bookings before any other check, so an uncertain reply never creates a second group. Only the account that booked the group gets it back; another account replaying the IDs gets `INVALID_REQUEST`. The website treats every reply that is not a definite refusal (a timeout, a network failure, a gateway error page or an unknown code) as uncertain and freezes the form with a Check again button that resends the same checkout. |
| Each person | An ordinary booking through `customer_booking`/`native_customer_booking`: own services, price, duration, status, completion, payment method, rating and cancellation. `group_id` (the first booking's ID) and a copy of `person_name` link them. The booker is the customer on every booking. |
| Payment | Pay at the shop only. The review shows it as the single payment choice, with a line saying online payment is not available for group bookings yet. On hosted Test, a shop that takes online payment only refuses new group times and bookings with `GROUP_PAY_AT_SHOP_ONLY`, for every client, including apps that send no payment marker. `customer_group_booking` checks it inside the booking transaction, after returning a stored group to a retry and under the shop's payment-method lock, through `private.customer_group_shop_online_only`. That helper looks up the Test payment overlay (`payments_test.shop_payment_method`) only if it is installed and owned, with its schema, by the helper's owner; production has no overlay, so every shop is pay at the shop there. The shared lock means a manager's payment-method change waits for a group being booked, and new bookings at that shop queue behind the waiting change (within the overlay's 12-second statement timeout). If Check again is refused, the website cannot tell whether the first attempt was saved: it locks the form, offers no further retry and sends the customer to their appointments to check. |
| Group fields | Set only by `customer_group_booking` through a transaction-local map read by the `apply_booking_group` trigger; later updates cannot change them. Customer deletion clears `person_name`. |
| Staff | Appointment lists show the person's name with a "Group · booked by …" tag. Nothing else changes for staff. |
| History | Account history shows "For Ali · group booking". Book again and cancel work per person with the existing actions. |

## Server surface

- `customer-auth`: `people-list`, `people-save` (optional `personId` to rename),
  `people-remove` → `public.customer_people_api` (service role only).
- `customer-booking`: `group-slots`, `group-book` → `public.customer_group_booking`
  (service role only).
- Migrations: `20261205160000_customer_saved_people.sql`,
  `20261205161000_customer_group_booking.sql`. pgTAP: `073_customer_saved_people.sql`,
  `074_customer_group_booking.sql`.

## Known limits of the first version

- One confirmation email, push and staff notification per person, not one per group.
- Moving or cancelling the whole group at once is not offered; each person is changed separately.
- Side by side with different barbers, manager-created groups and online payment for groups are not built.
- The padded visit is capped at 480 minutes (the booking window limit).
