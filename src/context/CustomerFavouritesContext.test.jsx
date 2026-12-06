import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { CustomerFavouritesProvider, useCustomerFavourites } from './CustomerFavouritesContext';
import { customerAuthService as service } from '../services/customerAuth.service';
const auth = vi.hoisted(() => ({ customer: { id: 'owner' } }));
vi.mock('./CustomerAuthContext', () => ({ useCustomerAuth: () => auth }));
vi.mock('../services/customerAuth.service', () => ({ customerAuthService: { favourites: vi.fn(), saveFavourite: vi.fn(), removeFavourite: vi.fn() } }));
let api;
function Probe() { api = useCustomerFavourites(); return <output>{api.loading ? 'loading' : api.items.map(item => item.targetId).join(',') || 'none'}|{api.error}</output>; }
const barber = { kind: 'barber', targetId: 'b1' };
const shop = { kind: 'shop', targetId: 's1' };
const mount = () => render(<CustomerFavouritesProvider><Probe /></CustomerFavouritesProvider>);
beforeEach(() => { localStorage.clear(); sessionStorage.clear(); auth.customer = { id: 'owner' }; service.favourites.mockResolvedValue([]); });
afterEach(() => { cleanup(); vi.resetAllMocks(); });
it('saves each missing target in order and never removes', async () => {
  service.saveFavourite.mockResolvedValueOnce([barber]).mockResolvedValueOnce([barber, shop]);
  mount(); await screen.findByText('none|');
  let ok; await act(async () => { ok = await api.add([barber, shop]); });
  expect(ok).toBe(true);
  expect(service.saveFavourite.mock.calls).toEqual([['barber', 'b1'], ['shop', 's1']]);
  expect(service.removeFavourite).not.toHaveBeenCalled();
  expect(screen.getByText('b1,s1|')).toBeInTheDocument();
});
it('skips targets that are already saved', async () => {
  service.favourites.mockResolvedValue([barber]);
  service.saveFavourite.mockResolvedValue([barber, shop]);
  mount(); await screen.findByText('b1|');
  await act(async () => { await api.add([barber, shop]); });
  expect(service.saveFavourite.mock.calls).toEqual([['shop', 's1']]);
  let ok; await act(async () => { ok = await api.add([barber]); });
  expect(ok).toBe(true); expect(service.saveFavourite).toHaveBeenCalledTimes(1);
});
it('keeps the barber when the shop save fails and reports the error', async () => {
  service.saveFavourite.mockResolvedValueOnce([barber]).mockRejectedValueOnce(new Error('FAVOURITES_LIMIT'));
  mount(); await screen.findByText('none|');
  let ok; await act(async () => { ok = await api.add([barber, shop]); });
  expect(ok).toBe(false);
  expect(screen.getByText('b1|FAVOURITES_LIMIT')).toBeInTheDocument();
});
it('refuses a second save while one is running', async () => {
  let finish; service.saveFavourite.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  mount(); await screen.findByText('none|');
  let first; act(() => { first = api.add([barber]); });
  let second; await act(async () => { second = await api.add([shop]); });
  expect(second).toBe(false);
  await act(async () => { finish([barber]); await first; });
  expect(service.saveFavourite).toHaveBeenCalledTimes(1);
});
it('stops before the next save when the account changes mid-way', async () => {
  let finish; service.saveFavourite.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  const view = mount(); await screen.findByText('none|');
  let pending; act(() => { pending = api.add([barber, shop]); });
  auth.customer = { id: 'other' };
  view.rerender(<CustomerFavouritesProvider><Probe /></CustomerFavouritesProvider>);
  let ok; await act(async () => { finish([barber]); ok = await pending; });
  expect(ok).toBe(false);
  expect(service.saveFavourite).toHaveBeenCalledTimes(1);
  await waitFor(() => expect(screen.getByText('none|')).toBeInTheDocument());
});
