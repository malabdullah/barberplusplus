import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { I18nextProvider } from 'react-i18next';
import i18next from 'i18next';
import en from '../i18n/locales/en.json';
import CustomerFavourites from './CustomerFavourites';
import { customerBookingService } from '../services/customerBooking.service';
import { readBookingDraft, readBookingReceipt, readBookingReturnDraft, rememberBookingReturn, saveBookingDraft, saveBookingReceipt } from '../utils/customerBookingDraft';
import { savePendingPayment } from '../components/Customer/BookingPaymentReturn';
const auth = vi.hoisted(() => ({ customer: { id: 'owner' }, loading: false }));
const favourites = vi.hoisted(() => ({ items: [], loading: false, error: '', busy: false }));
vi.mock('../context/CustomerAuthContext', () => ({ useCustomerAuth: () => auth }));
vi.mock('../context/CustomerFavouritesContext', () => ({ useCustomerFavourites: () => favourites }));
vi.mock('../components/Public/PublicNavigationContext', () => ({ usePublicNavigationBusy: () => {} }));
vi.mock('../components/Customer/FavouriteButton', () => ({ default: () => null }));
vi.mock('../components/Customer/FavouriteFeedback', () => ({ default: () => null }));
vi.mock('../lib/runtimeConfig', () => ({ onlinePaymentsEnabled: true }));
vi.mock('../services/customerBooking.service', () => ({ customerBookingService: { getCatalog: vi.fn() } }));
const ali = { kind: 'barber', targetId: 'barber', name: 'Ali', shopId: 'shop', shopName: 'Market Street', city: 'Salmiya', available: true, locationChanged: false };
const catalog = { branches: [{ id: 'shop', city: 'Salmiya' }, { id: 'shop2', city: 'Salmiya', name: 'Seafront' }], barbers: [{ id: 'barber', branchId: 'shop', serviceIds: ['hair'] }], services: [{ id: 'hair', branchId: 'shop' }] };
const unfinished = { city: 'Salmiya', branchId: 'shop2', barberId: '', serviceIds: ['beard'], date: '2026-12-20', time: '12:30', step: 2, details: { name: 'Sam', countryCode: '+965', phone: '', notes: 'Window seat' } };
function Where() { const location = useLocation(); return <p>At {location.pathname} {location.state?.bookingDraft?.barberId || ''}</p>; }
async function mount() {
  const i18n = i18next.createInstance(); await i18n.init({ lng: 'en', resources: { en: { translation: en } } });
  return render(<I18nextProvider i18n={i18n}><MemoryRouter initialEntries={['/customer/favourites']}><Routes><Route path="/customer/favourites" element={<CustomerFavourites />} /><Route path="*" element={<Where />} /></Routes></MemoryRouter></I18nextProvider>);
}
const book = () => fireEvent.click(screen.getByRole('button', { name: /Book appointment/ }));
beforeEach(() => {
  localStorage.clear(); sessionStorage.clear();
  Object.assign(auth, { customer: { id: 'owner' }, loading: false });
  Object.assign(favourites, { items: [ali], loading: false, error: '', busy: false });
  customerBookingService.getCatalog.mockReset().mockResolvedValue(catalog);
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
});
afterEach(cleanup);
it('books straight away when nothing is in progress', async () => {
  await mount(); book();
  expect(await screen.findByText('At /book barber')).toBeInTheDocument();
  expect(readBookingDraft()).toMatchObject({ barberId: 'barber', favourite: true });
});
it('asks before replacing an unfinished booking, and Keep resumes it untouched', async () => {
  saveBookingDraft(unfinished);
  await mount(); book();
  expect(await screen.findByRole('dialog', { name: 'Start a new booking?' })).toBeInTheDocument();
  expect(readBookingDraft()).toMatchObject({ serviceIds: ['beard'], time: '12:30', details: { notes: 'Window seat' } });
  fireEvent.click(screen.getByRole('button', { name: 'Keep current booking' }));
  expect(await screen.findByText('At /book')).toBeInTheDocument();
  expect(readBookingDraft()).toMatchObject({ serviceIds: ['beard'], time: '12:30', details: { notes: 'Window seat' } });
});
it('replaces the unfinished booking only after Start new booking', async () => {
  saveBookingDraft(unfinished); rememberBookingReturn();
  await mount(); book();
  fireEvent.click(await screen.findByRole('button', { name: 'Start new booking' }));
  expect(await screen.findByText('At /book barber')).toBeInTheDocument();
  expect(readBookingDraft()).toMatchObject({ barberId: 'barber', serviceIds: [], time: '' });
  expect(readBookingDraft().details).toBeUndefined();
  expect(readBookingReturnDraft()).toBeNull();
});
it('Escape or a native close keeps the booking, stays on Favourites and can ask again', async () => {
  saveBookingDraft(unfinished);
  await mount(); book();
  let dialog = await screen.findByRole('dialog', { name: 'Start a new booking?' });
  fireEvent(dialog, new Event('cancel', { cancelable: true }));
  expect(dialog.open).toBe(false);
  expect(screen.getByRole('heading', { level: 1, name: 'Favourites' })).toBeInTheDocument();
  book();
  dialog = await screen.findByRole('dialog', { name: 'Start a new booking?' });
  dialog.open = false; fireEvent(dialog, new Event('close'));
  expect(screen.getByRole('heading', { level: 1, name: 'Favourites' })).toBeInTheDocument();
  expect(readBookingDraft()).toMatchObject({ serviceIds: ['beard'], time: '12:30' });
});
it('asks after the moved-location review too', async () => {
  favourites.items = [{ ...ali, locationChanged: true }];
  saveBookingDraft(unfinished);
  await mount();
  fireEvent.click(screen.getByRole('button', { name: /Review location/ }));
  fireEvent.click(await screen.findByRole('button', { name: 'Continue to services' }));
  expect(await screen.findByRole('dialog', { name: 'Start a new booking?' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Continue to services' })).not.toBeInTheDocument();
  expect(readBookingDraft()).toMatchObject({ serviceIds: ['beard'] });
});
it('shows a pending online payment instead of writing a draft', async () => {
  savePendingPayment('11111111-2222-4333-8444-555555555555');
  await mount(); book();
  expect(await screen.findByText('At /book')).toBeInTheDocument();
  expect(readBookingDraft()).toBeNull();
});
it('writes nothing when the catalogue fails while a booking is in progress', async () => {
  customerBookingService.getCatalog.mockRejectedValue(new Error('offline'));
  saveBookingDraft(unfinished);
  await mount(); book();
  expect(await screen.findByRole('alert')).toHaveTextContent('We couldn’t open this booking');
  expect(readBookingDraft()).toMatchObject({ serviceIds: ['beard'], time: '12:30' });
});
const receipt = { id: 'receipt', reference: 'ABC123', date: '2026-12-20', time: '12:30', services: [], price: 4, duration: 30 };
const snapshot = () => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]);
it('does nothing if the page was left before the catalogue loaded', async () => {
  let finish; customerBookingService.getCatalog.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
  saveBookingReceipt(receipt);
  const view = await mount(); book();
  const before = snapshot();
  view.unmount();
  finish(catalog); await new Promise(resolve => setTimeout(resolve, 0));
  expect(snapshot()).toBe(before);
  expect(readBookingReceipt()).toMatchObject({ id: 'receipt' });
});
it('Start new booking clears the old receipt', async () => {
  saveBookingDraft(unfinished); saveBookingReceipt(receipt);
  await mount(); book();
  fireEvent.click(await screen.findByRole('button', { name: 'Start new booking' }));
  await screen.findByText('At /book barber');
  expect(readBookingReceipt()).toBeNull();
});
it('a pending payment wins over an unfinished booking and changes nothing', async () => {
  saveBookingDraft(unfinished); saveBookingReceipt(receipt);
  savePendingPayment('11111111-2222-4333-8444-555555555555');
  const before = snapshot();
  await mount(); book();
  expect(await screen.findByText('At /book')).toBeInTheDocument();
  expect(screen.queryByRole('dialog', { name: 'Start a new booking?' })).not.toBeInTheDocument();
  expect(snapshot()).toBe(before);
});
it('asks when the booking in progress is held only for the sign-in return', async () => {
  saveBookingDraft(unfinished); rememberBookingReturn(); saveBookingDraft(null);
  expect(readBookingDraft()).toBeNull(); expect(readBookingReturnDraft()).toMatchObject({ serviceIds: ['beard'] });
  await mount(); book();
  expect(await screen.findByRole('dialog', { name: 'Start a new booking?' })).toBeInTheDocument();
});
it('closes the choice without writing when the account changes while it is open', async () => {
  saveBookingDraft(unfinished);
  const view = await mount(); book();
  await screen.findByRole('dialog', { name: 'Start a new booking?' });
  const before = snapshot();
  auth.customer = { id: 'other' };
  const i18n = i18next.createInstance(); await i18n.init({ lng: 'en', resources: { en: { translation: en } } });
  view.rerender(<I18nextProvider i18n={i18n}><MemoryRouter initialEntries={['/customer/favourites']}><Routes><Route path="/customer/favourites" element={<CustomerFavourites />} /><Route path="*" element={<Where />} /></Routes></MemoryRouter></I18nextProvider>);
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Start a new booking?' })).not.toBeInTheDocument());
  expect(snapshot()).toBe(before);
});
it('returns focus to the item button after dismissing the choice', async () => {
  favourites.items = [{ ...ali, locationChanged: true }];
  saveBookingDraft(unfinished);
  await mount();
  fireEvent.click(screen.getByRole('button', { name: /Review location/ }));
  fireEvent.click(await screen.findByRole('button', { name: 'Continue to services' }));
  const dialog = await screen.findByRole('dialog', { name: 'Start a new booking?' });
  fireEvent(dialog, new Event('cancel', { cancelable: true }));
  await waitFor(() => expect(screen.getByRole('button', { name: /Review location/ })).toHaveFocus());
});
