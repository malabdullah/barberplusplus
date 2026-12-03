import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import i18next from 'i18next';
import en from '../../i18n/locales/en.json';
import ar from '../../i18n/locales/ar.json';

const holds = vi.hoisted(() => vi.fn());
vi.mock('../../services/bWallet.service', () => ({ adminHolds: (...args) => holds(...args) }));
import AdminHeldBookings from './AdminHeldBookings';

const free = { id: '44444444-4444-4444-8444-444444444444', shop: 'Main', shopAr: 'الرئيسي', date: '2026-12-10', time: '10:00:00',
  payBy: new Date(Date.now() - 60000).toISOString(), held: true, checkingPayment: false, queued: false };
const paying = { ...free, id: '55555555-5555-4555-8555-555555555555', checkingPayment: true };
let i18n;
const setup = async lng => {
  i18n = i18next.createInstance();
  await i18n.init({ lng, resources: { en: { translation: en }, ar: { translation: ar } }, interpolation: { escapeValue: false } });
  return render(<I18nextProvider i18n={i18n}><AdminHeldBookings /></I18nextProvider>);
};
beforeEach(() => { holds.mockReset(); });
afterEach(cleanup);

it('frees a slot only with a reason, with one request id across retries, and offers no button while a payment is being confirmed', async () => {
  holds.mockImplementation(action => Promise.resolve(action === 'list' ? { paused: true, bookings: [free, paying] } : { id: free.id, released: true }));
  await setup('en');
  expect(await screen.findByText(en.bWallet.holds.paused)).toBeInTheDocument();
  expect(screen.getByText(en.bWallet.holds.checking)).toBeInTheDocument();
  const buttons = screen.getAllByRole('button', { name: en.bWallet.holds.release });
  expect(buttons).toHaveLength(1);
  fireEvent.click(buttons[0]);
  fireEvent.change(screen.getByLabelText(en.bWallet.reason), { target: { value: 'Customer called to cancel' } });
  fireEvent.click(screen.getByRole('button', { name: en.bWallet.holds.confirm }));
  expect(await screen.findByText(en.bWallet.holds.released)).toBeInTheDocument();
  const release = holds.mock.calls.find(([action]) => action === 'release');
  expect(release[1]).toMatchObject({ bookingId: free.id, reason: 'Customer called to cancel' });
  expect(release[1].requestId).toMatch(/^[0-9a-f-]{36}$/);
});

it('reuses the same request id when a release is retried after an error', async () => {
  let attempts = 0;
  holds.mockImplementation(action => {
    if (action === 'list') return Promise.resolve({ paused: false, bookings: [free] });
    attempts += 1;
    return attempts === 1 ? Promise.reject(new Error('WALLET_UNAVAILABLE')) : Promise.resolve({ id: free.id, released: true });
  });
  await setup('en');
  fireEvent.click(await screen.findByRole('button', { name: en.bWallet.holds.release }));
  fireEvent.change(screen.getByLabelText(en.bWallet.reason), { target: { value: 'Slot needed' } });
  fireEvent.click(screen.getByRole('button', { name: en.bWallet.holds.confirm }));
  expect(await screen.findByRole('alert')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: en.bWallet.holds.confirm }));
  expect(await screen.findByText(en.bWallet.holds.released)).toBeInTheDocument();
  const ids = holds.mock.calls.filter(([action]) => action === 'release').map(([, data]) => data.requestId);
  expect(ids).toHaveLength(2); expect(ids[0]).toBe(ids[1]);
});

it('explains a refusal while a payment may be coming through, in Arabic too', async () => {
  holds.mockImplementation(action => Promise.resolve(action === 'list' ? { paused: false, bookings: [free] } : { id: free.id, released: false, error: 'WALLET_PAYMENT_UNRESOLVED' }));
  await setup('ar');
  expect(await screen.findByText('الرئيسي')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: ar.bWallet.holds.release }));
  fireEvent.change(screen.getByLabelText(ar.bWallet.reason), { target: { value: 'سبب الإلغاء' } });
  fireEvent.click(screen.getByRole('button', { name: ar.bWallet.holds.confirm }));
  expect(await screen.findByText(ar.bWallet.errors.WALLET_PAYMENT_UNRESOLVED)).toBeInTheDocument();
});

it('says plainly when the booking was already released, and notes a cut list', async () => {
  holds.mockImplementation(action => Promise.resolve(action === 'list' ? { paused: false, more: true, bookings: [free] } : { id: free.id, released: false, error: 'WALLET_PAYMENT_WINDOW_CLOSED' }));
  await setup('en');
  expect(await screen.findByText(en.bWallet.holds.more)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: en.bWallet.holds.release }));
  fireEvent.change(screen.getByLabelText(en.bWallet.reason), { target: { value: 'Slot needed' } });
  fireEvent.click(screen.getByRole('button', { name: en.bWallet.holds.confirm }));
  expect(await screen.findByText(en.bWallet.holds.errors.WALLET_PAYMENT_WINDOW_CLOSED)).toBeInTheDocument();
});
