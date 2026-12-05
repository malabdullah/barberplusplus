import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider } from 'react-i18next';
import i18next from 'i18next';
import en from '../i18n/locales/en.json';

const runtime = vi.hoisted(() => ({ onlinePaymentsEnabled: true }));
vi.mock('../lib/runtimeConfig', () => runtime);
const wallet = vi.hoisted(() => ({ view: vi.fn(), pay: vi.fn(), methods: vi.fn() }));
const balance = vi.hoisted(() => ({ fils: '0' }));
vi.mock('../context/CustomerAuthContext', () => ({ useCustomerAuth: () => ({ customer: { id: 'c1' }, loading: false }) }));
vi.mock('../services/bWallet.service', () => ({
  walletAmountFils: value => { const m = /^(\d+)(?:\.(\d{1,3}))?$/.exec(String(value)); return m ? Number(m[1]) * 1000 + Number((m[2] || '').padEnd(3, '0')) : null; },
  walletBooking: (...args) => wallet.view(...args),
  walletRpc: () => Promise.resolve({ balanceFils: balance.fils }),
}));
vi.mock('../services/customerBooking.service', () => ({ customerBookingService: { payApproved: (...args) => wallet.pay(...args),
  onlinePaymentMethods: () => wallet.methods() } }));
vi.mock('../components/Customer/BookingPaymentReturn', () => ({
  clearPendingPayment: vi.fn(), savePendingPayment: vi.fn(), onlinePaymentLink: () => '',
}));
import WalletBookingPayment from './WalletBookingPayment';

const booking = '33333333-3333-4333-8333-333333333333';
const past = () => new Date(Date.now() - 5 * 60000).toISOString();
const future = () => new Date(Date.now() + 15 * 60000).toISOString();
const view = extra => ({ state: 'awaiting_payment', payBy: future(), totalFils: '5000', held: false, checkingPayment: false, paymentsPaused: false, ...extra });
const text = en.bWallet;
let i18n;
beforeEach(async () => {
  runtime.onlinePaymentsEnabled = true; wallet.view.mockReset(); wallet.pay.mockReset(); wallet.methods.mockReset(); wallet.methods.mockResolvedValue([]); balance.fils = '0';
  i18n = i18next.createInstance(); await i18n.init({ lng: 'en', resources: { en: { translation: en } }, interpolation: { escapeValue: false } });
});
afterEach(() => { cleanup(); vi.useRealTimers(); });
const mount = () => render(<I18nextProvider i18n={i18n}><MemoryRouter initialEntries={[`/wallet/pay?booking=${booking}`]}>
  <WalletBookingPayment /></MemoryRouter></I18nextProvider>);

it('offers Pay now while the booking is payable and payments run', async () => {
  wallet.view.mockResolvedValue(view());
  mount();
  expect(await screen.findByRole('button', { name: text.payNow })).toBeInTheDocument();
});

it('does not call a booking expired when its pay-by passed while the server holds it during a pause', async () => {
  wallet.view.mockResolvedValue(view({ payBy: past(), held: true, paymentsPaused: true }));
  mount();
  expect(await screen.findByText(text.paymentsPaused)).toBeInTheDocument();
  expect(screen.queryByText(text.holdExpired)).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: text.payNow })).not.toBeInTheDocument();
});

it('explains a held booking whose payment the provider is still confirming', async () => {
  wallet.view.mockResolvedValue(view({ payBy: past(), held: true, checkingPayment: true }));
  mount();
  expect(await screen.findByText(text.paymentHeld)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: text.payNow })).not.toBeInTheDocument();
});

it('still lets the customer go back to an open checkout before the pay-by time', async () => {
  wallet.view.mockResolvedValue(view({ checkingPayment: true }));
  mount();
  expect(await screen.findByRole('button', { name: text.payNow })).toBeInTheDocument();
});

it('shows a booking past its pay-by time that the server is not holding as expired', async () => {
  wallet.view.mockResolvedValue(view({ payBy: past() }));
  mount();
  expect(await screen.findByText(text.holdExpired)).toBeInTheDocument();
});

it('hides Pay now before the deadline during a server-only pause, then offers it again when the pause ends', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  wallet.view.mockResolvedValue(view({ paymentsPaused: true }));
  mount();
  expect(await screen.findByText(text.paymentsPaused)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: text.payNow })).not.toBeInTheDocument();
  wallet.view.mockResolvedValue(view());
  await act(async () => {});
  await act(async () => { vi.advanceTimersByTime(30000); });
  expect(await screen.findByRole('button', { name: text.payNow })).toBeInTheDocument();
});

it('trusts a refusal from the payment service over the booking view, then offers Pay again', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  wallet.view.mockResolvedValue(view());
  wallet.pay.mockRejectedValue(new Error('PAYMENTS_PAUSED'));
  mount();
  // Pay now stays disabled while the method list loads; a click then is ignored.
  const pay = await screen.findByRole('button', { name: text.payNow });
  await vi.waitFor(() => expect(pay).toBeEnabled());
  fireEvent.click(pay);
  expect(await screen.findByText(text.paymentsPaused)).toBeInTheDocument();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  await act(async () => {});
  await act(async () => { vi.advanceTimersByTime(30000); });
  expect(screen.getByText(text.paymentsPaused)).toBeInTheDocument();
  await act(async () => { vi.advanceTimersByTime(100000); });
  expect(await screen.findByRole('button', { name: text.payNow })).toBeInTheDocument();
});

it('shows a released booking as expired', async () => {
  wallet.view.mockResolvedValue(view({ state: 'expired', payBy: past() }));
  mount();
  expect(await screen.findByText(text.holdExpired)).toBeInTheDocument();
});

it('sends the picked MyFatoorah method with a pay-after-approval card payment', async () => {
  wallet.view.mockResolvedValue(view());
  wallet.methods.mockResolvedValue(['KNET', 'CARD']);
  wallet.pay.mockResolvedValue({ attempt: null });
  mount();
  fireEvent.click(await screen.findByLabelText(en.customerBooking.onlinePayment.methods.CARD));
  fireEvent.click(screen.getByRole('button', { name: text.payNow }));
  await vi.waitFor(() => expect(wallet.pay).toHaveBeenCalledWith(booking, 0, expect.any(String), 'en', 'CARD'));
});

it('lists provider methods, B-Wallet and split in one group, and a split pays the remainder with a chosen method', async () => {
  wallet.view.mockResolvedValue(view());
  wallet.methods.mockResolvedValue([{ code: 'KNET', currency: 'KWD', logo: null }, { code: 'CARD', currency: 'KWD', logo: null }]);
  wallet.pay.mockResolvedValue({ attempt: null });
  balance.fils = '2000';
  mount();
  const knet = await screen.findByRole('radio', { name: 'KNET' });
  expect(knet).toBeChecked();
  const group = screen.getByRole('group', { name: en.customerBooking.onlinePayment.selectTitle });
  expect(group).toContainElement(screen.getByRole('radio', { name: text.splitChoice }));
  expect(screen.queryByRole('radio', { name: text.walletOnly })).toBeNull(); // balance below the total
  fireEvent.click(screen.getByRole('radio', { name: text.splitChoice }));
  expect(knet).not.toBeChecked();
  const remainder = await screen.findByRole('group', { name: /remaining/ });
  fireEvent.click(within(remainder).getByRole('radio', { name: 'Visa / Mastercard' }));
  fireEvent.click(screen.getByRole('button', { name: text.payNow }));
  await vi.waitFor(() => expect(wallet.pay).toHaveBeenCalledWith(booking, 2000, expect.any(String), 'en', 'CARD'));
});
