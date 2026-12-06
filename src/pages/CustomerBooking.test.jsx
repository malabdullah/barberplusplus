import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider } from 'react-i18next';
import i18next from 'i18next';
import en from '../i18n/locales/en.json';
import ar from '../i18n/locales/ar.json';
import { CustomerBookingCheckout as CustomerBooking } from './CustomerBooking';
import { addBookingDays, getKuwaitDate } from '../utils/customerBooking';
import { customerBookingService } from '../services/customerBooking.service';
import { rebookingDraft } from '../utils/customerRebooking';
import { readBookingDraft, rememberBookingReturn, saveBookingDraft } from '../utils/customerBookingDraft';

const favouritesState = vi.hoisted(() => ({ items: [] }));
const runtime = vi.hoisted(() => ({ onlinePaymentsEnabled: false }));
vi.mock('../lib/runtimeConfig', () => runtime);
vi.mock('../services/bWallet.service', () => ({ walletRpc: vi.fn(), walletBooking: vi.fn(), walletAmountFils: () => null }));
vi.mock('../context/CustomerFavouritesContext', () => ({ useCustomerFavourites: () => ({ items: favouritesState.items, loading: false, busy: false, toggle: vi.fn() }) }));
const customerState = vi.hoisted(() => ({ customer: null, updateProfile: vi.fn() }));
vi.mock('../context/CustomerAuthContext', () => ({ useCustomerAuth: () => ({ customer: customerState.customer, loading: false, refresh: vi.fn(), updateProfile: customerState.updateProfile }) }));
vi.mock('../context/AppContext', () => ({ useApp: () => ({ setLanguage: vi.fn() }) }));
vi.mock('../services/customerBooking.service', () => ({ customerBookingService: { packages: vi.fn(), getCatalog: vi.fn(), confirmPhone: vi.fn(), checkoutPolicy: vi.fn(), phoneConfig: vi.fn(), accountProof: vi.fn(), getSlots: vi.fn(), guestProof: vi.fn(), requestCode: vi.fn(), verifyCode: vi.fn(), claim: vi.fn(), book: vi.fn(), onlinePaymentMethods: vi.fn(), startOnlinePayment: vi.fn() } }));
const catalog = {
  branches: [{ id: 'branch', name: 'Seafront shop', city: 'Kuwait City', address: 'Waterfront' }, { id: 'other', name: 'Salmiya shop', city: 'Salmiya' }],
  barbers: [{ id: 'omar', branchId: 'branch', name: 'Omar', serviceIds: ['hair', 'wash'], maxBookingDays: 30 }, { id: 'ali', branchId: 'branch', name: 'Ali', serviceIds: ['beard'], maxBookingDays: 30 }],
  services: [{ id: 'wash', branchId: 'branch', name: 'Hair wash', duration: 15, price: 2 }, { id: 'hair', branchId: 'branch', name: 'Haircut', duration: 30, price: 5 }, { id: 'beard', branchId: 'branch', name: 'Beard trim', duration: 15, price: 3 }],
};
const receipt = { id: 'saved', reference: 'TESTREF', branchName: 'Seafront shop', barberName: 'Omar', date: '2026-10-31', time: '10:00', duration: 30, price: 5, services: [{ name: 'Haircut' }] };
vi.mock('../services/bookingShare.service', () => ({ bookingShareService: { create: vi.fn(), revoke: vi.fn(), view: vi.fn() } }));
let i18n;
beforeEach(async () => {
  vi.resetAllMocks();
  sessionStorage.clear(); localStorage.clear();
  customerState.customer = null;
  runtime.onlinePaymentsEnabled = false;
  favouritesState.items = [];
  customerState.updateProfile.mockResolvedValue({});
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  customerBookingService.packages.mockResolvedValue([]);
  customerBookingService.getCatalog.mockResolvedValue(catalog);
  customerBookingService.phoneConfig.mockResolvedValue(null);
  customerBookingService.checkoutPolicy.mockImplementation(async () => ({phone:await customerBookingService.phoneConfig(),checkoutPolicy:'standard'}));
  customerBookingService.accountProof.mockResolvedValue({ verification: 'account-proof' });
  customerBookingService.getSlots.mockResolvedValue({ slots: ['10:00', '10:30'] });
  customerBookingService.guestProof.mockResolvedValue({ verification: 'verified' });
  customerBookingService.requestCode.mockResolvedValue({ challenge: 'challenge', testCode: '123456' });
  customerBookingService.verifyCode.mockResolvedValue({ verification: 'verified' });
  customerBookingService.book.mockResolvedValue(receipt);
  i18n = i18next.createInstance();
  await i18n.init({ lng: 'en', resources: { en: { translation: en }, ar: { translation: ar } }, interpolation: { escapeValue: false } });
  render(<I18nextProvider i18n={i18n}><MemoryRouter><CustomerBooking /></MemoryRouter></I18nextProvider>);
  await screen.findByLabelText('City');
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
const click = name => fireEvent.click(screen.getAllByRole('button', { name, exact: true }).find(button => !button.disabled));
const heading = () => screen.getByRole('heading', { level: 1 });
const changeCity = city => {
  fireEvent.focus(screen.getByLabelText('City'));
  fireEvent.click(screen.getByRole('option', { name: city, exact: true }));
};

it('places available cities inside translated governorate headings', async () => {
  fireEvent.focus(screen.getByLabelText('City'));
  expect(screen.getByRole('group', { name: 'Al Asimah (Capital)' })).toContainElement(screen.getByRole('option', { name: 'Kuwait City' }));
  expect(screen.getByRole('group', { name: 'Hawalli' })).toContainElement(screen.getByRole('option', { name: 'Salmiya' }));
  await i18n.changeLanguage('ar');
  await waitFor(() => expect(screen.getByRole('group', { name: 'العاصمة' })).toContainElement(screen.getByRole('option', { name: 'مدينة الكويت' })));
  expect(screen.getByRole('group', { name: 'حولي' })).toContainElement(screen.getByRole('option', { name: 'السالمية' }));
});
async function chooseAppointment(date) {
  changeCity('Kuwait City');
  expect(screen.queryByText('Salmiya shop')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('radio', { name: /Seafront/ }));
  expect(heading()).toHaveTextContent('Book your appointment');
  expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('radio', { name: /Omar/ }));
  expect(screen.queryByText('Beard trim')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('checkbox', { name: /Haircut/ }));
  expect(screen.getByLabelText('Select a date')).not.toBeVisible();
  await waitFor(() => expect(screen.getByRole('button', { name: 'Continue to date & time', exact: true })).toBeEnabled());
  click('Continue to date & time');
  if (date) fireEvent.change(screen.getByLabelText('Select a date'), { target: { value: date } });
  expect(heading()).toHaveTextContent('Book your appointment');
  expect(screen.queryByLabelText('Your name')).not.toBeInTheDocument();
  fireEvent.click(await screen.findByRole('radio', { name: /10:00/ }));
  expect(heading()).toHaveTextContent('Book your appointment');
  expect(screen.queryByLabelText('Your name')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Confirm booking' })).not.toBeInTheDocument();
  click('Continue as guest');
  expect(screen.getByLabelText('Your name')).toBeVisible();
}
async function requestVerification() {
  fireEvent.change(screen.getByLabelText('Your name'), { target: { value: 'Test Customer' } });
  fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'guest@example.test' } });
  fireEvent.change(screen.getByLabelText('Phone number (optional)'), { target: { value: '5000-0099' } });
}

