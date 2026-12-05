import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import i18next from 'i18next';
import en from '../../i18n/locales/en.json';
import PaymentMethodPicker, { applePayAvailable, googlePayAvailable, useChosenMethod, usePaymentMethods } from './PaymentMethodPicker';

const names = en.customerBooking.onlinePayment.methods;
let i18n;
beforeEach(async () => {
  i18n = i18next.createInstance(); await i18n.init({ lng: 'en', resources: { en: { translation: en } }, interpolation: { escapeValue: false } });
});
afterEach(() => { cleanup(); delete window.ApplePaySession; });

function Harness({ load, enabled = true, onPick = () => {} }) {
  const methods = usePaymentMethods(load, enabled);
  const [value, setValue] = useChosenMethod(methods);
  return <I18nextProvider i18n={i18n}>
    <PaymentMethodPicker methods={methods} value={value} onChange={method => { setValue(method); onPick(method); }} />
    <output>{value || 'none'}</output>
  </I18nextProvider>;
}

it('defaults to the first offered method and follows the customer pick', async () => {
  const pick = vi.fn();
  render(<Harness load={() => Promise.resolve(['KNET', 'CARD', 'GOOGLE_PAY'])} onPick={pick} />);
  expect(await screen.findByLabelText(names.KNET)).toBeChecked();
  fireEvent.click(screen.getByLabelText(names.GOOGLE_PAY));
  expect(pick).toHaveBeenCalledWith('GOOGLE_PAY');
  expect(screen.getByText('GOOGLE_PAY')).toBeInTheDocument();
});

it('offers Apple Pay only where the browser can use it', async () => {
  window.ApplePaySession = { canMakePayments: () => true };
  expect(applePayAvailable()).toBe(true);
  render(<Harness load={() => Promise.resolve(['APPLE_PAY', 'KNET'])} />);
  expect(await screen.findByLabelText(names.APPLE_PAY)).toBeInTheDocument();
  window.ApplePaySession = { canMakePayments: () => { throw new Error('insecure'); } };
  expect(applePayAvailable()).toBe(false);
});

it('shows each method as a row with its logo or badge and currency, and drops unsafe entries', async () => {
  const { container } = render(<Harness load={() => Promise.resolve([
    { code: 'KNET', currency: 'KWD', logo: 'data:image/png;base64,iVBORw==' },
    { code: 'CARD', currency: 'kwd', logo: 'https://evil.test/x.png' },
    { code: 'KNET', currency: 'KWD', logo: null },
    { code: 'AMEX', currency: 'USD', logo: null },
    null,
  ])} />);
  expect(await screen.findByText(en.customerBooking.onlinePayment.selectTitle)).toBeInTheDocument();
  expect(screen.getAllByRole('radio').filter(radio => !radio.disabled)).toHaveLength(2);
  const images = container.querySelectorAll('img');
  expect(images).toHaveLength(1);
  expect(images[0].getAttribute('src')).toBe('data:image/png;base64,iVBORw==');
  expect(screen.getByText('VISA')).toBeInTheDocument();
  expect(screen.getAllByText('KWD')).toHaveLength(2);
  expect(screen.getByLabelText('KNET').closest('label')).toHaveClass('pm-selected');
});

it('renders nothing and chooses nothing when the list fails, is malformed or is not wanted', async () => {
  const load = vi.fn(() => Promise.reject(new Error('down')));
  const { unmount } = render(<Harness load={load} />);
  await vi.waitFor(() => expect(load).toHaveBeenCalled());
  expect(screen.queryByRole('radio')).toBeNull(); expect(screen.getByText('none')).toBeInTheDocument();
  unmount();
  render(<Harness load={() => Promise.resolve({ methods: 'KNET' })} />);
  await Promise.resolve();
  expect(screen.queryByRole('radio')).toBeNull();
  cleanup();
  const unused = vi.fn(() => Promise.resolve(['KNET']));
  render(<Harness load={unused} enabled={false} />);
  expect(unused).not.toHaveBeenCalled();
});

it('greys out a method switched off for the business, and it can never be chosen', async () => {
  const pick = vi.fn();
  render(<Harness load={() => Promise.resolve(['CARD'])} onPick={pick} />);
  expect(await screen.findByLabelText(names.CARD)).toBeChecked();
  const knet = screen.getByLabelText(names.KNET);
  expect(knet).toBeDisabled();
  fireEvent.click(knet);
  expect(pick).not.toHaveBeenCalled();
  expect(screen.getByText('CARD')).toBeInTheDocument();
  expect(screen.getByLabelText(names.GOOGLE_PAY)).toBeDisabled();
  // Apple Pay cannot be used in this browser, so it is not shown at all.
  expect(screen.queryByLabelText(names.APPLE_PAY)).toBeNull();
  // Offered methods come first, so the default is the top row; switched-off ones follow.
  expect(screen.getAllByRole('radio').map(radio => radio.value)).toEqual(['CARD', 'KNET', 'GOOGLE_PAY']);
});

it('hides Google Pay on an iPhone or iPad, even when the account offers it', async () => {
  const agent = vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)');
  try {
    expect(googlePayAvailable()).toBe(false);
    render(<Harness load={() => Promise.resolve(['KNET', 'GOOGLE_PAY'])} />);
    expect(await screen.findByLabelText(names.KNET)).toBeChecked();
    expect(screen.queryByLabelText(names.GOOGLE_PAY)).toBeNull();
  } finally { agent.mockRestore(); }
  expect(googlePayAvailable()).toBe(true);
});

it('lists offered methods first in a fixed order and defaults to the top one, whatever order the server uses', async () => {
  window.ApplePaySession = { canMakePayments: () => true };
  render(<Harness load={() => Promise.resolve(['GOOGLE_PAY', 'APPLE_PAY', 'CARD'])} />);
  expect(await screen.findByLabelText(names.CARD)).toBeChecked();
  expect(screen.getAllByRole('radio').map(radio => radio.value)).toEqual(['CARD', 'APPLE_PAY', 'GOOGLE_PAY', 'KNET']);
  expect(screen.getAllByRole('radio')[0]).toBeChecked();
  expect(screen.getByLabelText(names.KNET)).toBeDisabled();
});

it('treats an iPad that reports itself as a Mac as an iPad', () => {
  const agent = vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari');
  Object.defineProperty(navigator, 'maxTouchPoints', { value: 5, configurable: true });
  try { expect(googlePayAvailable()).toBe(false); } finally { agent.mockRestore(); delete navigator.maxTouchPoints; }
  expect(googlePayAvailable()).toBe(true);
});
