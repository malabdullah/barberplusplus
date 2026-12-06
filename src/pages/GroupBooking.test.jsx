import React from 'react';
import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider } from 'react-i18next';
import i18next from 'i18next';
import en from '../i18n/locales/en.json';
import ar from '../i18n/locales/ar.json';
import GroupBooking from './GroupBooking';
import { customerBookingService } from '../services/customerBooking.service';
import { customerAuthService } from '../services/customerAuth.service';

vi.mock('../services/customerBooking.service', () => ({ customerBookingService: { getCatalog: vi.fn(), groupSlots: vi.fn(), groupBook: vi.fn(), accountProof: vi.fn() } }));
vi.mock('../services/customerAuth.service', () => ({ customerAuthService: { savedPeople: vi.fn(), savePerson: vi.fn() } }));
let signedIn = true;
vi.mock('../context/CustomerAuthContext', () => ({ useCustomerAuth: () => ({ customer: signedIn ? { id: 'customer-1', name: 'Mohammed' } : null, loading: false }) }));
vi.mock('../components/Public/PublicNavigationContext', () => ({ usePublicNavigationBusy: () => {} }));

const shop = 'a7340000-0000-4000-8000-000000000101';
const barber = 'a7340000-0000-4000-8000-000000000301';
const catalog = {
  branches: [{ id: shop, name: 'Group Shop' }],
  barbers: [{ id: barber, branchId: shop, name: 'Omar', serviceIds: ['cut', 'beard'], serviceDurations: {}, maxBookingDays: 30 }],
  services: [{ id: 'cut', branchId: shop, name: 'Haircut', duration: 30, price: 3 }, { id: 'beard', branchId: shop, name: 'Beard trim', duration: 15, price: 2 }],
};
const quote = { slots: ['09:00', '10:00'], people: [{ duration: 45, price: 5 }, { duration: 30, price: 3 }], duration: 75, price: 8, max_people: 4, booking_policy: { cancel_minutes: 60, reschedule_minutes: 60 } };
let i18n;
beforeEach(async () => {
  vi.resetAllMocks(); signedIn = true;
  customerBookingService.getCatalog.mockResolvedValue(catalog);
  customerAuthService.savedPeople.mockResolvedValue({ limit: 6, people: [{ id: 'p-ali', name: 'Ali' }] });
  customerBookingService.groupSlots.mockResolvedValue(quote);
  customerBookingService.accountProof.mockResolvedValue({ verification: 'signed-proof' });
  i18n = i18next.createInstance();
  await i18n.init({ lng: 'en', resources: { en: { translation: en }, ar: { translation: ar } }, interpolation: { escapeValue: false } });
});
afterEach(cleanup);
const mount = () => render(<I18nextProvider i18n={i18n}><MemoryRouter initialEntries={[`/book/group?shop=${shop}&barber=${barber}`]}><GroupBooking /></MemoryRouter></I18nextProvider>);
const add = (service, times = 1) => { for (let index = 0; index < times; index++) fireEvent.click(screen.getByRole('button', { name: `One more ${service}` })); };

