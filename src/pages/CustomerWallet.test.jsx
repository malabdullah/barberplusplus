import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider } from 'react-i18next';
import i18next from 'i18next';
import en from '../i18n/locales/en.json';

const runtime = vi.hoisted(() => ({ onlinePaymentsEnabled: true }));
vi.mock('../lib/runtimeConfig', () => runtime);
const topup = vi.hoisted(() => vi.fn());
const methods = vi.hoisted(() => vi.fn());
vi.mock('../context/CustomerAuthContext', () => ({ useCustomerAuth: () => ({ customer: { id: 'c1' }, loading: false }) }));
vi.mock('../services/bWallet.service', () => ({
  walletAmountFils: value => (Number(value) * 1000) || null,
  walletTopupState: (...args) => topup(...args),
  walletTopupMethods: () => methods(),
  walletRpc: action => Promise.resolve(action === 'status' ? { enabled: true }
    : { balanceFils: '0', heldFils: '0', acceptPayments: true, expiryMonths: 12, transactions: [] }),
}));
vi.mock('../components/Customer/BookingPaymentReturn', () => ({ onlinePaymentLink: url => url || '' }));
import CustomerWallet from './CustomerWallet';

const text = en.bWallet;
let i18n;
beforeEach(async () => {
  runtime.onlinePaymentsEnabled = true; topup.mockReset(); methods.mockReset(); methods.mockResolvedValue([]); sessionStorage.clear();
  i18n = i18next.createInstance(); await i18n.init({ lng: 'en', resources: { en: { translation: en } }, interpolation: { escapeValue: false } });
});
afterEach(() => { cleanup(); vi.useRealTimers(); });
const mount = () => render(<I18nextProvider i18n={i18n}><MemoryRouter><CustomerWallet /></MemoryRouter></I18nextProvider>);

it('follows the server: no top-up form during a pause, and the form returns when it ends', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  topup.mockResolvedValue({ topup: null, paused: true });
  mount();
  expect(await screen.findByText(text.topupPaused)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: text.continue })).not.toBeInTheDocument();
  topup.mockResolvedValue({ topup: null, paused: false });
  await act(async () => {});
  await act(async () => { vi.advanceTimersByTime(60000); });
  expect(await screen.findByRole('button', { name: text.continue })).toBeInTheDocument();
  expect(screen.queryByText(text.topupPaused)).not.toBeInTheDocument();
});

it('offers top-ups when the server accepts them', async () => {
  topup.mockResolvedValue({ topup: null, paused: false });
  mount();
  expect(await screen.findByRole('button', { name: text.continue })).toBeInTheDocument();
});

it('lets the customer pick an enabled MyFatoorah method and sends it with the top-up', async () => {
  methods.mockResolvedValue([{ code: 'KNET', currency: 'KWD', logo: 'data:image/png;base64,iVBORw==' }, { code: 'CARD', currency: 'KWD', logo: null }, { code: 'APPLE_PAY', currency: 'KWD', logo: null }]);
  const assign = vi.fn();
  vi.stubGlobal('location', { ...window.location, assign });
  topup.mockImplementation(action => Promise.resolve(action === 'start'
    ? { topup: { id: 't1', state: 'pending', amountFils: '5000', checkoutUrl: 'https://demo.myfatoorah.com/x' }, paused: false }
    : { topup: null, paused: false }));
  mount();
  const card = await screen.findByLabelText(en.customerBooking.onlinePayment.methods.CARD);
  expect(screen.getByLabelText(en.customerBooking.onlinePayment.methods.KNET)).toBeChecked();
  // Apple Pay is hidden where the browser cannot use it.
  expect(screen.queryByLabelText(en.customerBooking.onlinePayment.methods.APPLE_PAY)).toBeNull();
  expect(screen.getByText(en.customerBooking.onlinePayment.selectTitle)).toBeInTheDocument();
  fireEvent.click(card);
  fireEvent.change(screen.getByLabelText(text.amount), { target: { value: '5' } });
  fireEvent.click(screen.getByRole('button', { name: en.customerBooking.onlinePayment.payNow }));
  await vi.waitFor(() => expect(topup).toHaveBeenCalledWith('start', expect.objectContaining({ amountFils: 5000, paymentMethod: 'CARD' })));
  vi.unstubAllGlobals();
});

it('shows no method picker when the list is unavailable and starts the top-up as before', async () => {
  methods.mockRejectedValue(new Error('down'));
  topup.mockImplementation(action => Promise.resolve(action === 'start'
    ? { topup: { id: 't1', state: 'failed', amountFils: '5000' }, paused: false } : { topup: null, paused: false }));
  mount();
  fireEvent.change(await screen.findByLabelText(text.amount), { target: { value: '5' } });
  expect(screen.queryByText(en.customerBooking.onlinePayment.selectTitle)).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: text.continue }));
  await vi.waitFor(() => expect(topup).toHaveBeenCalledWith('start', expect.not.objectContaining({ paymentMethod: expect.anything() })));
});

it('recovers when a pause starts just before Add money, without a reload', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  const saved = new Set();
  topup.mockImplementation((action, data) => {
    if (action === 'start') { return Promise.reject(new Error('WALLET_DISABLED')); }
    if (action === 'check') return saved.has(data.id) ? Promise.resolve({ topup: null, paused: false }) : Promise.reject(new Error('WALLET_NOT_FOUND'));
    return Promise.resolve({ topup: null, paused: false });
  });
  mount();
  fireEvent.change(await screen.findByLabelText(text.amount), { target: { value: '5' } });
  fireEvent.click(screen.getByRole('button', { name: text.continue }));
  expect(await screen.findByText(text.topupPaused)).toBeInTheDocument();
  expect(sessionStorage.length).toBe(0);
  await act(async () => {});
  await act(async () => { vi.advanceTimersByTime(60000); });
  expect(await screen.findByRole('button', { name: text.continue })).toBeInTheDocument();
});

it('forgets a saved top-up the server does not know and uses the latest state', async () => {
  sessionStorage.setItem('barber-test-wallet-topup:c1', '66666666-6666-4666-8666-666666666666');
  topup.mockImplementation(action => action === 'check' ? Promise.reject(new Error('WALLET_NOT_FOUND')) : Promise.resolve({ topup: null, paused: true }));
  mount();
  expect(await screen.findByText(text.topupPaused)).toBeInTheDocument();
  expect(sessionStorage.getItem('barber-test-wallet-topup:c1')).toBeNull();
});

it('keeps a saved top-up when its check fails for another reason', async () => {
  sessionStorage.setItem('barber-test-wallet-topup:c1', '66666666-6666-4666-8666-666666666666');
  topup.mockImplementation(action => action === 'check' ? Promise.reject(new Error('WALLET_UNAVAILABLE')) : Promise.resolve({ topup: null, paused: false }));
  mount();
  await screen.findByRole('heading', { name: text.title });
  await act(async () => {});
  expect(sessionStorage.getItem('barber-test-wallet-topup:c1')).toBe('66666666-6666-4666-8666-666666666666');
});
