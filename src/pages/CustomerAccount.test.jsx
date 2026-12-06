import React from 'react';
import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { I18nextProvider } from 'react-i18next';
import i18next from 'i18next';
import en from '../i18n/locales/en.json';
import ar from '../i18n/locales/ar.json';
import CustomerAccount from './CustomerAccount';
import { customerAuthService } from '../services/customerAuth.service';
import { customerBookingService } from '../services/customerBooking.service';
const auth = vi.hoisted(() => ({ updateProfile: vi.fn(), logout: vi.fn(), customer: { id: 'customer', name: 'Test Customer', email: 'customer@example.test', phone: '', countryCode: '+965' } }));
vi.mock('../lib/runtimeConfig', () => ({ walletTestEnvironment: false }));
vi.mock('../services/bWallet.service', () => ({ walletRpc: vi.fn(), walletBooking: vi.fn() }));
vi.mock('../context/CustomerAuthContext', () => ({ useCustomerAuth: () => ({ loading: false, ...auth }) }));
vi.mock('../services/customerAuth.service', () => ({ customerAuthService: { bookings: vi.fn() } }));
vi.mock('../services/customerBooking.service', () => ({ customerBookingService: { getCatalog: vi.fn() } }));
vi.mock('../services/bookingShare.service', () => ({ bookingShareService: { create: vi.fn(), revoke: vi.fn(), view: vi.fn() } }));
let i18n;
beforeEach(async () => {
  vi.resetAllMocks(); sessionStorage.clear(); customerAuthService.bookings.mockResolvedValue([]);
  i18n = i18next.createInstance(); await i18n.init({ lng: 'en', resources: { en: { translation: en }, ar: { translation: ar } }, interpolation: { escapeValue: false } });
});
afterEach(cleanup);
it('keeps sharing available for cancelled and completed appointments without an age cutoff', async () => {
  const next = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
  const expired = new Date(Date.now() - 3 * 86400000).toISOString().slice(0, 10);
  customerAuthService.bookings.mockResolvedValue([
    { id: 'cancelled-future', date: next, time: '10:00', duration: 30, price: 3, status: 'cancelled', shop_name: 'Cancelled shop', barber_name: 'Barber', services: [] },
    { id: 'expired-visit', date: expired, time: '10:00', duration: 30, price: 3, status: 'completed', shop_name: 'Expired shop', barber_name: 'Barber', services: [] },
  ]);
  mount();
  fireEvent.click(await screen.findByRole('button', { name: 'Past appointments' }));
  expect(await screen.findAllByRole('button', { name: 'Share booking details' })).toHaveLength(2);
});
function BookingDestination() { return <pre data-testid="booking-destination">{JSON.stringify(useLocation().state)}</pre>; }
function mount() { return render(<I18nextProvider i18n={i18n}><MemoryRouter><Routes><Route path="/" element={<CustomerAccount />} /><Route path="/book" element={<BookingDestination />} /></Routes></MemoryRouter></I18nextProvider>); }
it('keeps profile edits local until save, discards cancelled edits and validates invalid contact data', async () => {
  mount(); await screen.findByText(en.customerAuth.account.noAppointmentsTitle);
  fireEvent.click(screen.getByRole('button', { name: 'Edit details' }));
  fireEvent.change(screen.getByLabelText('Your name'), { target: { value: 'Unsaved name' } });
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(screen.queryByDisplayValue('Unsaved name')).not.toBeInTheDocument(); expect(auth.updateProfile).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Edit details' }));
  expect(screen.getByLabelText('Your name')).toHaveValue('Test Customer');
  expect(screen.getByLabelText('Email address')).toHaveAttribute('readonly');
  expect(screen.getByText(en.accountEmail.adminOnly)).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Your name'), { target: { value: '' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  expect(screen.getByRole('alert')).toHaveTextContent(en.customerAuth.errors.INVALID_DETAILS);
  expect(auth.updateProfile).not.toHaveBeenCalled();
});
it('preserves editable details on failure while keeping the account email unchanged', async () => {
  auth.updateProfile.mockRejectedValueOnce(new Error('failed')).mockResolvedValueOnce({});
  mount(); fireEvent.click(screen.getByRole('button', { name: 'Edit details' }));
  fireEvent.change(screen.getByLabelText('Your name'), { target: { value: 'Updated Customer' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(en.customerAuth.errors.UNAVAILABLE);
  expect(screen.getByLabelText('Email address')).toHaveValue('customer@example.test');
  expect(screen.getByLabelText('Your name')).toHaveValue('Updated Customer');
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  expect(await screen.findByText(en.customerAuth.profileSaved)).toBeInTheDocument();
  expect(auth.updateProfile).toHaveBeenLastCalledWith(expect.objectContaining({email:'customer@example.test',name:'Updated Customer'}));
});
it('renders time values with seconds as Kuwait time and preserves status, services and currency in Arabic', async () => {
  customerAuthService.bookings.mockResolvedValue([{ id: 'booking', date: '2026-11-02', time: '09:30:00', price: 5, status: 'no_show', shop_name: 'Test Shop', shop_name_ar: 'صالون الاختبار', barber_name: 'Test Barber', barber_name_ar: 'حلاق الاختبار', services: [{ name: 'Haircut', name_ar: 'قص شعر' }] }]);
  await i18n.changeLanguage('ar'); mount();
  fireEvent.click(screen.getByRole('button', { name: ar.customerAuth.account.pastAppointments }));
  await screen.findByRole('heading', { name: 'صالون الاختبار' });
  expect(screen.getByText('قص شعر')).toBeInTheDocument(); expect(screen.getByText(ar.bookings.status.noShow)).toBeInTheDocument();
  expect(document.querySelector('time')).toHaveAttribute('datetime', '2026-11-02T06:30:00.000Z');
});

const past = { id: 'past', branch_id: 'shop', barber_id: 'barber', date: '2025-01-01', time: '10:00', status: 'completed', price: 5, shop_name: 'Previous Shop', barber_name: 'My Barber' };
it('separates past visits from upcoming appointments and opens rebooking at empty services', async () => {
  customerAuthService.bookings.mockResolvedValue([past, { ...past, id: 'future', date: '2099-01-01', status: 'confirmed', shop_name: 'Upcoming Shop' }]);
  customerBookingService.getCatalog.mockResolvedValue({ branches: [{ id: 'shop', city: 'Salmiya' }], barbers: [{ id: 'barber', branchId: 'shop', serviceIds: ['hair'] }], services: [{ id: 'hair', branchId: 'shop' }] });
  mount(); await screen.findByRole('heading', { name: 'Upcoming Shop' });
  expect(screen.queryByRole('button', { name: 'Book again' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Past appointments' }));
  expect(screen.queryByRole('heading', { name: 'Upcoming Shop' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Book again' }));
  const destination = JSON.parse((await screen.findByTestId('booking-destination')).textContent);
  expect(destination.rebookingDraft).toMatchObject({ city: 'Salmiya', branchId: 'shop', barberId: 'barber', serviceIds: [], time: '', panel: 'services' });
});
it('preserves an existing draft and allows retry when the current catalog cannot be loaded', async () => {
  customerAuthService.bookings.mockResolvedValue([past]);
  customerBookingService.getCatalog.mockRejectedValue(new Error('offline'));
  sessionStorage.setItem('barber-customer-booking-draft', 'existing draft');
  mount(); await screen.findByRole('button', { name: 'Past appointments' });
  fireEvent.click(screen.getByRole('button', { name: 'Past appointments' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Book again' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(en.customerAuth.account.rebookError);
  expect(sessionStorage.getItem('barber-customer-booking-draft')).toBe('existing draft');
  expect(screen.getByRole('button', { name: 'Book again' })).toBeEnabled();
});
it('offers retry after appointment loading fails', async () => {
  customerAuthService.bookings.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce([]);
  mount(); await screen.findByText(en.customerAuth.bookingsError);
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  await screen.findByText(en.customerAuth.account.noAppointmentsTitle);
  expect(customerAuthService.bookings).toHaveBeenCalledTimes(2);
});

it('keeps the contact form and original profile when another account owns the new number', async () => {
  auth.updateProfile.mockRejectedValue(new Error('PHONE_IN_USE'));
  mount(); fireEvent.click(screen.getByRole('button', { name: 'Edit details' }));
  fireEvent.change(screen.getByLabelText(en.customerAuth.phone, { exact: false }), { target: { value: '50000099' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(en.customerAuth.errors.PHONE_IN_USE);
  expect(screen.getByLabelText(en.customerAuth.phone, { exact: false })).toHaveValue('50000099');
  expect(screen.getByRole('button', { name: 'Save changes' })).toBeEnabled();
});

it('shows B-Wallet as coming soon, not as a link, where the wallet is off', async () => {
  mount(); await screen.findByText(en.customerAuth.account.noAppointmentsTitle);
  expect(screen.getByText(en.bWallet.soon)).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: /B-Wallet/ })).not.toBeInTheDocument();
  cleanup(); await i18n.changeLanguage('ar'); mount();
  await screen.findByText(ar.customerAuth.account.noAppointmentsTitle);
  expect(screen.getByText(ar.bWallet.soon)).toBeInTheDocument();
  expect(screen.getByText(ar.bWallet.title)).toBeInTheDocument();
});
it('offers favourite hearts for the shop and barber of an upcoming appointment', async () => {
  const next = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
  customerAuthService.bookings.mockResolvedValue([
    { id: 'upcoming', date: next, time: '10:00', duration: 30, price: 3, status: 'confirmed', shop_name: 'Seafront', barber_name: 'Omar',
      branch_id: 'aa021100-0000-4000-8000-0000000000c1', barber_id: 'aa021100-0000-4000-8000-0000000000a1', services: [] },
    { id: 'no-ids', date: next, time: '11:00', duration: 30, price: 3, status: 'confirmed', shop_name: 'Hidden shop', barber_name: 'Hidden barber', services: [] },
  ]);
  mount();
  expect(await screen.findByRole('button', { name: 'Omar favourite' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Seafront favourite' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Hidden shop favourite' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Hidden barber favourite' })).toBeNull();
});