describe('one-page guest booking', () => {
  it('guides city through confirmation on one page and verifies and confirms inline', async () => {
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Search shops')).not.toBeVisible();
    expect(screen.getByRole('button', { name: 'Find shops' })).toBeDisabled();
    await chooseAppointment();
    expect(screen.getByRole('region', { name: 'Booking summary' })).toHaveTextContent('Haircut');
    // Saving favourites from the review is for signed-in customers only.
    expect(screen.queryByRole('heading', { name: 'Save for next time' })).not.toBeInTheDocument();
    await requestVerification();
    expect(heading()).toHaveTextContent('Book your appointment');
    expect(customerBookingService.book).not.toHaveBeenCalled();
    click('Confirm booking');
    await screen.findByText('TESTREF');
    expect(customerBookingService.guestProof).toHaveBeenCalledTimes(1);
    expect(customerBookingService.book).toHaveBeenCalledWith(expect.objectContaining({ branchId: 'branch', barberId: 'omar', serviceIds: ['hair'], verification: 'verified', time: '10:00' }));
  });
  it.each([true, false])('opens guest checkout when online payment is available, with pay at shop allowed %s', async payAtShop => {
    runtime.onlinePaymentsEnabled = true;
    customerBookingService.getSlots.mockResolvedValue({
      slots: ['10:00'], online_payment: true, wallet_payment: true, pay_at_shop: payAtShop,
    });
    await chooseAppointment(addBookingDays(getKuwaitDate(), 2));
    // No method list here: the clear fallback row is offered.
    expect(await screen.findByRole('radio', { name: 'Pay online (Test)' })).toBeInTheDocument();
    expect(screen.queryByRole('radio', { name: 'B-Wallet', exact: true })).not.toBeInTheDocument();
    if (payAtShop) expect(screen.getByRole('radio', { name: 'Pay at the shop' })).toBeChecked();
    else expect(screen.getByRole('radio', { name: 'Pay online (Test)' })).toBeChecked();
  });
  it('offers only pay at the shop when online payments are off, even if the server offers them (Live or paused)', async () => {
    runtime.onlinePaymentsEnabled = false;
    customerBookingService.getSlots.mockResolvedValue({
      slots: ['10:00'], online_payment: true, wallet_payment: true, approval_payment: true, pay_at_shop: true,
    });
    await chooseAppointment(addBookingDays(getKuwaitDate(), 2));
    expect(screen.queryByRole('radio', { name: 'Pay online (Test)' })).not.toBeInTheDocument();
    expect(screen.queryByRole('radio', { name: 'B-Wallet', exact: true })).not.toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Pay at the shop' })).toBeChecked();
    // The online methods are listed but switched off, and nothing asks the server for them.
    for (const name of ['KNET', 'Visa / Mastercard', 'Google Pay']) {
      const row = screen.getByRole('radio', { name });
      expect(row).toBeDisabled();
      expect(row).not.toBeChecked();
      fireEvent.click(row);
      expect(row).not.toBeChecked();
    }
    expect(screen.queryByRole('radio', { name: 'Apple Pay' })).not.toBeInTheDocument();
    expect(screen.getByText(en.customerBooking.onlinePayment.unavailableNote)).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Pay at the shop' })).toBeChecked();
    expect(customerBookingService.onlinePaymentMethods).not.toHaveBeenCalled();
    await requestVerification();
    click('Confirm booking');
    await screen.findByText('TESTREF');
    expect(customerBookingService.startOnlinePayment).not.toHaveBeenCalled();
  });
  it('shows the online methods switched off while the server pauses payments at a shop that also takes pay at the shop', async () => {
    runtime.onlinePaymentsEnabled = true;
    customerBookingService.getSlots.mockResolvedValue({
      slots: ['10:00'], online_payment: false, wallet_payment: false, approval_payment: false, pay_at_shop: true, payments_paused: true,
    });
    await chooseAppointment(addBookingDays(getKuwaitDate(), 2));
    expect(screen.getByRole('radio', { name: 'Pay at the shop' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'KNET' })).toBeDisabled();
    expect(customerBookingService.onlinePaymentMethods).not.toHaveBeenCalled();
  });
  it('tells customers of an online-only shop that online payment is temporarily unavailable during a pause', async () => {
    runtime.onlinePaymentsEnabled = true;
    customerBookingService.getSlots.mockResolvedValue({
      slots: ['10:00'], online_payment: false, wallet_payment: false, approval_payment: false, pay_at_shop: false, payments_paused: true,
    });
    await chooseAppointment(addBookingDays(getKuwaitDate(), 2));
    expect(screen.getByText(en.customerBooking.errors.PAYMENTS_PAUSED)).toBeInTheDocument();
    expect(screen.queryByText('Pay at the shop')).not.toBeInTheDocument();
  });
  it('resets the branch and appointment when changing city, and supports search and empty results', async () => {
    await chooseAppointment(); click('Edit: Shop');
    fireEvent.change(screen.getByLabelText('Search shops'), { target: { value: 'missing' } });
    expect(screen.getByText('No shops found')).toBeInTheDocument();
    click('Clear search');
    click('Edit: Choose your city');
    changeCity('Salmiya');
    expect(screen.queryByText('Seafront shop')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Continue to barber' })).toBeDisabled();
    fireEvent.click(screen.getByRole('radio', { name: /Salmiya/ }));
    expect(screen.getByText('No barbers available')).toBeInTheDocument();
    expect(screen.queryByText('Haircut')).not.toBeInTheDocument();
  });
  it('clears incompatible services and time when choosing another barber', async () => {
    await chooseAppointment(); click('Edit: Barber');
    fireEvent.click(screen.getByRole('radio', { name: /Ali/ }));
    expect(screen.getByRole('checkbox', { name: /Beard trim/ })).not.toBeChecked();
    expect(screen.queryByRole('checkbox', { name: /Haircut/ })).not.toBeInTheDocument();
    expect(screen.getByLabelText('Select a date')).not.toBeVisible();
    expect(screen.getByRole('button', { name: 'Continue to date & time' })).toBeDisabled();
  });
  it('validates guest details before requesting a booking proof', async () => {
    await chooseAppointment(); click('Confirm booking');
    expect(screen.getByText(en.customerBooking.nameError)).toBeInTheDocument();
    expect(customerBookingService.guestProof).not.toHaveBeenCalled();
    expect(customerBookingService.book).not.toHaveBeenCalled();
  });
  it('retains the verified identity for an idempotent retry after an uncertain network failure', async () => {
    await chooseAppointment(); await requestVerification();
    customerBookingService.book.mockRejectedValueOnce(new Error('UNAVAILABLE'));
    click('Confirm booking');
    await screen.findByRole('alert');
    click('Confirm booking'); await screen.findByText('TESTREF');
    expect(customerBookingService.guestProof).toHaveBeenCalledTimes(1);
    expect(customerBookingService.book.mock.calls[0][0]).toEqual(customerBookingService.book.mock.calls[1][0]);
  });
  it('returns a slot conflict to the time section with details and verification preserved', async () => {
    await chooseAppointment(); await requestVerification();
    customerBookingService.book.mockRejectedValueOnce(new Error('SLOT_UNAVAILABLE'));
    click('Confirm booking');
    expect(await screen.findByRole('alert')).toHaveTextContent(en.customerBooking.errors.SLOT_UNAVAILABLE);
    expect(section('Date & time')).toContainElement(screen.getByRole('alert'));
    expect(heading()).toHaveTextContent('Book your appointment');
    expect(screen.getByRole('button', { name: 'Continue to your details' })).toBeDisabled();
    fireEvent.click(await screen.findByRole('radio', { name: /10:30/ }));
    expect(screen.getByLabelText('Your name')).toHaveValue('Test Customer');
    click('Confirm booking'); await screen.findByText('TESTREF');
    expect(customerBookingService.guestProof).toHaveBeenCalledTimes(1);
    expect(customerBookingService.book.mock.calls[1][0].time).toBe('10:30');
  });
  it('renders Arabic copy and RTL direction with the same six-section order', async () => {
    await i18n.changeLanguage('ar');
    await waitFor(() => expect(heading()).toHaveTextContent(ar.customerBooking.onePage.title));
    expect(heading().closest('.customer-booking')).toHaveAttribute('dir', 'rtl');
    expect(screen.getByRole('button', { name: ar.customerBooking.continue.branch })).toBeDisabled();
  });
});

it('restores the appointment after account sign-in and confirms without another phone code', async () => {
  await chooseAppointment();
  cleanup();
  customerState.customer = { id: 'customer', name: 'Account Customer', countryCode: '+965', phone: '50000099' };
  render(<I18nextProvider i18n={i18n}><MemoryRouter><CustomerBooking /></MemoryRouter></I18nextProvider>);
  await screen.findByText('Account Customer');
  expect(screen.queryByLabelText('Mobile number')).not.toBeInTheDocument();
  await waitFor(() => expect(screen.getByRole('button', { name: 'Confirm booking' })).toBeEnabled());
  click('Confirm booking'); await screen.findByText('TESTREF');
  expect(customerBookingService.accountProof).toHaveBeenCalledTimes(1);
  expect(customerBookingService.requestCode).not.toHaveBeenCalled();
  expect(customerBookingService.verifyCode).not.toHaveBeenCalled();
  expect(customerBookingService.book).toHaveBeenCalledWith(expect.objectContaining({ verification: 'account-proof', barberId: 'omar', serviceIds: ['hair'] }));
});

it('asks a signed-in customer without a phone to save it before booking', async () => {
  await chooseAppointment(); cleanup();
  customerState.customer = { id: 'customer', name: 'Account Customer', email: 'test@example.test', phone: null };
  render(<I18nextProvider i18n={i18n}><MemoryRouter><CustomerBooking /></MemoryRouter></I18nextProvider>);
  fireEvent.change(await screen.findByLabelText('Mobile number'), { target: { value: '50000099' } });
  await waitFor(() => expect(screen.getByRole('button', { name: 'Confirm booking' })).toBeEnabled());
  click('Confirm booking'); await screen.findByText('TESTREF');
  expect(customerState.updateProfile).toHaveBeenCalledWith(expect.objectContaining({ phone: '50000099', countryCode: '+965' }));
  expect(customerBookingService.accountProof).toHaveBeenCalledTimes(1);
});

const section = name => screen.getByRole('region', { name, exact: true });
const expandedSections = () => document.querySelectorAll('[data-booking-section].is-open');

it('opens only the next section and keeps completed city/shop summaries editable', async () => {
  expect(expandedSections()).toHaveLength(1);
  expect(section('Choose your city')).toHaveClass('is-open');
  expect(section('Choose your shop')).not.toHaveClass('is-open');
  changeCity('Kuwait City');
  expect(screen.getByLabelText('City')).not.toBeVisible();
  expect(screen.getByLabelText('Search shops')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Edit: Choose your city' })).toHaveAttribute('aria-expanded', 'false');
  expect(expandedSections()).toHaveLength(1);
  fireEvent.click(screen.getByRole('radio', { name: /Seafront/ }));
  expect(screen.getByLabelText('Search shops')).not.toBeVisible();
  expect(expandedSections()).toHaveLength(1);
  expect(section('Choose your barber')).toHaveClass('is-open');
  expect(screen.getByRole('heading', { name: 'Choose your barber' })).toHaveFocus();
  click('Edit: Choose your city'); click('Done');
  expect(screen.getByLabelText('Search shops')).toBeVisible();
  fireEvent.click(screen.getByRole('radio', { name: /Seafront/ }));
  expect(expandedSections()).toHaveLength(1);
  expect(section('Choose your barber')).toHaveClass('is-open');
});

it('allows multiple services before continuing and collapses services and opens time on the same page', async () => {
  changeCity('Kuwait City'); fireEvent.click(screen.getByRole('radio', { name: /Seafront/ }));
  expect(expandedSections()).toHaveLength(1);
  fireEvent.click(screen.getByRole('radio', { name: /Omar/ }));
  expect(section('Choose your barber')).not.toHaveClass('is-open');
  expect(section('Services')).toHaveClass('is-open');
  expect(screen.getByRole('heading', { name: 'Services', exact: true })).toHaveFocus();
  fireEvent.click(screen.getByRole('checkbox', { name: /Haircut/ }));
  fireEvent.click(screen.getByRole('checkbox', { name: /Hair wash/ }));
  expect(section('Services')).toHaveClass('is-open');
  expect(customerBookingService.getSlots).not.toHaveBeenCalled();
  await waitFor(() => expect(screen.getByRole('button', { name: 'Continue to date & time', exact: true })).toBeEnabled());
  click('Continue to date & time');
  expect(section('Date & time')).toHaveClass('is-open');
  expect(section('Your details & confirmation')).not.toHaveClass('is-open');
  fireEvent.click(await screen.findByRole('radio', { name: /10:00/ }));
  expect(section('Date & time')).not.toHaveClass('is-open');
  expect(section('Your details & confirmation')).toHaveClass('is-open');
  expect(expandedSections()).toHaveLength(1);
  expect(customerBookingService.getSlots).toHaveBeenCalledWith(expect.objectContaining({ serviceIds: ['hair', 'wash'] }));
});

it('rechecks availability after editing date and retains the entered customer details', async () => {
  await chooseAppointment();
  fireEvent.change(screen.getByLabelText('Your name'), { target: { value: 'Retained Name' } });
  fireEvent.change(screen.getByLabelText('Phone number (optional)'), { target: { value: '50000099' } });
  click('Edit: Date & time');
  expect(screen.getByLabelText('Your name')).not.toBeVisible();
  customerBookingService.getSlots.mockResolvedValue({ slots: ['11:00'] });
  const tomorrow = addBookingDays(getKuwaitDate(), 1);
  fireEvent.change(screen.getByLabelText('Select a date'), { target: { value: tomorrow } });
  expect(screen.getByRole('button', { name: 'Continue to your details' })).toBeDisabled();
  fireEvent.click(await screen.findByRole('radio', { name: /11:00/ }));
  expect(screen.getByLabelText('Your name')).toHaveValue('Retained Name');
  expect(screen.getByLabelText('Phone number (optional)')).toHaveValue('50000099');
  expect(expandedSections()).toHaveLength(1);
  expect(customerBookingService.getSlots).toHaveBeenLastCalledWith(expect.objectContaining({ date: tomorrow }));
});


it('opens the time section when restored availability fails and supports retrying', async () => {
  await chooseAppointment();
  cleanup();
  customerBookingService.getSlots.mockRejectedValueOnce(new Error('UNAVAILABLE'));
  render(<I18nextProvider i18n={i18n}><MemoryRouter><CustomerBooking /></MemoryRouter></I18nextProvider>);
  await screen.findByRole('alert');
  expect(section('Date & time')).toHaveClass('is-open');
  expect(section('Your details & confirmation')).not.toHaveClass('is-open');
  expect(screen.getByRole('button', { name: 'Continue to your details' })).toBeDisabled();
  click('Try again');
  fireEvent.click(await screen.findByRole('radio', { name: /10:30/ }));
  expect(section('Your details & confirmation')).toHaveClass('is-open');
  expect(screen.getByLabelText('Your name')).toBeVisible();
});


it('keeps all six section headings on one page and preserves unchanged selections while editing', async () => {
  const sections = () => [...document.querySelectorAll('[data-booking-section]')].map(item => item.getAttribute('data-booking-section'));
  const expectedSections = ['choose-city', 'choose-shop', 'choose-barber', 'choose-services', 'choose-time', 'choose-details'];
  expect(sections()).toEqual(expectedSections);
  await chooseAppointment();
  expect(sections()).toEqual(expectedSections);
  expect(screen.getByText('Section 6 of 6')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Back', exact: true })).not.toBeInTheDocument();
  click('Edit: Choose your shop'); click('Done');
  click('Done');
  expect(screen.getByRole('checkbox', { name: /Haircut/ })).toBeChecked();
  await waitFor(() => expect(screen.getByRole('button', { name: 'Continue to date & time', exact: true })).toBeEnabled());
  click('Continue to date & time');
  await waitFor(() => expect(screen.getByRole('button', { name: 'Continue to your details' })).toBeEnabled());
  click('Done');
  expect(screen.getByLabelText('Your name')).toBeVisible();
  expect(expandedSections()).toHaveLength(1);
});

it('restores the active service selection without advancing before Continue', async () => {
  changeCity('Kuwait City');
  fireEvent.click(screen.getByRole('radio', { name: /Seafront/ }));
  fireEvent.click(screen.getByRole('radio', { name: /Omar/ }));
  fireEvent.click(screen.getByRole('checkbox', { name: /Haircut/ }));
  cleanup();
  render(<I18nextProvider i18n={i18n}><MemoryRouter><CustomerBooking /></MemoryRouter></I18nextProvider>);
  await waitFor(() => expect(screen.getByRole('checkbox', { name: /Haircut/ })).toBeChecked());
  expect(section('Services')).toHaveClass('is-open');
  expect(customerBookingService.getSlots).not.toHaveBeenCalled();
});

it('reopens time when a restored selected slot is no longer available', async () => {
  await chooseAppointment();
  cleanup();
  customerBookingService.getSlots.mockResolvedValue({ slots: ['11:00'] });
  render(<I18nextProvider i18n={i18n}><MemoryRouter><CustomerBooking /></MemoryRouter></I18nextProvider>);
  await screen.findByRole('alert');
  expect(section('Date & time')).toHaveClass('is-open');
  expect(screen.queryByRole('button', { name: 'Get verification code' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('radio', { name: /11:00/ }));
  expect(section('Your details & confirmation')).toHaveClass('is-open');
});


it('resumes shop selection when returning with only a city chosen', async () => {
  changeCity('Kuwait City');
  cleanup();
  render(<I18nextProvider i18n={i18n}><MemoryRouter><CustomerBooking /></MemoryRouter></I18nextProvider>);
  await waitFor(() => expect(screen.getByLabelText('Search shops')).toBeVisible());
  expect(screen.getByLabelText('City')).not.toBeVisible();
  expect(expandedSections()).toHaveLength(1);
});

it('shows a legacy saved location in Arabic when it has no built-in city translation', async () => {
  cleanup();
  customerBookingService.getCatalog.mockResolvedValue({ ...catalog, branches: [{ ...catalog.branches[0], city: 'Hawalli', cityAr: 'حولي' }] });
  await i18n.changeLanguage('ar');
  render(<I18nextProvider i18n={i18n}><MemoryRouter><CustomerBooking /></MemoryRouter></I18nextProvider>);
  fireEvent.focus(await screen.findByLabelText('المدينة'));
  expect(await screen.findByRole('option', { name: 'حولي' })).toBeInTheDocument();
});

it('starts rebooking at services with editable location summaries and no old service, date or time selection', async () => {
  cleanup();
  const draft = rebookingDraft({ date: '2025-01-01', time: '10:00', status: 'completed', branch_id: 'branch', barber_id: 'omar' }, catalog);
  saveBookingDraft(draft);
  render(<I18nextProvider i18n={i18n}><MemoryRouter initialEntries={[{ pathname: '/book', state: { rebookingDraft: draft } }]}><CustomerBooking /></MemoryRouter></I18nextProvider>);
  await waitFor(() => expect(section('Services')).toHaveClass('is-open'));
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Book again');
  expect(screen.getByRole('checkbox', { name: /Haircut/ })).not.toBeChecked();
  expect(screen.getByLabelText('Select a date')).toHaveValue(getKuwaitDate());
  expect(customerBookingService.getSlots).not.toHaveBeenCalled();
  click('Edit: Choose your city');
  changeCity('Salmiya');
  expect(section('Choose your shop')).toHaveClass('is-open');
  expect(screen.queryByRole('button', { name: 'Edit: Choose your barber' })).not.toBeInTheDocument();
  expect(JSON.parse(localStorage.getItem('barber-customer-booking-draft'))).toMatchObject({ city: 'Salmiya', branchId: '', barberId: '', serviceIds: [], time: '' });
});

it('offers another barber when a past appointment’s barber is no longer available', async () => {
  cleanup();
  saveBookingDraft(rebookingDraft({ date: '2025-01-01', time: '10:00', status: 'completed', branch_id: 'branch', barber_id: 'removed' }, catalog));
  render(<I18nextProvider i18n={i18n}><MemoryRouter><CustomerBooking /></MemoryRouter></I18nextProvider>);
  await waitFor(() => expect(section('Choose your barber')).toHaveClass('is-open'));
  expect(screen.getByText(en.customerBooking.rebooking.barberUnavailable)).toBeVisible();
  expect(screen.getByRole('radio', { name: /Omar/ })).not.toBeChecked();
});

it('keeps guest details and notes when sign-in is cancelled or the page reloads', async () => {
  await chooseAppointment(); await requestVerification();
  fireEvent.change(screen.getByLabelText(en.customerBooking.notesLabel), { target: { value: 'Please keep my note' } });
  expect(screen.getByRole('link', { name: 'Sign in', exact: true })).toHaveAttribute('href', '/customer/sign-in?next=book');
  cleanup();
  render(<I18nextProvider i18n={i18n}><MemoryRouter><CustomerBooking /></MemoryRouter></I18nextProvider>);
  expect(await screen.findByLabelText('Your name')).toHaveValue('Test Customer');
  expect(screen.getByLabelText('Email address')).toHaveValue('guest@example.test');
  expect(screen.getByLabelText('Phone number (optional)')).toHaveValue('5000-0099');
  expect(screen.getByLabelText(en.customerBooking.notesLabel)).toHaveValue('Please keep my note');
  expect(customerBookingService.book).not.toHaveBeenCalled();
});

it('does not erase the saved time when page navigation cancels an availability request', async () => {
  await chooseAppointment(); await requestVerification();
  cleanup();
  let rejectSlots;
  customerBookingService.getSlots.mockImplementationOnce(() => new Promise((_, reject) => { rejectSlots = reject; }));
  render(<I18nextProvider i18n={i18n}><MemoryRouter><CustomerBooking /></MemoryRouter></I18nextProvider>);
  await screen.findByLabelText('Email address');
  await waitFor(() => expect(rejectSlots).toBeTypeOf('function'));
  fireEvent(window, new Event('beforeunload'));
  await act(async () => { rejectSlots(new TypeError('Load failed')); });
  expect(readBookingDraft()).toMatchObject({ time: '10:00', panel: 'details', details: { email: 'guest@example.test' } });
});

it('retains the shop, barber, services and notes when login returns to a taken slot', async () => {
  await chooseAppointment(); await requestVerification();
  fireEvent.change(screen.getByLabelText(en.customerBooking.notesLabel), { target: { value: 'Retain this' } });
  cleanup(); customerState.customer = { id: 'customer', name: 'Saved Name', phone: '50000099', countryCode: '+965' };
  customerBookingService.getSlots.mockResolvedValue({ slots: ['10:30'] });
  render(<I18nextProvider i18n={i18n}><MemoryRouter><CustomerBooking /></MemoryRouter></I18nextProvider>);
  expect(await screen.findByRole('alert')).toHaveTextContent(en.customerBooking.errors.SLOT_UNAVAILABLE);
  expect(section('Date & time')).toHaveClass('is-open');
  fireEvent.click(await screen.findByRole('radio', { name: /10:30/ }));
  expect(screen.getByText('Saved Name')).toBeInTheDocument();
  expect(screen.getByLabelText(en.customerBooking.notesLabel)).toHaveValue('Retain this');
  expect(screen.getByRole('region', { name: 'Booking summary' })).toHaveTextContent('Seafront shop');
  expect(customerBookingService.book).not.toHaveBeenCalled();
});

it('restores a completed guest receipt after login and saves only that receipt on request', async () => {
  customerBookingService.book.mockResolvedValue({ ...receipt, claimToken: 'receipt-proof' });
  customerBookingService.claim.mockResolvedValue({ saved: true });
  await chooseAppointment(); await requestVerification(); click('Confirm booking'); await screen.findByText('TESTREF');
  expect(screen.getByRole('link', { name: en.customerBooking.accountChoice.signInSave })).toHaveAttribute('href', '/customer/sign-in?next=book');
  cleanup(); customerState.customer = { id: 'customer', name: 'Saved Name', phone: '50000099', countryCode: '+965' };
  render(<I18nextProvider i18n={i18n}><MemoryRouter><CustomerBooking /></MemoryRouter></I18nextProvider>);
  await screen.findByText('TESTREF'); click(en.customerBooking.accountChoice.save);
  expect(await screen.findByText(en.customerBooking.accountChoice.saved)).toBeInTheDocument();
  expect(customerBookingService.claim).toHaveBeenCalledWith('receipt-proof');
  expect(customerBookingService.book).toHaveBeenCalledTimes(1);
});

it('restores the sign-in snapshot after the live booking draft was replaced', async () => {
  cleanup();
  const selection = { city: 'Kuwait City', branchId: 'branch', barberId: 'omar', serviceIds: ['hair'], date: getKuwaitDate(), time: '', panel: 'time', step: 2, query: 'Sea' };
  saveBookingDraft(selection);
  rememberBookingReturn();
  saveBookingDraft({ ...selection, city: 'Salmiya', branchId: '', barberId: '', serviceIds: [], panel: 'shop', step: 0 });
  rememberBookingReturn({ preserveDraft: true });

  render(<I18nextProvider i18n={i18n}><MemoryRouter><CustomerBooking /></MemoryRouter></I18nextProvider>);
  await waitFor(() => expect(screen.getByLabelText('Select a date')).toBeVisible());
  expect(JSON.parse(localStorage.getItem('barber-customer-booking-draft'))).toMatchObject(selection);
  expect(screen.getByRole('button', { name: 'Edit: Choose your shop' })).toBeVisible();
  click('Edit: Choose your shop');
  expect(screen.getByLabelText('Search shops')).toHaveValue('Sea');
});

it('prioritizes favourites among matching shops and eligible barbers', async () => {
  cleanup();
  favouritesState.items = [
    { kind: 'shop', targetId: 'harbor' }, { kind: 'shop', targetId: 'other' },
    { kind: 'barber', targetId: 'ali' },
  ];
  customerBookingService.getCatalog.mockResolvedValue({
    ...catalog,
    branches: [...catalog.branches, { id: 'harbor', name: 'Harbor shop', city: 'Kuwait City' }],
  });
  render(<I18nextProvider i18n={i18n}><MemoryRouter><CustomerBooking /></MemoryRouter></I18nextProvider>);
  await waitFor(() => expect(screen.getByLabelText('City')).toBeEnabled());
  changeCity('Kuwait City');
  expect(screen.getAllByRole('radio')).toEqual([
    screen.getByRole('radio', { name: /Harbor/ }), screen.getByRole('radio', { name: /Seafront/ }),
  ]);
  fireEvent.change(screen.getByLabelText('Search shops'), { target: { value: 'Seafront' } });
  expect(screen.queryByRole('radio', { name: /Harbor/ })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('radio', { name: /Seafront/ }));
  expect(screen.getAllByRole('radio')).toEqual([
    screen.getByRole('radio', { name: /Ali/ }), screen.getByRole('radio', { name: /Omar/ }),
  ]);
});

it('returns to barber selection and keeps guest details when a chair closes at confirmation', async () => {
  await chooseAppointment();
  await requestVerification();
  customerBookingService.getCatalog.mockResolvedValue({ ...catalog, barbers: catalog.barbers.filter(barber => barber.id !== 'omar') });
  customerBookingService.book.mockRejectedValueOnce(new Error('INVALID_SELECTION'));
  click('Confirm booking');

  expect(await screen.findByRole('radio', { name: /Ali/ })).toBeVisible();
  expect(screen.queryByRole('radio', { name: /Omar/ })).not.toBeInTheDocument();
  expect(section('Choose your barber')).toHaveClass('is-open');
  fireEvent.click(screen.getByRole('radio', { name: /Ali/ }));
  fireEvent.click(screen.getByRole('checkbox', { name: /Beard trim/ }));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Continue to date & time', exact: true })).toBeEnabled());
  click('Continue to date & time');
  fireEvent.click(await screen.findByRole('radio', { name: /10:00/ }));
  expect(screen.getByLabelText('Your name')).toHaveValue('Test Customer');
});

it('limits exact starts to the chosen range and prevents a service combination that cannot fit', async () => {
  cleanup();
  const initialDraft={city:'Kuwait City',branchId:'branch',barberId:'omar',serviceIds:[],date:getKuwaitDate(),time:'',step:1,panel:'services',bookingMode:'time',rangeStart:'10:00',rangeEnd:'10:15'};
  render(<I18nextProvider i18n={i18n}><MemoryRouter><CustomerBooking initialDraft={initialDraft} scopedCatalog={{...catalog,maxDuration:35}} onEditProvider={vi.fn()}/></MemoryRouter></I18nextProvider>);
  const hair=await screen.findByRole('checkbox',{name:/Haircut/});fireEvent.click(hair);
  expect(screen.getByRole('checkbox',{name:/Hair wash/})).toBeDisabled();
  await waitFor(() => expect(screen.getByRole('button', { name: 'Continue to date & time', exact: true })).toBeEnabled());
  click('Continue to date & time');
  expect(await screen.findByRole('radio',{name:/10:00/})).toBeVisible();
  expect(screen.queryByRole('radio',{name:/10:30/})).not.toBeInTheDocument();
  expect(screen.getByLabelText('Select a date')).toHaveAttribute('readonly');
});

it('shows pending confirmation before checkout and on the receipt', async () => {
  customerBookingService.getSlots.mockResolvedValue({ slots: ['10:00', '10:30'], confirmation_required: true });
  customerBookingService.book.mockResolvedValue({ ...receipt, status: 'pending' });
  await chooseAppointment();expect(screen.getByText('This booking needs confirmation from the shop.')).toBeVisible();
  await requestVerification();click('Confirm booking');await screen.findByText('TESTREF');
  expect(heading()).toHaveTextContent('Booking request sent');expect(screen.getByText('Awaiting confirmation from the shop. Your time is reserved.')).toBeVisible();
});


it('prices a package once, locks its included services, and keeps extras across removal', async () => {
  const offer = { id: 'offer', name: 'Haircut and wash', serviceIds: ['hair', 'wash'], price: 6, regularPrice: 7, duration: 45, startsOn: getKuwaitDate(), endsOn: addBookingDays(getKuwaitDate(), 6) };
  customerBookingService.packages.mockResolvedValue([offer]);
  customerBookingService.getSlots.mockResolvedValue({ slots: ['10:00'], package_quote: { price: 6, duration: 45 } });
  changeCity('Kuwait City');
  fireEvent.click(screen.getByRole('radio', { name: /Seafront/ }));
  fireEvent.click(screen.getByRole('radio', { name: /Omar/ }));
  fireEvent.click(await screen.findByRole('radio', { name: /Haircut and wash/ }));
  expect(screen.getByRole('checkbox', { name: /Haircut/ })).toBeChecked();
  expect(screen.getByRole('checkbox', { name: /Haircut/ })).toBeDisabled();
  expect(screen.getByRole('checkbox', { name: /Hair wash/ })).toBeChecked();
  click('Continue to date & time');
  fireEvent.click(await screen.findByRole('radio', { name: /10:00/ }));
  click('Continue as guest');
  await requestVerification();
  click('Confirm booking');
  await screen.findByText('TESTREF');
  expect(customerBookingService.book).toHaveBeenCalledWith(expect.objectContaining({ packageOfferId: 'offer', serviceIds: ['hair', 'wash'], packageQuote: { price: 6, duration: 45 } }));
});

it('restores a package after reload and requires removing an unavailable offer explicitly', async () => {
  const offer = { id: 'fa180000-0000-4000-8000-000000000601', name: 'Haircut and wash', serviceIds: ['hair', 'wash'], price: 6, regularPrice: 7, duration: 45, startsOn: getKuwaitDate(), endsOn: addBookingDays(getKuwaitDate(), 6) };
  customerBookingService.packages.mockResolvedValue([offer]);
  changeCity('Kuwait City'); fireEvent.click(screen.getByRole('radio', { name: /Seafront/ })); fireEvent.click(screen.getByRole('radio', { name: /Omar/ }));
  fireEvent.click(await screen.findByRole('radio', { name: /Haircut and wash/ }));
  cleanup(); customerBookingService.packages.mockResolvedValue([]);
  render(<I18nextProvider i18n={i18n}><MemoryRouter><CustomerBooking /></MemoryRouter></I18nextProvider>);
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(en.packages.errors.PACKAGE_UNAVAILABLE));
  expect(screen.getByRole('button', { name: 'Continue to date & time' })).toBeDisabled();
  click(en.packages.remove);
  expect(screen.getByRole('checkbox', { name: /Haircut/ })).not.toBeChecked();
  expect(screen.getByRole('checkbox', { name: /Haircut/ })).toBeEnabled();
});

it('requires reviewing a changed package total before offering appointment times', async () => {
  const offer = { id: 'fa180000-0000-4000-8000-000000000601', name: 'Haircut and wash', serviceIds: ['hair', 'wash'], price: 6, regularPrice: 7, duration: 45, startsOn: getKuwaitDate(), endsOn: addBookingDays(getKuwaitDate(), 6) };
  customerBookingService.packages.mockResolvedValueOnce([offer]).mockResolvedValue([{ ...offer, price: 5 }]);
  customerBookingService.getSlots.mockResolvedValue({ slots: ['10:00'], package_quote: { price: 5, duration: 45 } });
  changeCity('Kuwait City'); fireEvent.click(screen.getByRole('radio', { name: /Seafront/ })); fireEvent.click(screen.getByRole('radio', { name: /Omar/ }));
  fireEvent.click(await screen.findByRole('radio', { name: /Haircut and wash/ }));
  click('Continue to date & time');
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(en.packages.errors.PACKAGE_CHANGED));
  expect(section('Services')).toHaveClass('is-open');
  expect(customerBookingService.book).not.toHaveBeenCalled();
  await waitFor(() => expect(document.querySelector('.package-choice-price strong')).toHaveTextContent('5.000'));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Continue to date & time' })).toBeEnabled());
  click('Continue to date & time');
  expect(await screen.findByRole('radio', { name: /10:00/ })).toBeVisible();
});

it('requires guest email and books with blank optional phone without SMS',async()=>{
 customerBookingService.phoneConfig.mockResolvedValue({projectId:'test-project',testPhones:['+96550000099']});
 await chooseAppointment();
 fireEvent.change(screen.getByLabelText('Your name'),{target:{value:'Email Guest'}});
 click('Confirm booking');
 expect(await screen.findByText(en.customerBooking.emailError)).toBeVisible();
 expect(customerBookingService.book).not.toHaveBeenCalled();
 fireEvent.change(screen.getByLabelText('Email address'),{target:{value:'guest@example.test'}});
 expect(screen.getByLabelText('Email address')).toBeRequired();
 expect(screen.getByLabelText('Phone number (optional)')).not.toBeRequired();
 expect(screen.queryByText(en.customerBooking.phoneVerification.title)).not.toBeInTheDocument();
 click('Confirm booking');await screen.findByText('TESTREF');
 expect(customerBookingService.guestProof).toHaveBeenCalledWith(expect.objectContaining({contactMode:'email',email:'guest@example.test',phone:''}));
 expect(customerBookingService.accountProof).not.toHaveBeenCalled();
});

it('email-only signed-in checkout shows email and allows booking without a phone or SMS', async () => {
  await chooseAppointment(); cleanup();
  customerState.customer = { id:'customer',name:'Email Customer',email:'email@example.test',countryCode:'+965',phone:'' };
  customerBookingService.checkoutPolicy.mockResolvedValue({ phone:null,checkoutPolicy:'email_only',phoneRequired:false });
  render(<I18nextProvider i18n={i18n}><MemoryRouter><CustomerBooking /></MemoryRouter></I18nextProvider>);
  await screen.findByText('email@example.test');
  const phone = await screen.findByLabelText(en.customerBooking.optionalPhoneLabel);
  expect(phone).not.toBeRequired();
  await waitFor(() => expect(screen.getByRole('button',{name:'Confirm booking'})).toBeEnabled());
  click('Confirm booking'); await screen.findByText('TESTREF');
  expect(customerState.updateProfile).not.toHaveBeenCalled();
  expect(customerBookingService.accountProof).toHaveBeenCalled();
  expect(customerBookingService.confirmPhone).not.toHaveBeenCalled();
});

describe('one payment list at checkout', () => {
  const knet = { code: 'KNET', currency: 'KWD', logo: null };
  const card = { code: 'CARD', currency: 'KWD', logo: null };
  const online = async (slots, methods = [knet, card]) => {
    runtime.onlinePaymentsEnabled = true;
    customerBookingService.getSlots.mockResolvedValue({ slots: ['10:00'], online_payment: true, wallet_payment: false, ...slots });
    if (methods instanceof Error) customerBookingService.onlinePaymentMethods.mockRejectedValue(methods);
    else customerBookingService.onlinePaymentMethods.mockResolvedValue(methods);
    customerBookingService.startOnlinePayment.mockResolvedValue({ attempt: { id: 'a', state: 'pending' } });
    await chooseAppointment(addBookingDays(getKuwaitDate(), 2));
  };
  const group = () => screen.getByRole('group', { name: en.customerBooking.onlinePayment.selectTitle });

  it('a mixed shop lists pay at the shop and each provider method in one group, shop first and chosen', async () => {
    await online({ pay_at_shop: true });
    await screen.findByRole('radio', { name: 'KNET' });
    const radios = screen.getAllByRole('radio').filter(radio => radio.name === 'payment-method');
    expect(radios.map(radio => radio.value)).toEqual(['shop', 'KNET', 'CARD']);
    for (const radio of radios) expect(group()).toContainElement(radio);
    expect(screen.getByRole('radio', { name: 'Pay at the shop' })).toBeChecked();
    expect(screen.queryByRole('radio', { name: 'Pay online (Test)' })).not.toBeInTheDocument();
    expect(screen.queryByText(en.customerBooking.onlinePayment.method)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Confirm booking' })).toBeInTheDocument();
  });

  it('choosing KNET continues with Pay now to the KNET gateway', async () => {
    await online({ pay_at_shop: true });
    const row = await screen.findByRole('radio', { name: 'KNET' });
    row.focus(); fireEvent.click(row);
    expect(row).toBeChecked();
    expect(row.closest('label')).toHaveClass('pm-selected');
    await requestVerification();
    click(en.customerBooking.onlinePayment.payNow);
    await waitFor(() => expect(customerBookingService.startOnlinePayment).toHaveBeenCalled());
    expect(customerBookingService.startOnlinePayment.mock.calls[0][3]).toBe('KNET');
    expect(customerBookingService.book).not.toHaveBeenCalled();
  });

  it('switching from card back to pay at the shop books without starting a gateway payment', async () => {
    await online({ pay_at_shop: true });
    fireEvent.click(await screen.findByRole('radio', { name: 'Visa / Mastercard' }));
    expect(screen.getByRole('button', { name: en.customerBooking.onlinePayment.payNow })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: 'Pay at the shop' }));
    await requestVerification();
    click('Confirm booking');
    await screen.findByText('TESTREF');
    expect(customerBookingService.startOnlinePayment).not.toHaveBeenCalled();
  });

  it('an online-only shop has no shop row and starts on the first provider method', async () => {
    await online({ pay_at_shop: false });
    expect(await screen.findByRole('radio', { name: 'KNET' })).toBeChecked();
    expect(screen.queryByRole('radio', { name: 'Pay at the shop' })).not.toBeInTheDocument();
    await requestVerification();
    fireEvent.click(screen.getByRole('radio', { name: 'Visa / Mastercard' }));
    click(en.customerBooking.onlinePayment.payNow);
    await waitFor(() => expect(customerBookingService.startOnlinePayment.mock.calls[0]?.[3]).toBe('CARD'));
  });

  it('a shop-only shop shows pay at the shop with no choices and confirms the booking', async () => {
    runtime.onlinePaymentsEnabled = true;
    customerBookingService.getSlots.mockResolvedValue({ slots: ['10:00'], online_payment: false, pay_at_shop: true });
    await chooseAppointment(addBookingDays(getKuwaitDate(), 2));
    expect(screen.queryByRole('group', { name: en.customerBooking.onlinePayment.selectTitle })).not.toBeInTheDocument();
    expect(screen.getByText('Pay at the shop')).toBeInTheDocument();
    expect(customerBookingService.onlinePaymentMethods).not.toHaveBeenCalled();
    await requestVerification();
    click('Confirm booking');
    await screen.findByText('TESTREF');
    expect(customerBookingService.startOnlinePayment).not.toHaveBeenCalled();
  });

  it('when the method list cannot be loaded, one online row says so and payment falls back without a method', async () => {
    await online({ pay_at_shop: false }, new Error('down'));
    const fallback = await screen.findByRole('radio', { name: 'Pay online (Test)' });
    expect(fallback).toBeChecked();
    expect(await screen.findByText(en.customerBooking.onlinePayment.methodsUnavailable)).toBeInTheDocument();
    await requestVerification();
    click(en.customerBooking.onlinePayment.continue);
    await waitFor(() => expect(customerBookingService.startOnlinePayment).toHaveBeenCalled());
    expect(customerBookingService.startOnlinePayment.mock.calls[0][3]).toBeUndefined();
  });

  it('while the method list loads, shows a loading line with no fallback radio and holds Pay now', async () => {
    let finish;
    runtime.onlinePaymentsEnabled = true;
    customerBookingService.getSlots.mockResolvedValue({ slots: ['10:00'], online_payment: true, pay_at_shop: false });
    customerBookingService.onlinePaymentMethods.mockReturnValue(new Promise(resolve => { finish = resolve; }));
    customerBookingService.startOnlinePayment.mockResolvedValue({ attempt: { id: 'a', state: 'pending' } });
    await chooseAppointment(addBookingDays(getKuwaitDate(), 2));
    await requestVerification();
    expect(screen.getByText(en.customerBooking.onlinePayment.methodsLoading)).toBeInTheDocument();
    expect(screen.queryByRole('radio', { name: 'Pay online (Test)' })).not.toBeInTheDocument();
    expect(screen.queryByText(en.customerBooking.onlinePayment.methodsUnavailable)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: en.customerBooking.onlinePayment.continue })).toBeDisabled();
    await act(async () => finish([knet]));
    expect(await screen.findByRole('radio', { name: 'KNET' })).toBeChecked();
    click(en.customerBooking.onlinePayment.payNow);
    await waitFor(() => expect(customerBookingService.startOnlinePayment.mock.calls[0]?.[3]).toBe('KNET'));
  });

  it('shows the list in Arabic', async () => {
    await online({ pay_at_shop: true });
    await screen.findByRole('radio', { name: 'KNET' });
    await i18n.changeLanguage('ar');
    expect(await screen.findByRole('group', { name: ar.customerBooking.onlinePayment.selectTitle })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: ar.customerBooking.onlinePayment.methods.KNET })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: ar.customerBooking.payAtShop })).toBeChecked();
  });
});

