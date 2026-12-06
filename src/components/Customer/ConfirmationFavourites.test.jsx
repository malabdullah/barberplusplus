import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import i18next from 'i18next';
import en from '../../i18n/locales/en.json';
import ConfirmationFavourites from './ConfirmationFavourites';
vi.mock('./FavouriteButton', () => ({ default: ({ kind, targetId, name }) => <button type="button" data-kind={kind} data-target={targetId}>Heart {name}</button> }));
vi.mock('./FavouriteFeedback', () => ({ default: () => null }));
const barberId = 'aa021100-0000-4000-8000-0000000000a1';
const branchId = 'aa021100-0000-4000-8000-0000000000c1';
afterEach(cleanup);
async function mount(receipt, arabic = false) {
  const i18n = i18next.createInstance(); await i18n.init({ lng: 'en', resources: { en: { translation: en } } });
  return render(<I18nextProvider i18n={i18n}><ConfirmationFavourites receipt={receipt} arabic={arabic} /></I18nextProvider>);
}
it('offers hearts for the booked barber and shop', async () => {
  await mount({ barberId, branchId, barberName: 'Omar', branchName: 'Seafront' });
  expect(screen.getByRole('heading', { name: 'Save for next time' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Heart Omar' })).toHaveAttribute('data-kind', 'barber');
  expect(screen.getByRole('button', { name: 'Heart Seafront' })).toHaveAttribute('data-target', branchId);
});
it('shows nothing for receipts without booked ids, such as paid-online returns', async () => {
  const { container } = await mount({ barberName: 'Omar', branchName: 'Seafront' });
  expect(container).toBeEmptyDOMElement();
});
it('prefers Arabic names when the page is Arabic', async () => {
  await mount({ barberId, branchId, barberName: 'Omar', barberNameAr: 'عمر', branchName: 'Seafront', branchNameAr: 'الواجهة' }, true);
  expect(screen.getByRole('button', { name: 'Heart عمر' })).toBeInTheDocument();
});