it('books two haircuts and a beard trim for me and Ali, back to back', async () => {
  customerBookingService.groupBook.mockResolvedValue({ groupId: 'g', bookings: [
    { id: 'b1', time: '09:00', price: 5, status: 'confirmed', personName: null, services: [{ name: 'Haircut' }, { name: 'Beard trim' }] },
    { id: 'b2', time: '09:45', price: 3, status: 'confirmed', personName: 'Ali', services: [{ name: 'Haircut' }] }] });
  mount();
  await screen.findByRole('heading', { name: en.groupBooking.title });
  add('Haircut', 2); add('Beard trim');
  const selects = screen.getAllByRole('combobox');
  expect(selects).toHaveLength(3);
  expect(screen.getByLabelText('Haircut (2 of 2)')).toBe(selects[1]);
  fireEvent.change(selects[0], { target: { value: 'me' } });
  fireEvent.change(selects[1], { target: { value: 'p-ali' } });
  fireEvent.change(selects[2], { target: { value: 'me' } });
  expect(await screen.findByText('9:00 AM')).toBeInTheDocument();
  expect(customerBookingService.groupSlots).toHaveBeenLastCalledWith(expect.objectContaining({ branchId: shop, barberId: barber,
    people: [{ serviceIds: ['cut', 'beard'] }, { serviceIds: ['cut'] }] }));
  fireEvent.click(screen.getByLabelText('9:00 AM'));
  const review = screen.getByRole('heading', { name: en.groupBooking.reviewTitle }).closest('section');
  expect(within(review).getByText('Me (Mohammed)')).toBeInTheDocument();
  expect(within(review).getByText(/9:45 AM/)).toBeInTheDocument();
  // Pay at the shop is shown as the payment choice, with why online is missing.
  const payment = within(review).getByRole('group', { name: 'Payment' });
  expect(within(payment).getByRole('radio', { name: 'Pay at the shop' })).toBeChecked();
  expect(within(payment).getByText(en.groupBooking.onlineNotForGroups)).toBeInTheDocument();
  // The shop and barber can be saved to favourites from the review.
  expect(within(review).getByRole('button', { name: 'Omar favourite' })).toBeInTheDocument();
  expect(within(review).getByRole('button', { name: 'Group Shop favourite' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Book for 2 people' }));
  expect(await screen.findByRole('heading', { name: '2 appointments booked' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Omar favourite' })).toBeInTheDocument();
  expect(customerBookingService.groupBook).toHaveBeenCalledWith(expect.objectContaining({ time: '09:00', verification: 'signed-proof',
    people: [{ serviceIds: ['cut', 'beard'], name: null, expectedPrice: '5', expectedDuration: '45' }, { serviceIds: ['cut'], name: 'Ali', expectedPrice: '3', expectedDuration: '30' }] }));
});

it('explains a plan that is not a group yet, or gives one person the same service twice', async () => {
  mount();
  await screen.findByRole('heading', { name: en.groupBooking.title });
  add('Haircut', 2);
  const selects = screen.getAllByRole('combobox');
  fireEvent.change(selects[0], { target: { value: 'me' } });
  fireEvent.change(selects[1], { target: { value: 'me' } });
  expect(screen.getByText(en.groupBooking.errors.DUPLICATE_SERVICE)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'One fewer Haircut' }));
  expect(screen.getByText(en.groupBooking.errors.NEED_TWO)).toBeInTheDocument();
  expect(customerBookingService.groupSlots).not.toHaveBeenCalled();
});

it('adds a new person by name and saves it after booking when asked', async () => {
  customerBookingService.groupBook.mockResolvedValue({ groupId: 'g', bookings: [] });
  customerAuthService.savePerson.mockResolvedValue({ limit: 6, people: [] });
  mount();
  await screen.findByRole('heading', { name: en.groupBooking.title });
  add('Haircut', 2);
  const selects = screen.getAllByRole('combobox');
  fireEvent.change(selects[0], { target: { value: 'me' } });
  fireEvent.change(selects[1], { target: { value: 'add' } });
  fireEvent.change(screen.getByLabelText(en.groupBooking.newNameLabel), { target: { value: 'S' } });
  fireEvent.click(await screen.findByLabelText('10:00 AM'));
  const calls = customerBookingService.groupSlots.mock.calls.length;
  fireEvent.change(screen.getByLabelText(en.groupBooking.newNameLabel), { target: { value: '  Sara ' } });
  expect(customerBookingService.groupSlots).toHaveBeenCalledTimes(calls);
  expect(screen.getByLabelText('10:00 AM')).toBeChecked();
  fireEvent.click(screen.getByLabelText(en.groupBooking.saveToPeople));
  fireEvent.click(screen.getByRole('button', { name: 'Book for 2 people' }));
  await screen.findByRole('heading', { name: '0 appointments booked' });
  expect(customerBookingService.groupBook.mock.calls[0][0].people[1].name).toBe('Sara');
  expect(customerAuthService.savePerson).toHaveBeenCalledWith('Sara');
});

it('keeps the same checkout for a retry after an uncertain reply', async () => {
  const timeout = new Error('timed out'); timeout.name = 'TimeoutError';
  customerBookingService.groupBook.mockRejectedValueOnce(timeout).mockResolvedValueOnce({ groupId: 'g', bookings: [] });
  mount();
  await screen.findByRole('heading', { name: en.groupBooking.title });
  add('Haircut', 2);
  const selects = screen.getAllByRole('combobox');
  fireEvent.change(selects[0], { target: { value: 'me' } });
  fireEvent.change(selects[1], { target: { value: 'p-ali' } });
  fireEvent.click(await screen.findByLabelText('9:00 AM'));
  fireEvent.click(screen.getByRole('button', { name: 'Book for 2 people' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(en.groupBooking.errors.UNCERTAIN);
  expect(screen.getByLabelText(en.groupBooking.notesLabel)).toBeDisabled();
  expect(screen.getByLabelText('10:00 AM')).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: en.groupBooking.checkAgain }));
  await screen.findByRole('heading', { name: '0 appointments booked' });
  expect(customerBookingService.accountProof).toHaveBeenCalledTimes(1);
  expect(customerBookingService.groupBook.mock.calls[1][0]).toEqual(customerBookingService.groupBook.mock.calls[0][0]);
});

it('keeps the checkout and sends the customer to their appointments when a retry is refused by a changed shop policy', async () => {
  const timeout = new Error('timed out'); timeout.name = 'TimeoutError';
  customerBookingService.groupBook.mockRejectedValueOnce(timeout).mockRejectedValueOnce(new Error('GROUP_PAY_AT_SHOP_ONLY'));
  mount();
  await screen.findByRole('heading', { name: en.groupBooking.title });
  add('Haircut', 2);
  const selects = screen.getAllByRole('combobox');
  fireEvent.change(selects[0], { target: { value: 'me' } });
  fireEvent.change(selects[1], { target: { value: 'p-ali' } });
  fireEvent.click(await screen.findByLabelText('9:00 AM'));
  fireEvent.click(screen.getByRole('button', { name: 'Book for 2 people' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(en.groupBooking.errors.UNCERTAIN);
  fireEvent.click(screen.getByRole('button', { name: en.groupBooking.checkAgain }));
  expect(await screen.findByText(en.groupBooking.errors.UNCERTAIN_EXPIRED)).toBeInTheDocument();
  expect(screen.getByRole('link', { name: en.groupBooking.viewAppointments })).toHaveAttribute('href', '/customer/account');
  expect(screen.getByRole('button', { name: 'Book for 2 people' })).toBeDisabled();
  expect(screen.getByLabelText(en.groupBooking.notesLabel)).toBeDisabled();
  expect(customerBookingService.accountProof).toHaveBeenCalledTimes(1);
  expect(customerBookingService.groupBook).toHaveBeenCalledTimes(2);
});

it.each([['an error page', 'UNAVAILABLE'], ['an unknown code', 'SOMETHING_NEW']])('keeps the checkout when the first reply is %s', async (_label, code) => {
  customerBookingService.groupBook.mockRejectedValueOnce(new Error(code)).mockResolvedValueOnce({ groupId: 'g', bookings: [] });
  mount();
  await screen.findByRole('heading', { name: en.groupBooking.title });
  add('Haircut', 2);
  const selects = screen.getAllByRole('combobox');
  fireEvent.change(selects[0], { target: { value: 'me' } });
  fireEvent.change(selects[1], { target: { value: 'p-ali' } });
  fireEvent.click(await screen.findByLabelText('9:00 AM'));
  fireEvent.click(screen.getByRole('button', { name: 'Book for 2 people' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(en.groupBooking.errors.UNCERTAIN);
  expect(screen.getByLabelText('10:00 AM')).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: en.groupBooking.checkAgain }));
  await screen.findByRole('heading', { name: '0 appointments booked' });
  expect(customerBookingService.accountProof).toHaveBeenCalledTimes(1);
  expect(customerBookingService.groupBook.mock.calls[1][0]).toEqual(customerBookingService.groupBook.mock.calls[0][0]);
});

it('shows a first-attempt payment refusal plainly and allows a fresh checkout', async () => {
  customerBookingService.groupBook.mockRejectedValueOnce(new Error('GROUP_PAY_AT_SHOP_ONLY')).mockResolvedValueOnce({ groupId: 'g', bookings: [] });
  mount();
  await screen.findByRole('heading', { name: en.groupBooking.title });
  add('Haircut', 2);
  const selects = screen.getAllByRole('combobox');
  fireEvent.change(selects[0], { target: { value: 'me' } });
  fireEvent.change(selects[1], { target: { value: 'p-ali' } });
  fireEvent.click(await screen.findByLabelText('9:00 AM'));
  fireEvent.click(screen.getByRole('button', { name: 'Book for 2 people' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(en.groupBooking.errors.GROUP_PAY_AT_SHOP_ONLY);
  expect(screen.getByRole('button', { name: 'Book for 2 people' })).not.toBeDisabled();
});

it('asks guests to sign in and renders right to left in Arabic', async () => {
  signedIn = false;
  await i18n.changeLanguage('ar');
  mount();
  expect(await screen.findByRole('heading', { name: ar.groupBooking.signInTitle })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: ar.groupBooking.signInTitle }).closest('.customer-booking')).toHaveAttribute('dir', 'rtl');
});
