import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import i18next from 'i18next';
import en from '../../i18n/locales/en.json';
import FavouritePrompt from './FavouritePrompt';
const favourites = vi.hoisted(() => ({ items: [], loading: false, error: '', busy: false, add: null }));
vi.mock('../../context/CustomerFavouritesContext', () => ({ useCustomerFavourites: () => favourites }));
const barber = 'aa021100-0000-4000-8000-0000000000a1';
const shop = 'aa021100-0000-4000-8000-0000000000c1';
const booking = { id: 'visit', barber_id: barber, branch_id: shop, barber_name: 'Ali', shop_name: 'Market Street', status: 'completed', barber_rating: 5 };
let i18n;
beforeEach(async () => {
  localStorage.clear();
  Object.assign(favourites, { items: [], loading: false, error: '', busy: false, add: vi.fn().mockResolvedValue(true) });
  i18n = i18next.createInstance(); await i18n.init({ lng: 'en', resources: { en: { translation: en } } });
});
afterEach(cleanup);
const mount = (props = {}) => render(<I18nextProvider i18n={i18n}><FavouritePrompt booking={booking} owner="owner" {...props} /></I18nextProvider>);
it('saves the barber and, by default, the shop in one action', async () => {
  favourites.add.mockImplementation(async targets => { favourites.items = targets; return true; });
  mount();
  expect(screen.getByRole('heading', { name: 'Add Ali to your favourites?' })).toBeInTheDocument();
  expect(screen.getByRole('checkbox', { name: 'Also save Market Street' })).toBeChecked();
  fireEvent.click(screen.getByRole('button', { name: 'Add to favourites' }));
  await screen.findByText('Ali is in your favourites.');
  expect(favourites.add).toHaveBeenCalledWith([{ kind: 'barber', targetId: barber }, { kind: 'shop', targetId: shop }]);
});
it('saves only the barber when the shop box is cleared, and steps aside for the shared alert if saving fails', async () => {
  favourites.add.mockResolvedValue(false);
  mount();
  fireEvent.click(screen.getByRole('checkbox', { name: 'Also save Market Street' }));
  fireEvent.click(screen.getByRole('button', { name: 'Add to favourites' }));
  await waitFor(() => expect(favourites.add).toHaveBeenCalledWith([{ kind: 'barber', targetId: barber }]));
  expect(screen.queryByText('Ali is in your favourites.')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Add to favourites' })).not.toBeInTheDocument();
});
it('hides for saved barbers, loading or failed favourites, and after Not now', () => {
  favourites.items = [{ kind: 'barber', targetId: barber }];
  const { unmount } = mount(); expect(screen.queryByRole('heading')).not.toBeInTheDocument(); unmount();
  favourites.items = []; favourites.loading = true;
  mount().unmount(); expect(screen.queryByRole('heading')).not.toBeInTheDocument();
  favourites.loading = false; favourites.error = 'UNAVAILABLE';
  mount().unmount(); expect(screen.queryByRole('heading')).not.toBeInTheDocument();
  favourites.error = '';
  mount();
  fireEvent.click(screen.getByRole('button', { name: 'Not now' }));
  expect(screen.queryByRole('heading')).not.toBeInTheDocument();
  cleanup(); mount();
  expect(screen.queryByRole('heading')).not.toBeInTheDocument();
});
it('does not offer an already saved shop', () => {
  favourites.items = [{ kind: 'shop', targetId: shop }];
  mount();
  expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
});
it('confirms the barber after a partial failure and hides once he is unsaved', async () => {
  favourites.add.mockImplementation(async () => { favourites.items = [{ kind: 'barber', targetId: barber }]; return false; });
  const view = mount();
  fireEvent.click(screen.getByRole('button', { name: 'Add to favourites' }));
  expect(await screen.findByText('Ali is in your favourites.')).toHaveFocus();
  favourites.items = [];
  view.rerender(<I18nextProvider i18n={i18n}><FavouritePrompt booking={booking} owner="owner" /></I18nextProvider>);
  expect(screen.queryByText('Ali is in your favourites.')).not.toBeInTheDocument();
  expect(screen.queryByRole('heading')).not.toBeInTheDocument();
});
