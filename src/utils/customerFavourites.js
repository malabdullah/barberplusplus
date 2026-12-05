import { getBarberServices, getKuwaitDate } from './customerBooking';
const KEY = 'barber-customer-favourite-intent';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const favouriteKey = (kind, id) => `${kind}:${id}`;
export function clearFavouriteIntent() {
  for (const kind of ['localStorage', 'sessionStorage']) { try { window[kind].removeItem(KEY); } catch { /* Optional storage. */ } }
}
export function readFavouriteIntent() {
  for (const kind of ['localStorage', 'sessionStorage']) {
    try {
      const value = JSON.parse(window[kind].getItem(KEY));
      if (value && ['shop', 'barber'].includes(value.kind) && uuid.test(value.targetId) && Number.isFinite(value.savedAt) && value.savedAt <= Date.now() && Date.now() - value.savedAt < 3600000) return value;
    } catch { /* Try the other storage. */ }
  }
  return null;
}
export function rememberFavouriteIntent(kind, targetId) {
  clearFavouriteIntent();
  if (!['shop', 'barber'].includes(kind) || !uuid.test(targetId)) return;
  for (const storage of ['localStorage', 'sessionStorage']) {
    try { window[storage].setItem(KEY, JSON.stringify({ kind, targetId, savedAt: Date.now() })); return; } catch { /* Try the other storage. */ }
  }
}
export function favouriteBookingDraft(favourite, catalog) {
  const person = favourite.kind === 'barber' ? catalog.barbers.find(item => item.id === favourite.targetId) : null;
  const shop = catalog.branches.find(item => item.id === (person?.branchId || favourite.shopId) && item.city);
  const barber = person && shop && getBarberServices(catalog, shop.id, person.id).length ? person : null;
  return {
    city: shop?.city || '', branchId: shop?.id || '', barberId: barber?.id || '',
    serviceIds: [], date: getKuwaitDate(), time: '',
    panel: !shop ? 'city' : barber ? 'services' : 'barber', step: barber ? 1 : 0,
    favourite: true, rebookNotice: !shop ? 'shopUnavailable' : favourite.kind === 'barber' && !barber ? 'barberUnavailable' : '',
  };
}
// Bookable now: a barber still at the saved shop with services, or a shop still listed.
export function favouriteDraftBookable(favourite, draft) {
  if (!draft?.branchId) return false;
  return favourite.kind === 'barber' ? Boolean(draft.barberId) && draft.branchId === favourite.shopId : draft.branchId === favourite.shopId;
}
export const isFavouriteTarget = id => typeof id === 'string' && uuid.test(id);
// clearBookingSession() removes this key on sign-out and account changes.
const PROMPT_KEY = 'barber-customer-favourite-prompt-dismissed';
const PROMPT_DAYS = 90;
const readDismissals = () => {
  try {
    const value = JSON.parse(window.localStorage.getItem(PROMPT_KEY));
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  } catch { return {}; }
};
export function isFavouritePromptDismissed(owner, barberId, now = Date.now()) {
  const at = readDismissals()[`${owner}:${barberId}`];
  return Number.isFinite(at) && at <= now && now - at < PROMPT_DAYS * 86400000;
}
export function dismissFavouritePrompt(owner, barberId, now = Date.now()) {
  if (!owner || !isFavouriteTarget(barberId)) return;
  const fresh = Object.entries(readDismissals())
    .filter(([, at]) => Number.isFinite(at) && at <= now && now - at < PROMPT_DAYS * 86400000)
    .sort((a, b) => b[1] - a[1]).slice(0, 199);
  try { window.localStorage.setItem(PROMPT_KEY, JSON.stringify(Object.fromEntries([[`${owner}:${barberId}`, now], ...fresh]))); }
  catch { /* Optional storage: the prompt simply returns next visit. */ }
}
// One offer per barber: pick the latest completed visit with that barber first,
// then offer only if that visit's barber rating is 4 or 5. An older good rating
// never counts when the latest visit is unrated or rated lower.
export function favouritePromptBookingIds(bookings) {
  const latest = new Map();
  for (const booking of bookings) {
    if (booking.status !== 'completed' || !isFavouriteTarget(booking.barber_id)) continue;
    // Kuwait-local YYYY-MM-DD and HH:MM compare as strings. A missing or
    // malformed time counts as the start of that day; equal times fall back to
    // the booking ID so the choice never depends on list order.
    const time = /^\d{2}:\d{2}/.test(booking.time ?? '') ? booking.time.slice(0, 5) : '00:00';
    const key = `${booking.date ?? ''}T${time}`;
    const id = String(booking.id ?? '');
    const current = latest.get(booking.barber_id);
    if (!current || key > current.key || (key === current.key && id > current.id)) {
      latest.set(booking.barber_id, { key, id, good: Number(booking.barber_rating) >= 4 });
    }
  }
  return new Set([...latest.values()].filter(item => item.good).map(item => item.id));
}

// Barbers first, then shops; Home shows a short row and links to the full list.
export function homeFavourites(items, limit = 8) {
  return [...items.filter(item => item.kind === 'barber'), ...items.filter(item => item.kind === 'shop')].slice(0, limit);
}
