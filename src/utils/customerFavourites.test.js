import { beforeEach, expect, it } from 'vitest';
import { favouriteBookingDraft, rememberFavouriteIntent, readFavouriteIntent, clearFavouriteIntent } from './customerFavourites';
const id = 'aa021100-0000-4000-8000-000000000001';
const catalog = { branches: [{ id: 'shop', city: 'Salmiya' }, { id: 'new', city: 'Hawally' }], barbers: [{ id: 'barber', branchId: 'shop', serviceIds: ['hair'] }], services: [{ id: 'hair', branchId: 'shop' }] };
beforeEach(() => { localStorage.clear(); sessionStorage.clear(); });
it('starts favourite shop bookings at barbers and favourite barber bookings at services, with fresh selections', () => {
  expect(favouriteBookingDraft({ kind: 'shop', shopId: 'shop' }, catalog)).toMatchObject({ city: 'Salmiya', branchId: 'shop', barberId: '', panel: 'barber', serviceIds: [], time: '' });
  expect(favouriteBookingDraft({ kind: 'barber', targetId: 'barber', shopId: 'shop' }, catalog)).toMatchObject({ barberId: 'barber', panel: 'services', serviceIds: [], time: '' });
});
it('uses the current location and never silently substitutes another barber', () => {
  const moved = { ...catalog, barbers: [{ ...catalog.barbers[0], branchId: 'new' }], services: [{ id: 'hair', branchId: 'new' }] };
  expect(favouriteBookingDraft({ kind: 'barber', targetId: 'barber', shopId: 'shop' }, moved)).toMatchObject({ branchId: 'new', city: 'Hawally', panel: 'services' });
  expect(favouriteBookingDraft({ kind: 'barber', targetId: 'missing', shopId: 'shop' }, catalog)).toMatchObject({ barberId: '', panel: 'barber', rebookNotice: 'barberUnavailable' });
  expect(favouriteBookingDraft({ kind: 'shop', shopId: 'missing' }, catalog)).toMatchObject({ branchId: '', panel: 'city', rebookNotice: 'shopUnavailable' });
});
it('persists only a bounded favourite intent, expires it and supports cancellation', () => {
  rememberFavouriteIntent('barber', id); expect(readFavouriteIntent()).toMatchObject({ kind: 'barber', targetId: id });
  const key = 'barber-customer-favourite-intent';
  localStorage.setItem(key, JSON.stringify({ kind: 'barber', targetId: id, savedAt: Date.now() - 3600001 })); expect(readFavouriteIntent()).toBeNull();
  rememberFavouriteIntent('admin', id); expect(readFavouriteIntent()).toBeNull();
  rememberFavouriteIntent('shop', id); clearFavouriteIntent(); expect(readFavouriteIntent()).toBeNull();
});
import { dismissFavouritePrompt, favouritePromptBookingIds, homeFavourites, isFavouritePromptDismissed } from './customerFavourites';
const barberA = 'aa021100-0000-4000-8000-0000000000a1';
const barberB = 'aa021100-0000-4000-8000-0000000000b2';
it('offers favourites once per barber, on the latest completed visit rated 4 or 5', () => {
  const visit = (id, barber_id, date, barber_rating, status = 'completed') => ({ id, barber_id, date, time: '18:00:00', barber_rating, status });
  const ids = favouritePromptBookingIds([
    visit('old', barberA, '2026-11-01', 5), visit('new', barberA, '2026-12-01', 4), visit('low', barberB, '2026-12-02', 3),
    visit('cancelled', barberB, '2026-12-03', 5, 'cancelled'), visit('unrated', barberB, '2026-12-04', null), visit('bad', 'x', '2026-12-05', 5),
  ]);
  expect([...ids]).toEqual(['new']);
});
it('remembers Not now per account and barber for 90 days only', () => {
  const now = Date.UTC(2026, 11, 5);
  dismissFavouritePrompt('owner', barberA, now);
  expect(isFavouritePromptDismissed('owner', barberA, now + 89 * 86400000)).toBe(true);
  expect(isFavouritePromptDismissed('owner', barberA, now + 91 * 86400000)).toBe(false);
  expect(isFavouritePromptDismissed('other', barberA, now)).toBe(false);
  expect(isFavouritePromptDismissed('owner', barberB, now)).toBe(false);
  localStorage.setItem('barber-customer-favourite-prompt-dismissed', '[1]');
  expect(isFavouritePromptDismissed('owner', barberA, now)).toBe(false);
  dismissFavouritePrompt('owner', 'not-a-uuid', now);
  expect(localStorage.getItem('barber-customer-favourite-prompt-dismissed')).toBe('[1]');
});
it('keeps at most 200 dismissals and drops expired ones', () => {
  const now = Date.UTC(2026, 11, 5);
  const stored = Object.fromEntries(Array.from({ length: 250 }, (_, i) => [`owner:${i}`, now - i * 1000]));
  stored['owner:expired'] = now - 100 * 86400000;
  localStorage.setItem('barber-customer-favourite-prompt-dismissed', JSON.stringify(stored));
  dismissFavouritePrompt('owner', barberA, now);
  const saved = JSON.parse(localStorage.getItem('barber-customer-favourite-prompt-dismissed'));
  expect(Object.keys(saved)).toHaveLength(200);
  expect(saved[`owner:${barberA}`]).toBe(now);
  expect(saved['owner:expired']).toBeUndefined();
});
it('lists barbers before shops on Home and caps the row', () => {
  const items = [{ kind: 'shop', targetId: 's1' }, { kind: 'barber', targetId: 'b1' }, { kind: 'barber', targetId: 'b2' }];
  expect(homeFavourites(items).map(item => item.targetId)).toEqual(['b1', 'b2', 's1']);
  expect(homeFavourites(items, 2)).toHaveLength(2);
});
it('does not offer a barber whose latest rated visit was poor', () => {
  const visit = (id, date, barber_rating) => ({ id, barber_id: barberA, date, time: '18:00', barber_rating, status: 'completed' });
  expect([...favouritePromptBookingIds([visit('good', '2026-11-01', 5), visit('poor', '2026-12-01', 2)])]).toEqual([]);
  expect([...favouritePromptBookingIds([visit('poor', '2026-11-01', 2), visit('good', '2026-12-01', 5)])]).toEqual(['good']);
});
it('picks the latest completed visit first, so an older five-star visit never offers when the latest is unrated', () => {
  const visit = (id, date, barber_rating, status = 'completed') => ({ id, barber_id: barberA, date, time: '18:00:00', barber_rating, status });
  expect([...favouritePromptBookingIds([visit('five', '2026-11-01', 5), visit('unrated', '2026-12-01', null)])]).toEqual([]);
  expect([...favouritePromptBookingIds([visit('five', '2026-11-01', 5), visit('zero', '2026-12-01', 0)])]).toEqual([]);
  // A later cancelled visit is not a completed visit and does not hide the offer.
  expect([...favouritePromptBookingIds([visit('five', '2026-11-01', 5), visit('cancelled', '2026-12-01', null, 'cancelled')])]).toEqual(['five']);
  // Same day: the later time is the latest visit.
  expect([...favouritePromptBookingIds([{ ...visit('late', '2026-12-01', null), time: '19:00:00' }, visit('early', '2026-12-01', 5)])]).toEqual([]);
});
it('treats a missing time as the start of the day and breaks ties by booking ID, not list order', () => {
  const visit = (id, time, barber_rating) => ({ id, barber_id: barberA, date: '2026-12-01', time, barber_rating, status: 'completed' });
  // A null time no longer sorts after every real time that day.
  expect([...favouritePromptBookingIds([visit('timed', '18:00:00', 5), visit('untimed', null, null)])]).toEqual(['timed']);
  expect([...favouritePromptBookingIds([visit('untimed', undefined, null), visit('timed', '09:00', 5)])]).toEqual(['timed']);
  // Same date and time: the same visit wins whatever the order.
  const a = visit('b-2', '18:00:00', 5); const b = visit('a-1', '18:00:00', null);
  expect([...favouritePromptBookingIds([a, b])]).toEqual(['b-2']);
  expect([...favouritePromptBookingIds([b, a])]).toEqual(['b-2']);
});
import { favouriteDraftBookable } from './customerFavourites';
it('treats a favourite as bookable only when the fresh catalogue still lists it at the saved shop', () => {
  const catalog = { branches: [{ id: 'shop', city: 'Salmiya' }, { id: 'shop2', city: 'Salmiya' }], barbers: [{ id: 'barber', branchId: 'shop', serviceIds: ['hair'] }], services: [{ id: 'hair', branchId: 'shop' }] };
  const ali = { kind: 'barber', targetId: 'barber', shopId: 'shop' };
  expect(favouriteDraftBookable(ali, favouriteBookingDraft(ali, catalog))).toBe(true);
  expect(favouriteDraftBookable(ali, favouriteBookingDraft(ali, { ...catalog, barbers: [] }))).toBe(false);
  expect(favouriteDraftBookable(ali, favouriteBookingDraft(ali, { ...catalog, services: [] }))).toBe(false);
  expect(favouriteDraftBookable(ali, favouriteBookingDraft(ali, { ...catalog, barbers: [{ id: 'barber', branchId: 'shop2', serviceIds: ['hair'] }], services: [{ id: 'hair', branchId: 'shop2' }] }))).toBe(false);
  const shop = { kind: 'shop', targetId: 'shop2', shopId: 'shop2' };
  expect(favouriteDraftBookable(shop, favouriteBookingDraft(shop, catalog))).toBe(true);
  expect(favouriteDraftBookable(shop, favouriteBookingDraft(shop, { ...catalog, branches: [{ id: 'shop', city: 'Salmiya' }] }))).toBe(false);
});
