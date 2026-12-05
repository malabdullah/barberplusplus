import React from 'react';
import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider } from 'react-i18next';
import i18next from 'i18next';
import en from '../i18n/locales/en.json';
import ar from '../i18n/locales/ar.json';
import CustomerPeople from './CustomerPeople';
import { customerAuthService } from '../services/customerAuth.service';
vi.mock('../services/customerAuth.service', () => ({ customerAuthService: { savedPeople: vi.fn(), savePerson: vi.fn(), removePerson: vi.fn() } }));
vi.mock('../context/CustomerAuthContext', () => ({ useCustomerAuth: () => ({ customer: { id: 'customer-1' }, loading: false }) }));
vi.mock('../components/Public/PublicNavigationContext', () => ({ usePublicNavigationBusy: () => {} }));
let i18n;
const ali = { id: 'a7330000-0000-4000-8000-000000000001', name: 'Ali', createdAt: '2026-12-05T10:00:00Z' };
beforeEach(async () => {
  vi.resetAllMocks();
  i18n = i18next.createInstance();
  await i18n.init({ lng: 'en', resources: { en: { translation: en }, ar: { translation: ar } }, interpolation: { escapeValue: false } });
});
afterEach(cleanup);
const mount = () => render(<I18nextProvider i18n={i18n}><MemoryRouter><CustomerPeople /></MemoryRouter></I18nextProvider>);

it('lists saved people with the limit and adds a trimmed name', async () => {
  customerAuthService.savedPeople.mockResolvedValue({ limit: 6, people: [ali] });
  customerAuthService.savePerson.mockResolvedValue({ limit: 6, people: [ali, { id: 'b', name: 'Sara' }] });
  mount();
  expect(await screen.findByText('Ali')).toBeInTheDocument();
  expect(screen.getByText('1 of 6 saved')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText(en.customerPeople.addLabel), { target: { value: '  Sara ' } });
  fireEvent.click(screen.getByRole('button', { name: en.customerPeople.add }));
  expect(await screen.findByText('Sara')).toBeInTheDocument();
  expect(customerAuthService.savePerson).toHaveBeenCalledWith('Sara');
  expect(screen.getByRole('status')).toHaveTextContent('Sara was added.');
});

it('blocks adding at the limit and explains why', async () => {
  customerAuthService.savedPeople.mockResolvedValue({ limit: 1, people: [ali] });
  mount();
  await screen.findByText('Ali');
  expect(screen.getByLabelText(en.customerPeople.addLabel)).toBeDisabled();
  expect(screen.getByRole('button', { name: en.customerPeople.add })).toBeDisabled();
  expect(screen.getByText(/most people allowed \(1\)/)).toBeInTheDocument();
});

it('renames and removes only after confirmation', async () => {
  customerAuthService.savedPeople.mockResolvedValue({ limit: 6, people: [ali] });
  customerAuthService.savePerson.mockResolvedValue({ limit: 6, people: [{ ...ali, name: 'Ali Jr' }] });
  customerAuthService.removePerson.mockResolvedValue({ limit: 6, people: [] });
  mount();
  fireEvent.click(await screen.findByRole('button', { name: 'Rename Ali' }));
  fireEvent.change(screen.getByLabelText('Rename Ali'), { target: { value: 'Ali Jr' } });
  fireEvent.click(screen.getByRole('button', { name: en.customerPeople.save }));
  expect(await screen.findByText('Ali Jr')).toBeInTheDocument();
  expect(customerAuthService.savePerson).toHaveBeenCalledWith('Ali Jr', ali.id);
  fireEvent.click(screen.getByRole('button', { name: 'Remove Ali Jr' }));
  expect(customerAuthService.removePerson).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: en.customerPeople.remove }));
  expect(await screen.findByText(en.customerPeople.emptyTitle)).toBeInTheDocument();
  expect(customerAuthService.removePerson).toHaveBeenCalledWith(ali.id);
});

it('shows a duplicate-name error and reloads when the person was already removed', async () => {
  customerAuthService.savedPeople.mockResolvedValueOnce({ limit: 6, people: [ali] }).mockResolvedValueOnce({ limit: 6, people: [] });
  customerAuthService.savePerson.mockRejectedValueOnce(Error('PERSON_EXISTS')).mockRejectedValueOnce(Error('PERSON_NOT_FOUND'));
  mount();
  await screen.findByText('Ali');
  fireEvent.change(screen.getByLabelText(en.customerPeople.addLabel), { target: { value: 'ali' } });
  fireEvent.click(screen.getByRole('button', { name: en.customerPeople.add }));
  expect(await screen.findByRole('alert')).toHaveTextContent(en.customerPeople.errors.PERSON_EXISTS);
  fireEvent.click(screen.getByRole('button', { name: 'Rename Ali' }));
  fireEvent.click(screen.getByRole('button', { name: en.customerPeople.save }));
  expect(await screen.findByText(en.customerPeople.emptyTitle)).toBeInTheDocument();
  expect(screen.getByRole('alert')).toHaveTextContent(en.customerPeople.errors.PERSON_NOT_FOUND);
});

it('does not send a blank name', async () => {
  customerAuthService.savedPeople.mockResolvedValue({ limit: 6, people: [] });
  mount();
  await screen.findByText(en.customerPeople.emptyTitle);
  fireEvent.change(screen.getByLabelText(en.customerPeople.addLabel), { target: { value: '   ' } });
  fireEvent.click(screen.getByRole('button', { name: en.customerPeople.add }));
  expect(await screen.findByRole('alert')).toHaveTextContent(en.customerPeople.errors.INVALID_PERSON_NAME);
  expect(customerAuthService.savePerson).not.toHaveBeenCalled();
});

it('renders in Arabic and right to left', async () => {
  await i18n.changeLanguage('ar');
  customerAuthService.savedPeople.mockResolvedValue({ limit: 6, people: [ali] });
  mount();
  await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: ar.customerPeople.title })).toBeInTheDocument());
  expect(screen.getByText('Ali').closest('.customer-booking')).toHaveAttribute('dir', 'rtl');
});
