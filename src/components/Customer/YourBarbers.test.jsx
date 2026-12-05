import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { I18nextProvider } from 'react-i18next';
import i18next from 'i18next';
import en from '../../i18n/locales/en.json';
import ar from '../../i18n/locales/ar.json';
import YourBarbers from './YourBarbers';
import { customerBookingService } from '../../services/customerBooking.service';
import { configureBookingSession, readBookingDraft, readBookingReturnDraft, rememberBookingReturn, saveBookingDraft } from '../../utils/customerBookingDraft';
import { savePendingPayment } from './BookingPaymentReturn';
const auth = vi.hoisted(() => ({ customer: { id: 'owner' }, loading: false }));
const favourites = vi.hoisted(() => ({ items: [], loading: false, error: '' }));
vi.mock('../../context/CustomerAuthContext', () => ({ useCustomerAuth: () => auth }));
vi.mock('../../context/CustomerFavouritesContext', () => ({ useCustomerFavourites: () => favourites }));
vi.mock('../../lib/runtimeConfig', () => ({ onlinePaymentsEnabled: true }));
vi.mock('../../services/customerBooking.service', () => ({ customerBookingService: { getCatalog: vi.fn() } }));
const ali = { kind: 'barber', targetId: 'barber', name: 'Ali', nameAr: 'علي', shopId: 'shop', shopName: 'Market Street', available: true, locationChanged: false };
const seafront = { kind: 'shop', targetId: 'shop2', shopId: 'shop2', name: 'Seafront', available: true, locationChanged: false };
const catalog = { branches: [{ id: 'shop', city: 'Salmiya' }, { id: 'shop2', city: 'Salmiya' }], barbers: [{ id: 'barber', branchId: 'shop', serviceIds: ['hair'] }], services: [{ id: 'hair', branchId: 'shop' }] };
function Where() { const location = useLocation(); return <p>At {location.pathname} {location.state?.bookingDraft?.barberId || ''}</p>; }
async function mount(lng = 'en') {
  const i18n = i18next.createInstance(); await i18n.init({ lng, resources: { en: { translation: en }, ar: { translation: ar } } });
  const tree = () => <I18nextProvider i18n={i18n}><MemoryRouter><Routes><Route path="/" element={<YourBarbers />} /><Route path="*" element={<Where />} /></Routes></MemoryRouter></I18nextProvider>;
  const view = render(tree());
  return { ...view, again: () => view.rerender(tree()) };
}
beforeEach(() => { localStorage.clear(); sessionStorage.clear(); Object.assign(auth, { customer: { id: 'owner' }, loading: false }); Object.assign(favourites, { items: [ali, seafront], loading: false, error: '' }); customerBookingService.getCatalog.mockReset(); HTMLDialogElement.prototype.showModal = function () { this.open = true; }; HTMLDialogElement.prototype.close = function () { this.open = false; }; });
afterEach(cleanup);
it('shows saved barbers first and books again straight to services', async () => {
  customerBookingService.getCatalog.mockResolvedValue(catalog);
  await mount();
  expect(screen.getByRole('heading', { name: 'Your barbers' })).toBeInTheDocument();
  expect(screen.getAllByRole('heading', { level: 3 }).map(item => item.textContent)).toEqual(['Ali', 'Seafront']);
  expect(screen.getByRole('button', { name: 'Book at this shop' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Book again' }));
  expect(await screen.findByText('At /book barber')).toBeInTheDocument();
});
it('sends moved or unavailable favourites to the favourites page instead of booking', async () => {
  favourites.items = [{ ...ali, locationChanged: true }, { ...seafront, available: false }];
  await mount();
  expect(screen.getByRole('link', { name: 'Review location' })).toHaveAttribute('href', '/customer/favourites');
  expect(screen.getByRole('link', { name: 'View details' })).toHaveAttribute('href', '/customer/favourites');
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
});
it('reviews a barber who moved after the list loaded', async () => {
  customerBookingService.getCatalog.mockResolvedValue({ ...catalog, barbers: [{ id: 'barber', branchId: 'shop2', serviceIds: ['hair'] }], services: [{ id: 'hair', branchId: 'shop2' }] });
  favourites.items = [ali];
  await mount();
  fireEvent.click(screen.getByRole('button', { name: 'Book again' }));
  expect(await screen.findByText(/At \/customer\/favourites/)).toBeInTheDocument();
});
it('shows a retryable error when the catalog cannot load', async () => {
  customerBookingService.getCatalog.mockRejectedValue(new Error('offline'));
  favourites.items = [ali];
  await mount();
  fireEvent.click(screen.getByRole('button', { name: 'Book again' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('We couldn’t open this booking');
  expect(screen.getByRole('button', { name: 'Book again' })).toBeEnabled();
});
it('stays hidden for guests, while loading, on errors and with no favourites', async () => {
  for (const change of [() => { auth.customer = null; }, () => { favourites.loading = true; }, () => { favourites.error = 'UNAVAILABLE'; }, () => { favourites.items = []; }]) {
    Object.assign(auth, { customer: { id: 'owner' } }); Object.assign(favourites, { items: [ali], loading: false, error: '' }); change();
    const { container, unmount } = await mount(); expect(container).toBeEmptyDOMElement(); unmount();
  }
});
it('uses Arabic names and copy', async () => {
  await mount('ar');
  expect(screen.getByRole('heading', { name: 'حلاقوك المفضلون' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'علي' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'احجز مجددًا' })).toBeInTheDocument();
});
it('does not navigate if Home was left before the catalog loaded', async () => {
  let finish; customerBookingService.getCatalog.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
  favourites.items = [ali];
  const view = await mount();
  fireEvent.click(screen.getByRole('button', { name: 'Book again' }));
  await new Promise(resolve => setTimeout(resolve, 0));
  view.unmount();
  finish(catalog); await new Promise(resolve => setTimeout(resolve, 0));
  expect(sessionStorage.length + localStorage.length).toBe(0);
});
const unfinished = { city: 'Salmiya', branchId: 'shop2', barberId: '', serviceIds: ['beard'], date: '2026-12-20', time: '12:30', step: 2, details: { name: 'Sam', countryCode: '+965', phone: '', notes: 'Window seat' } };
it('keeps an unfinished booking until the customer chooses to replace it', async () => {
  customerBookingService.getCatalog.mockResolvedValue(catalog);
  favourites.items = [ali];
  saveBookingDraft(unfinished);
  await mount();
  fireEvent.click(screen.getByRole('button', { name: 'Book again' }));
  expect(await screen.findByRole('dialog', { name: 'Start a new booking?' })).toBeInTheDocument();
  expect(readBookingDraft()).toMatchObject({ serviceIds: ['beard'], time: '12:30', details: { notes: 'Window seat' } });
  fireEvent.click(screen.getByRole('button', { name: 'Keep current booking' }));
  expect(await screen.findByText('At /book')).toBeInTheDocument();
  expect(readBookingDraft()).toMatchObject({ serviceIds: ['beard'], time: '12:30', details: { notes: 'Window seat' } });
});
it('replaces the unfinished booking only after Start new booking', async () => {
  customerBookingService.getCatalog.mockResolvedValue(catalog);
  favourites.items = [ali];
  saveBookingDraft(unfinished); rememberBookingReturn();
  await mount();
  fireEvent.click(screen.getByRole('button', { name: 'Book again' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Start new booking' }));
  expect(await screen.findByText('At /book barber')).toBeInTheDocument();
  expect(readBookingDraft()).toMatchObject({ barberId: 'barber', serviceIds: [], time: '' });
  expect(readBookingDraft().details).toBeUndefined();
  expect(readBookingReturnDraft()).toBeNull();
});
it('sends a barber who became unavailable after the row loaded to Favourites without writing a draft', async () => {
  favourites.items = [ali];
  for (const fresh of [{ ...catalog, barbers: [] }, { ...catalog, services: [] }]) {
    customerBookingService.getCatalog.mockResolvedValue(fresh);
    localStorage.clear(); sessionStorage.clear();
    const view = await mount();
    fireEvent.click(screen.getByRole('button', { name: 'Book again' }));
    expect(await screen.findByText(/At \/customer\/favourites/)).toBeInTheDocument();
    expect(readBookingDraft()).toBeNull();
    expect(sessionStorage.length + localStorage.length).toBe(0);
    view.unmount();
  }
});
it('sends an unavailable barber to Favourites and leaves an unfinished booking untouched', async () => {
  customerBookingService.getCatalog.mockResolvedValue({ ...catalog, barbers: [] });
  favourites.items = [ali];
  saveBookingDraft(unfinished);
  await mount();
  fireEvent.click(screen.getByRole('button', { name: 'Book again' }));
  expect(await screen.findByText(/At \/customer\/favourites/)).toBeInTheDocument();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(readBookingDraft()).toMatchObject({ serviceIds: ['beard'], time: '12:30' });
});
async function openChoice() {
  customerBookingService.getCatalog.mockResolvedValue(catalog);
  favourites.items = [ali];
  saveBookingDraft(unfinished);
  const view = await mount();
  fireEvent.click(screen.getByRole('button', { name: 'Book again' }));
  return { view, dialog: await screen.findByRole('dialog', { name: 'Start a new booking?' }) };
}
it('Escape keeps the unfinished booking and stays on Home, and Book again still works', async () => {
  const { dialog } = await openChoice();
  fireEvent(dialog, new Event('cancel', { cancelable: true }));
  expect(dialog.open).toBe(false);
  expect(screen.getByRole('heading', { name: 'Your barbers' })).toBeInTheDocument();
  expect(readBookingDraft()).toMatchObject({ serviceIds: ['beard'], details: { notes: 'Window seat' } });
  fireEvent.click(screen.getByRole('button', { name: 'Book again' }));
  expect((await screen.findByRole('dialog', { name: 'Start a new booking?' })).open).toBe(true);
});
it('a native close without a cancel event resets the choice so Book again reopens it', async () => {
  const { dialog } = await openChoice();
  dialog.open = false; fireEvent(dialog, new Event('close'));
  expect(screen.getByRole('heading', { name: 'Your barbers' })).toBeInTheDocument();
  expect(readBookingDraft()).toMatchObject({ serviceIds: ['beard'], time: '12:30' });
  fireEvent.click(screen.getByRole('button', { name: 'Book again' }));
  await waitFor(() => expect(screen.getByRole('dialog', { name: 'Start a new booking?' }).open).toBe(true));
});
it('keeps an open choice through a favourites reload', async () => {
  const { view, dialog } = await openChoice();
  favourites.loading = true; view.again();
  expect(screen.queryByRole('heading', { name: 'Your barbers' })).not.toBeInTheDocument();
  expect(screen.getByRole('dialog', { name: 'Start a new booking?' })).toBe(dialog);
  expect(dialog.open).toBe(true);
  favourites.loading = false; view.again();
  expect(screen.getByRole('dialog', { name: 'Start a new booking?' })).toBe(dialog);
  fireEvent.click(screen.getByRole('button', { name: 'Start new booking' }));
  expect(await screen.findByText('At /book barber')).toBeInTheDocument();
});
it('closes the choice without writing when the account changes while it is open', async () => {
  const { view } = await openChoice();
  const before = JSON.stringify({ ...localStorage });
  auth.customer = { id: 'someone-else' }; view.again();
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Start a new booking?' })?.open ?? false).toBe(false));
  expect(screen.queryByRole('button', { name: 'Start new booking' })?.closest('dialog')?.open ?? false).toBe(false);
  expect(JSON.stringify({ ...localStorage })).toBe(before);
  expect(screen.queryByText(/^At /)).not.toBeInTheDocument();
});
it('writes nothing when the catalogue fails while a booking is in progress', async () => {
  customerBookingService.getCatalog.mockRejectedValue(new Error('offline'));
  favourites.items = [ali];
  saveBookingDraft(unfinished);
  const before = JSON.stringify({ ...localStorage });
  await mount();
  fireEvent.click(screen.getByRole('button', { name: 'Book again' }));
  expect(await screen.findByRole('alert')).toBeInTheDocument();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(JSON.stringify({ ...localStorage })).toBe(before);
});
it('shows the pending online payment instead of writing a draft', async () => {
  customerBookingService.getCatalog.mockResolvedValue(catalog);
  favourites.items = [ali];
  savePendingPayment('11111111-2222-4333-8444-555555555555');
  await mount();
  fireEvent.click(screen.getByRole('button', { name: 'Book again' }));
  expect(await screen.findByText('At /book')).toBeInTheDocument();
  expect(readBookingDraft()).toBeNull();
});
it('scopes the new draft to the signed-in account', async () => {
  configureBookingSession('test-auth');
  localStorage.setItem('test-auth', JSON.stringify({ user: { id: 'owner' } }));
  customerBookingService.getCatalog.mockResolvedValue(catalog);
  favourites.items = [ali];
  await mount();
  fireEvent.click(screen.getByRole('button', { name: 'Book again' }));
  expect(await screen.findByText('At /book barber')).toBeInTheDocument();
  expect(readBookingDraft()).toMatchObject({ barberId: 'barber' });
  localStorage.setItem('test-auth', JSON.stringify({ user: { id: 'someone-else' } }));
  expect(readBookingDraft()).toBeNull();
  configureBookingSession(undefined);
});