describe('ink ticket booking steps', () => {
  async function openTimes() {
    changeCity('Kuwait City');
    fireEvent.click(screen.getByRole('radio', { name: /Seafront/ }));
    fireEvent.click(screen.getByRole('radio', { name: /Omar/ }));
    fireEvent.click(screen.getByRole('checkbox', { name: /Haircut/ }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Continue to date & time', exact: true })).toBeEnabled());
    click('Continue to date & time');
  }
  it('picks a day from the chips, groups times by part of day and offers the next day when a day is empty', async () => {
    customerBookingService.getSlots.mockImplementation(async ({ date }) => ({ slots: date === getKuwaitDate() ? [] : ['09:30', '13:00', '18:15'] }));
    await openTimes();
    expect(await screen.findByText('No times available on this date')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Try the next day' }));
    const tomorrow = addBookingDays(getKuwaitDate(), 1);
    await waitFor(() => expect(screen.getByLabelText('Select a date')).toHaveValue(tomorrow));
    expect(await screen.findByRole('radio', { name: /9:30/ })).toBeInTheDocument();
    expect(within(screen.getByRole('group', { name: 'Morning' })).getByRole('radio', { name: /9:30/ })).toBeInTheDocument();
    expect(within(screen.getByRole('group', { name: 'Afternoon' })).getByRole('radio', { name: /1:00/ })).toBeInTheDocument();
    expect(within(screen.getByRole('group', { name: 'Evening' })).getByRole('radio', { name: /6:15/ })).toBeInTheDocument();
    const days = within(screen.getByRole('group', { name: 'Choose a day' })).getAllByRole('button');
    expect(days[0]).toHaveTextContent('Today');
    expect(days).toHaveLength(14);
    expect(days[1]).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(days[0]);
    await waitFor(() => expect(screen.getByLabelText('Select a date')).toHaveValue(getKuwaitDate()));
    expect(customerBookingService.getSlots).toHaveBeenLastCalledWith(expect.objectContaining({ date: getKuwaitDate() }));
  });
  it('shows a back link to the previous step and keeps the choices on the ticket', async () => {
    await openTimes();
    expect(screen.getByRole('button', { name: 'Back to services' })).toBeInTheDocument();
    expect(screen.getByText('Your booking')).toBeInTheDocument();
    expect(within(document.querySelector('.cb-stub-summary')).getByText('Seafront shop')).toBeInTheDocument();
    expect(within(document.querySelector('.cb-stub-summary')).getByText('Omar')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Back to services' }));
    expect(screen.getByRole('checkbox', { name: /Haircut/ })).toBeVisible();
  });
});
