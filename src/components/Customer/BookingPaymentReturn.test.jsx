import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import i18next from 'i18next';
import en from '../../i18n/locales/en.json';
const runtime = vi.hoisted(() => ({ onlinePaymentsEnabled: true }));
vi.mock('../../lib/runtimeConfig', () => runtime);
const check = vi.hoisted(() => vi.fn());
vi.mock('../../services/customerBooking.service', () => ({ customerBookingService: { checkOnlinePayment: check } }));
vi.mock('../../utils/customerBookingDraft', () => ({
  bookingSessionOwner: () => 'owner', readBookingReceipt: () => null, readOnlineBookingReceipt: () => null,
  saveBookingReceipt: vi.fn(), saveOnlineBookingReceipt: vi.fn(),
}));
import { BookingPaymentReturn, onlinePaymentLink, savePendingPayment } from './BookingPaymentReturn';

const link = 'https://demo.myfatoorah.com/KWT/ie/example';
let i18n;
beforeEach(async () => {
  runtime.onlinePaymentsEnabled = true; check.mockReset(); sessionStorage.clear();
  savePendingPayment('22222222-2222-4222-8222-222222222222');
  i18n = i18next.createInstance(); await i18n.init({ lng: 'en', resources: { en: { translation: en } }, interpolation: { escapeValue: false } });
});
afterEach(cleanup);
const mount = () => render(<I18nextProvider i18n={i18n}><BookingPaymentReturn checkout={() => null} /></I18nextProvider>);
const resume = en.customerBooking.onlinePayment.resume;
const checkAgain = en.customerBooking.onlinePayment.checkAgain;

it('allows only the pinned MyFatoorah sandbox checkout origin', () => {
  expect(onlinePaymentLink(link)).toBe(link);
  for (const url of ['https://demo.myfatoorah.com.evil.test/pay', 'https://user:secret@demo.myfatoorah.com/pay', 'javascript:alert(1)', 'https://portal.myfatoorah.com/pay', 'https://sandbox.upayments.com/?session_id=valid-test-session']) expect(onlinePaymentLink(url)).toBe('');
});

it('offers Resume for a pending attempt with a valid link when payments run', async () => {
  check.mockResolvedValue({ attempt: { state: 'pending', checkoutUrl: link } });
  mount();
  expect(await screen.findByRole('link', { name: resume })).toHaveAttribute('href', link);
  expect(screen.getByRole('button', { name: checkAgain })).toBeInTheDocument();
});

it('hides Resume but keeps Check payment status during a server-only pause, even if a link is returned', async () => {
  check.mockResolvedValue({ attempt: { state: 'pending', checkoutUrl: link }, paymentsPaused: true });
  mount();
  expect(await screen.findByRole('button', { name: checkAgain })).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: resume })).not.toBeInTheDocument();
  expect(screen.getByText(en.customerBooking.errors.PAYMENTS_PAUSED)).toBeInTheDocument();
});

it('hides Resume when the site itself is built paused', async () => {
  runtime.onlinePaymentsEnabled = false;
  check.mockResolvedValue({ attempt: { state: 'pending', checkoutUrl: link } });
  mount();
  expect(await screen.findByRole('button', { name: checkAgain })).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: resume })).not.toBeInTheDocument();
});
