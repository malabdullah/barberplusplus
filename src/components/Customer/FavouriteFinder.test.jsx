import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import i18next from 'i18next';
import en from '../../i18n/locales/en.json';
import FavouriteFinder from './FavouriteFinder';
import { customerBookingService } from '../../services/customerBooking.service';
vi.mock('./FavouriteButton', () => ({ default: ({ kind, targetId, name, disabled }) => <button type="button" data-kind={kind} data-target={targetId} disabled={disabled}>Heart {name}</button> }));
vi.mock('../../services/customerBooking.service', () => ({ customerBookingService: { getCatalog: vi.fn() } }));
const id = n => `aa021100-0000-4000-8000-${String(n).padStart(12, '0')}`;
const shop = (n, name, area) => ({ id: id(n), name, nameAr: `${name} AR`, city: area, area, areaAr: area });
const catalog = {
  branches: [shop(1, 'Seafront', 'Salmiya'), shop(2, 'Old Town', 'Hawalli'), { ...shop(3, 'Broken', 'Hawalli'), id: 'not-a-uuid' }],
  barbers: [
    { id: id(11), branchId: id(1), name: 'Omar', nameAr: 'عمر', serviceIds: ['s1'] },
    { id: id(12), branchId: id(2), name: 'Ali', serviceIds: [] },
  ],
  services: [{ id: 's1', branchId: id(1), name: 'Cut', duration: 30, price: 5 }],
};
afterEach(cleanup);
beforeEach(() => { customerBookingService.getCatalog.mockReset(); });
async function mount(props = {}) {
  const i18n = i18next.createInstance(); await i18n.init({ lng: 'en', resources: { en: { translation: en } } });
  return render(<I18nextProvider i18n={i18n}><FavouriteFinder {...props} /></I18nextProvider>);
}
it('lists bookable shops and barbers with a heart each', async () => {
  customerBookingService.getCatalog.mockResolvedValue(catalog);
  await mount();
  expect(await screen.findByRole('button', { name: 'Heart Seafront' })).toHaveAttribute('data-kind', 'shop');
  expect(screen.getByRole('button', { name: 'Heart Old Town' })).toHaveAttribute('data-target', id(2));
  expect(screen.getByRole('button', { name: 'Heart Omar' })).toHaveAttribute('data-kind', 'barber');
  expect(screen.getByText('Barber at Seafront')).toBeInTheDocument();
  // A barber without bookable services and a shop with an invalid id are left out.
  expect(screen.queryByRole('button', { name: 'Heart Ali' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Heart Broken' })).toBeNull();
});
it('filters by shop, barber or area and says when nothing matches', async () => {
  customerBookingService.getCatalog.mockResolvedValue(catalog);
  await mount();
  const search = await screen.findByRole('searchbox', { name: 'Search shops and barbers' });
  fireEvent.change(search, { target: { value: 'salmiya' } });
  expect(screen.getByRole('button', { name: 'Heart Seafront' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Heart Omar' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Heart Old Town' })).toBeNull();
  fireEvent.change(search, { target: { value: 'عمر' } });
  expect(screen.getByRole('button', { name: 'Heart Omar' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Heart Seafront' })).toBeNull();
  fireEvent.change(search, { target: { value: 'nobody' } });
  expect(screen.getByText('No shops or barbers match your search.')).toBeInTheDocument();
});
it('shows more results on request', async () => {
  const many = Array.from({ length: 10 }, (_, index) => shop(100 + index, `Shop ${index}`, 'Salmiya'));
  customerBookingService.getCatalog.mockResolvedValue({ ...catalog, branches: many, barbers: [] });
  await mount();
  await screen.findByRole('button', { name: 'Heart Shop 0' });
  expect(screen.getAllByRole('button', { name: /^Heart / })).toHaveLength(8);
  fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
  expect(screen.getAllByRole('button', { name: /^Heart / })).toHaveLength(10);
  expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull();
});
it('offers a retry when shops cannot load', async () => {
  customerBookingService.getCatalog.mockRejectedValueOnce(new Error('UNAVAILABLE')).mockResolvedValueOnce(catalog);
  await mount();
  fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
  expect(await screen.findByRole('button', { name: 'Heart Seafront' })).toBeInTheDocument();
});
it('disables hearts while the page is busy', async () => {
  customerBookingService.getCatalog.mockResolvedValue(catalog);
  await mount({ disabled: true });
  expect(await screen.findByRole('button', { name: 'Heart Seafront' })).toBeDisabled();
});
