import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { I18nextProvider } from 'react-i18next';
import i18next from 'i18next';
import en from '../../i18n/locales/en.json';
import ar from '../../i18n/locales/ar.json';
import YourBarbers from './YourBarbers';
import { customerBookingService } from '../../services/customerBooking.service';
import { readBookingDraft, rememberBookingReturn, saveBookingDraft } from '../../utils/customerBookingDraft';
const auth = vi.hoisted(() => ({ customer: { id: 'owner' }, loading: false }));
const favourites = vi.hoisted(() => ({ items: [], loading: false, error: '' }));
vi.mock('../../context/CustomerAuthContext', () => ({ useCustomerAuth: () => auth }));
vi.mock('../../context/CustomerFavouritesContext', () => ({ useCustomerFavourites: () => favourites }));
vi.mock('../../services/customerBooking.service', () => ({ customerBookingService: { getCatalog: vi.fn() } }));
const ali = { kind: 'barber', targetId: 'barber', name: 'Ali', nameAr: 'علي', shopId: 'shop', shopName: 'Market Street', available: true, locationChanged: false };
const seafront = { kind: 'shop', targetId: 'shop2', shopId: 'shop2', name: 'Seafront', available: true, locationChanged: false };
const catalog = { branches: [{ id: 'shop', city: 'Salmiya' }, { id: 'shop2', city: 'Salmiya' }], barbers: [{ id: 'barber', branchId: 'shop', serviceIds: ['hair'] }], services: [{ id: 'hair', branchId: 'shop' }] };
function Where() { const location = useLocation(); return <p>At {location.pathname} {location.state?.bookingDraft?.barberId || ''}</p>; }
async function mount(lng = 'en') {
  const i18n = i18next.createInstance(); await i18n.init({ lng, resources: { en: { translation: en }, ar: { translation: ar } } });
  return render(<I18nextProvider i18n={i18n}><MemoryRouter><Routes><Route path="/" element={<YourBarbers />} /><Route path="*" element={<Where />} /></Routes></MemoryRouter></I18nextProvider>);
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
