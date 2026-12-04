import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import '../../i18n';
vi.mock('../../lib/runtimeConfig', () => ({ subscriptionPaymentsEnabled: true, appConfig: { environment: 'cloud-test', cloudTestProjectRef: 'qvkucvcjmojjbphlzlks', appUrl: 'https://barber-test.alabdullah-cs.workers.dev' } }));
vi.mock('../../lib/supabase', () => ({ supabase: { auth: { getSession: async () => ({ data: { session: { access_token: 'test-session' } } }) } } }));
import MyFatoorahTestCheckout from './MyFatoorahTestCheckout';
const business = { id: 'demo', count: 0, frequency: 'monthly', paidCapacity: 0 };
const onEligible = vi.fn();
const onPaid = vi.fn();
function open() { render(<MemoryRouter><MyFatoorahTestCheckout business={business} money={f => `KD ${(f / 1000).toFixed(3)}`} date={String} onEligible={onEligible} onPaid={onPaid}/></MemoryRouter>); }
const listed = [{ code: 'KNET', currency: 'KWD', logo: null }, { code: 'CARD', currency: 'KWD', logo: null }, { code: 'GOOGLE_PAY', currency: 'KWD', logo: null }];
function reply(methods) {
  return vi.fn(async (_url, options) => {
    const { action } = JSON.parse(options.body);
    if (action === 'read') return Response.json({ eligible: true });
    if (action === 'methods') return methods ? Response.json({ methods }) : Response.json({ error: 'MYFATOORAH_UNAVAILABLE' }, { status: 503 });
    return Response.json({ totalFils: 15000, subtotalFils: 30000, discountFils: 15000 });
  });
}
beforeEach(() => {
  vi.stubGlobal('fetch', reply(listed));
  onEligible.mockClear(); onPaid.mockClear();
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
it('quotes the selected sandbox method and editable discount using the manager session', async () => {
  open(); await screen.findByRole('region', { name: 'MyFatoorah checkout' });
  const methods = await screen.findByRole('group', { name: 'Select payment method' });
  expect(screen.getAllByRole('radio').map(radio => radio.value)).toEqual(['KNET', 'CARD', 'GOOGLE_PAY']);
  expect(screen.getByRole('radio', { name: 'KNET' })).toBeChecked();
  expect(methods).toBeVisible();
  fireEvent.click(screen.getByRole('radio', { name: 'Google Pay' }));
  fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '3' } });
  fireEvent.change(screen.getByRole('textbox', { name: 'Discount code' }), { target: { value: 'MYFTEST50' } });
  fireEvent.click(screen.getByRole('button', { name: 'Review total' }));
  await screen.findByRole('button', { name: 'Pay with MyFatoorah (Test)' });
  expect(fetch).toHaveBeenLastCalledWith('/test-api/myfatoorah-subscription', expect.objectContaining({
    headers: expect.objectContaining({ Authorization: 'Bearer test-session' }),
    body: JSON.stringify({ count: 3, frequency: 'monthly', code: 'MYFTEST50', paymentMethod: 'GOOGLE_PAY', action: 'quote', businessId: 'demo' }),
  }));
  expect(screen.getAllByText('KD 15.000').length).toBeGreaterThan(0);
  fireEvent.click(screen.getByRole('radio', { name: 'KNET' }));
  expect(screen.queryByRole('button', { name: 'Pay with MyFatoorah (Test)' })).toBeNull();
});
it('offers KNET and card when the account list cannot be read', async () => {
  vi.stubGlobal('fetch', reply(null));
  open();
  await screen.findByRole('group', { name: 'Select payment method' });
  expect(screen.getAllByRole('radio').map(radio => radio.value)).toEqual(['KNET', 'CARD']);
  fireEvent.click(screen.getByRole('radio', { name: 'Visa / Mastercard' }));
  fireEvent.click(screen.getByRole('button', { name: 'Review total' }));
  await screen.findByRole('button', { name: 'Pay with MyFatoorah (Test)' });
  expect(JSON.parse(fetch.mock.calls.at(-1)[1].body)).toMatchObject({ action: 'quote', paymentMethod: 'CARD' });
});
it('waits for the method list before a total can be reviewed', async () => {
  let finish;
  vi.stubGlobal('fetch', vi.fn(async (_url, options) => JSON.parse(options.body).action === 'read'
    ? Response.json({ eligible: true }) : new Promise(resolve => { finish = () => resolve(Response.json({ methods: listed })); })));
  open();
  await screen.findByText('Loading payment methods…');
  expect(screen.getByRole('button', { name: 'Review total' })).toBeDisabled();
  finish();
  await waitFor(() => expect(screen.getByRole('button', { name: 'Review total' })).toBeEnabled());
});
it('does not show the pilot for an unallowlisted business', async () => {
  fetch.mockResolvedValue(Response.json({ eligible: false })); open();
  await waitFor(() => expect(fetch).toHaveBeenCalled());
  expect(screen.queryByRole('region')).toBeNull();
});
it('shows a cancelled transaction as retryable on the same invoice', async () => {
  fetch.mockResolvedValue(Response.json({ eligible: true, attempt: { id: 'attempt', state: 'pending', paymentOutcome: 'cancelled', checkoutUrl: 'https://demo.myfatoorah.com/KWT/ie/test', quote: { totalFils: 5000, count: 3, frequency: 'monthly' } } }));
  open();
  expect(await screen.findByText('Payment was cancelled. You can try again using the same checkout.')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Return to MyFatoorah' })).toBeEnabled();
});
it('explains a method switched off since the list loaded', async () => {
  const base = reply(listed);
  vi.stubGlobal('fetch', vi.fn(async (url, options) => JSON.parse(options.body).action === 'quote'
    ? Response.json({ error: 'MYFATOORAH_METHOD_DISABLED' }, { status: 409 }) : base(url, options)));
  open();
  await screen.findByRole('group', { name: 'Select payment method' });
  fireEvent.click(screen.getByRole('button', { name: 'Review total' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('This payment method is not available right now. Choose another one.');
});
