import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Heart, Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useCustomerFavourites } from '../../context/CustomerFavouritesContext';
import { dismissFavouritePrompt, favouriteKey, isFavouritePromptDismissed, isFavouriteTarget } from '../../utils/customerFavourites';
import { shopWording } from '../../utils/customerTerminology';

// Offered under a past visit the customer rated 4 or 5 stars.
export default function FavouritePrompt({ booking, owner }) {
  const { items, loading, error, busy, add } = useCustomerFavourites();
  const { t, i18n } = useTranslation();
  const arabic = i18n.language.startsWith('ar');
  const barberId = booking.barber_id;
  const shopId = booking.branch_id;
  const [dismissed, setDismissed] = useState(() => isFavouritePromptDismissed(owner, barberId));
  const [alsoShop, setAlsoShop] = useState(true);
  const [saving, setSaving] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const section = useRef(null);
  const status = useRef(null);
  useEffect(() => { setDismissed(isFavouritePromptDismissed(owner, barberId)); setAttempted(false); }, [owner, barberId]);
  const saved = (kind, id) => items.some(item => favouriteKey(item.kind, item.targetId) === favouriteKey(kind, id));
  const barber = (arabic && booking.barber_name_ar) || booking.barber_name || '';
  const shop = shopWording((arabic && booking.shop_name_ar) || booking.shop_name || '');
  // After a save (even if the optional shop part failed), confirm while the barber stays saved.
  const confirmed = attempted && !saving && saved('barber', barberId);
  useEffect(() => { if (confirmed) status.current?.focus(); }, [confirmed]);
  if (confirmed) return <p className="cf-prompt-done" role="status" tabIndex={-1} ref={status}><CheckCircle2 size={18} aria-hidden="true" />{t('customerFavourites.promptSaved', { name: barber })}</p>;
  if (!owner || !isFavouriteTarget(barberId) || loading || error || dismissed || (attempted && !saving) || saved('barber', barberId)) return null;
  const offerShop = isFavouriteTarget(shopId) && !saved('shop', shopId);
  const titleId = `favourite-prompt-${booking.id}`;
  const save = async () => {
    if (saving || busy) return;
    setSaving(true); setAttempted(true);
    const targets = [{ kind: 'barber', targetId: barberId }, ...(offerShop && alsoShop ? [{ kind: 'shop', targetId: shopId }] : [])];
    // On a full failure the shared alert explains it and the visit's heart still works.
    await add(targets);
    setSaving(false);
  };
  const notNow = () => {
    section.current?.closest('article')?.querySelector('.cf-heart')?.focus();
    dismissFavouritePrompt(owner, barberId); setDismissed(true);
  };
  return <section className="cf-prompt" aria-labelledby={titleId} ref={section}>
    <div className="cf-prompt-heading"><span className="cf-prompt-icon" aria-hidden="true"><Heart size={20} /></span><div>
      <h4 id={titleId}>{t('customerFavourites.promptTitle', { name: barber })}</h4>
      <p>{t('customerFavourites.promptBody')}</p>
    </div></div>
    {offerShop && shop && <label className="cf-prompt-shop"><input type="checkbox" checked={alsoShop} disabled={saving} onChange={event => setAlsoShop(event.target.checked)} />{t('customerFavourites.promptAlsoShop', { shop })}</label>}
    <div className="cf-prompt-actions">
      <button type="button" className="cb-primary" disabled={saving || busy} onClick={save}>{saving ? <Loader2 className="cb-spinner" size={18} aria-hidden="true" /> : <Heart size={18} aria-hidden="true" fill="currentColor" />}{t('customerFavourites.promptAdd')}</button>
      <button type="button" className="cb-secondary" disabled={saving} onClick={notNow}>{t('customerFavourites.promptNotNow')}</button>
    </div>
  </section>;
}
