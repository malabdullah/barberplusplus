import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider } from 'react-i18next';
import i18next from 'i18next';
import en from '../i18n/locales/en.json';

const runtime = vi.hoisted(() => ({ onlinePaymentsEnabled: true }));
vi.mock('../lib/runtimeConfig', () => runtime);
const topup = vi.hoisted(() => vi.fn());
vi.mock('../context/CustomerAuthContext', () => ({ useCustomerAuth: () => ({ customer: { id: 'c1' }, loading: false }) }));
vi.mock('../services/bWallet.service', () => ({
  walletAmountFils: () => null,
  walletTopupState: (...args) => topup(...args),
  walletRpc: action => Promise.resolve(action === 'status' ? { enabled: true }
    : { balanceFils: '0', heldFils: '0', acceptPayments: true, expiryMonths: 12, transactions: [] }),
}));
vi.mock('../components/Customer/BookingPaymentReturn', () => ({ onlinePaymentLink: url => url || '' }));
import CustomerWallet from './CustomerWallet';

const text = en.bWallet;
let i18n;
beforeEach(async () => {
  runtime.onlinePaymentsEnabled = true; topup.mockReset(); sessionStorage.clear();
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
