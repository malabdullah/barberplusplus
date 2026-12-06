# Customer favourites

Customers can save a shop location or an individual barber from `/book`.
`/customer/favourites` lists saved barbers first, followed by shops. Each
shortcut validates the current public booking catalog, then starts at barber
selection or services. The customer can edit the city, shop and barber. A moved
barber requires a location review, and inactive favourites can still be removed.

The customer web and native clients can use the same authenticated
`customer-auth` request contract, through their existing environment-specific
customer Auth transport. Send a customer bearer token for these POST actions:

| Action | Additional request fields |
| --- | --- |
| `favourites-list` | None |
| `favourites-save` | `kind`: `shop` or `barber`; `targetId`: catalog UUID |
| `favourites-remove` | `kind`: `shop` or `barber`; `targetId`: catalog UUID |

All three return `{ favourites: [...] }`. Entries include `kind`, `targetId`,
`name`, `nameAr`, `imageUrl`, `shopId`, `shopName`, `shopNameAr`, `city`, `cityAr`,
`available`, and `locationChanged`. Saving and removal are idempotent. IDs from
request bodies never choose the owner. The gateway checks the live customer
session and the private database function resolves the canonical customer ID.
The database has no customer contact snapshots or public favourite table access.

Errors use the existing customer Auth error envelope. Invalid sessions return
`AUTH_REQUIRED`; an inactive target returns `FAVOURITE_UNAVAILABLE`; the
500-item limit returns `FAVOURITES_LIMIT`. Native clients should revalidate a
saved selection against the live catalog before booking, just as the web does.

Web guest saves use a short-lived intent containing only the item type and ID.
The existing sign-in return preserves the booking draft. The intent is consumed
on a successful save and discarded if the customer explicitly goes back.

## Easier ways to save (website, December 2026)

Owner-approved concept designs (5 December 2026) added three website entry
points. All use the existing `favourites-save` action, so no backend change was
needed, and none can remove a favourite except an explicit heart tap.

- **After a good visit.** In past visits, the latest completed visit with each
  barber shows "Add <barber> to your favourites?" when that visit's barber rating
  is 4 or 5 and the barber is not saved. The latest completed visit is chosen
  first; an older good rating never counts if that visit is unrated or rated
  lower. A visit with no time counts as the start of its day, and equal times
  are settled by booking ID. The offer shows only once that latest visit can be
  rated (its end time has passed), so a visit completed early shows no offer
  until then. "Also save <shop>" is ticked by default.
  The save is sequential (barber, then shop) and stops if the account changes.
  "Not now" is stored on the browser per account and barber for 90 days, under
  `barber-customer-favourite-prompt-dismissed`; sign-out and account changes clear it.
- **Hearts in more places.** Shop and barber choices in `/book` already had hearts.
  Past visits now show a heart by the barber, and the pay-at-shop confirmation
  shows hearts for the booked barber and shop for signed-in customers. The client
  adds the booked `branchId`/`barberId` to its own saved receipt for this; receipts
  restored after an online payment do not carry them, so no hearts show there.
- **Add from anywhere (6 Dec 2026, owner request).** The Favourites page has an
  "Add favourites" search over the public booking catalogue (shops, and barbers with
  at least one bookable service), matching English or Arabic names and areas, with a
  heart on each result; it never starts a booking. Signed-in customers also get the
  "Save for next time" hearts on the `/book` review step before confirming, on the
  group booking review and confirmation, and by the shop and barber of each
  appointment in My appointments (upcoming and past; the shop heart is new on
  past visits too) when their IDs are known. Shops without a city are left out of
  the search because they cannot be booked. All use the existing
  favourites contract; no backend or database change.
- **Your barbers on Home.** Signed-in customers with favourites see up to eight
  (barbers first, then shops) under the three ways to book. Book again opens
  `/book` at services for a barber or at barber choice for a shop, with fresh
  services and time. Moved or unavailable favourites link to `/customer/favourites`
  for the existing location review instead of booking. Book again rechecks the
  favourite against a fresh catalogue when pressed; if it moved or can no longer
  be booked, it opens `/customer/favourites` and writes no draft. If a booking is
  already in progress, the same "Start a new booking?" choice as shared booking
  links appears, and the draft is kept unless the customer picks Start new booking.
  Keep current booking opens `/book`; dismissing the choice (Escape or the back
  gesture) keeps the draft and stays on Home. While an online payment is still
  being confirmed, Book again opens its status on `/book` and writes no draft.
- **Favourites page.** Book (and Continue to services after a location review) on
  `/customer/favourites` follows the same rules: a pending online payment opens its
  status, and a booking in progress shows the same "Start a new booking?" choice.
  Dismissing it stays on the page and returns focus to that favourite's button.

Native clients can mirror these with the same request contract.
