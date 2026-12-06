import React from 'react';
import { useTranslation } from 'react-i18next';
import FavouriteButton from './FavouriteButton';
import FavouriteFeedback from './FavouriteFeedback';
import { isFavouriteTarget } from '../../utils/customerFavourites';

// Optional hearts on the booking confirmation. Saving never changes the booking.
// Pass already-localised names with arabic={false}. showFeedback={false} where the page shows its own message.
export default function ConfirmationFavourites({ receipt, arabic, disabled = false, showFeedback = true }) {
  const { t } = useTranslation();
  const rows = [
    { kind: 'barber', id: receipt.barberId, name: (arabic && receipt.barberNameAr) || receipt.barberName },
    { kind: 'shop', id: receipt.branchId, name: (arabic && receipt.branchNameAr) || receipt.branchName },
  ].filter(row => isFavouriteTarget(row.id) && row.name);
  if (!rows.length) return null;
  return <section className="cf-confirmation" aria-labelledby="cf-confirmation-title">
    <h2 id="cf-confirmation-title">{t('customerFavourites.confirmTitle')}</h2>
    <p>{t('customerFavourites.confirmHint')}</p>
    <ul>{rows.map(row => <li key={row.kind}><span><strong>{row.name}</strong><span>{t(`customerFavourites.${row.kind === 'barber' ? 'confirmBarber' : 'confirmShop'}`)}</span></span><FavouriteButton kind={row.kind} targetId={row.id} name={row.name} disabled={disabled} /></li>)}</ul>
    {showFeedback && <FavouriteFeedback />}
  </section>;
}
