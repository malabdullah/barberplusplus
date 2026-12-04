import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import i18next from 'i18next';
import en from '../../i18n/locales/en.json';
import PaymentMethodPicker, { PaymentCard, ProviderOptions, applePayAvailable, useChosenMethod, usePaymentMethods } from './PaymentMethodPicker';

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
  expect(screen.getAllByRole('radio')).toHaveLength(2);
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

it('shares one loading, rows and fallback behaviour for cards that mix providers with other rows', () => {
  const list = [{ code: 'KNET', currency: 'KWD' }, { code: 'CARD', currency: 'KWD' }];
  const select = vi.fn();
  const fallback = { id: 'online', onSelect: vi.fn() };
  const view = status => <I18nextProvider i18n={i18n}><PaymentCard name="pay">
    <ProviderOptions methods={status === 'ready' ? list : []} status={status} name="pay" value="CARD" onSelect={select} fallback={fallback} />
  </PaymentCard></I18nextProvider>;
  const { rerender } = render(view('loading'));
  expect(screen.getByRole('status')).toHaveTextContent(en.customerBooking.onlinePayment.methodsLoading);
  expect(screen.queryByRole('radio')).toBeNull();
  rerender(view('ready'));
  expect(screen.getByLabelText(names.CARD)).toBeChecked();
  fireEvent.click(screen.getByLabelText(names.KNET));
  expect(select).toHaveBeenCalledWith('KNET');
  rerender(view('unavailable'));
  expect(screen.getAllByRole('radio').map(radio => radio.value)).toEqual(['online']);
  expect(screen.getByText(en.customerBooking.onlinePayment.methodsUnavailable)).toBeInTheDocument();
});

it('shows the loading or unavailable line in place of an empty card when given a status', () => {
  const view = status => <I18nextProvider i18n={i18n}><PaymentMethodPicker methods={[]} value="" onChange={() => {}} status={status} /></I18nextProvider>;
  const { rerender, container } = render(view('loading'));
  expect(screen.getByRole('status')).toHaveTextContent(en.customerBooking.onlinePayment.methodsLoading);
  rerender(view('unavailable'));
  expect(screen.getByRole('status')).toHaveTextContent(en.customerBooking.onlinePayment.methodsUnavailable);
  rerender(view('idle'));
  expect(container).toBeEmptyDOMElement();
});
