import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Heart, Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useCustomerAuth } from '../../context/CustomerAuthContext';
import { useCustomerFavourites } from '../../context/CustomerFavouritesContext';
import BookingImage from './BookingImage';
import { favouriteBookingDraft, favouriteDraftBookable, homeFavourites } from '../../utils/customerFavourites';
import { forgetBookingReturn, readBookingDraft, readBookingReturnDraft, saveBookingDraft, saveBookingReceipt } from '../../utils/customerBookingDraft';
import { hasBookingSelection } from '../../utils/bookingEntry';
import ReplaceBookingDialog from './ReplaceBookingDialog';
import { shopWording } from '../../utils/customerTerminology';
import './YourBarbers.css';

// "Your barbers" on Home: signed-in customers with at least one favourite.
export default function YourBarbers() {
  const { customer, loading: authLoading } = useCustomerAuth();
  const { items, loading, error } = useCustomerFavourites();
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const arabic = i18n.language.startsWith('ar');
  const tr = (key, options) => t(`customerFavourites.${key}`, options);
  const [opening, setOpening] = useState('');
  const [failed, setFailed] = useState('');
  const [pending, setPending] = useState(null);
  const account = useRef(customer?.id); account.current = customer?.id;
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => { setOpening(''); setFailed(''); setPending(null); }, [customer?.id]);
  const shown = homeFavourites(items);
  const hidden = authLoading || loading || error || !customer || !shown.length;
  if (hidden && !pending) return null;
  const display = (en, ar) => shopWording((arabic && ar) || en || '');
  const start = draft => {
    forgetBookingReturn(); saveBookingReceipt(null); saveBookingDraft(draft);
    navigate('/book', { state: { bookingDraft: draft } });
  };
  // Keep resumes the booking in progress exactly as it was saved.
  const keep = () => { setPending(null); navigate('/book'); };
  // Dismissing (Escape, back gesture) keeps the booking in progress and stays on Home.
  const dismiss = () => setPending(null);
  const book = async item => {
    if (opening) return;
    const owner = customer.id;
    setOpening(item.targetId); setFailed('');
    try {
      const [{ customerBookingService }, { pendingPaymentKey }] = await Promise.all([
        import('../../services/customerBooking.service'), import('./BookingPaymentReturn'),
      ]);
      const catalog = await customerBookingService.getCatalog();
      // Ignore a slow reply after an account switch or after leaving Home.
      if (owner !== account.current || !mounted.current) return;
      const draft = favouriteBookingDraft(item, catalog);
      // Recheck against the fresh catalogue: a favourite that moved or stopped
      // taking bookings goes to the favourites page, and no draft is written.
      if (!favouriteDraftBookable(item, draft)) { navigate('/customer/favourites'); return; }
      // An online payment still being confirmed owns /book: show its status and write nothing.
      if (pendingPaymentKey()) { navigate('/book'); return; }
      // Never overwrite a booking in progress without the customer's choice.
      if (hasBookingSelection(readBookingReturnDraft() || readBookingDraft())) { setPending(draft); return; }
      start(draft);
    } catch { if (owner === account.current && mounted.current) setFailed(item.targetId); }
    finally { if (owner === account.current && mounted.current) setOpening(''); }
  };
  // The dialog sits outside the row so an open choice survives a favourites reload.
  return <>{!hidden && <section className="yb-section" aria-labelledby="yb-title">
    <header className="yb-heading">
      <h2 id="yb-title">{tr('yourBarbers')}</h2>
      <Link to="/customer/favourites" className="yb-see-all">{tr('seeAll')}<ArrowRight size={16} aria-hidden="true" /></Link>
    </header>
    <ul className="yb-list">{shown.map(item => {
      const name = display(item.name, item.nameAr);
      const place = item.kind === 'barber' ? display(item.shopName, item.shopNameAr) : tr('savedShop');
      const ready = item.available && !item.locationChanged;
      return <li className="yb-card" key={`${item.kind}:${item.targetId}`}>
        <div className="yb-card-top"><BookingImage src={item.imageUrl} name={name} person={item.kind === 'barber'} /><Heart className="yb-heart" size={18} fill="currentColor" aria-hidden="true" /></div>
        <h3>{name}</h3>
        <p>{place}</p>
        {ready
          ? <button type="button" className="yb-action" disabled={Boolean(opening)} onClick={() => book(item)}>{opening === item.targetId && <Loader2 className="yb-spinner" size={17} aria-hidden="true" />}{tr(item.kind === 'barber' ? 'bookAgain' : 'bookShop')}</button>
          : <Link className="yb-action yb-action-quiet" to="/customer/favourites">{tr(item.available ? 'reviewLocation' : 'viewDetails')}</Link>}
        {failed === item.targetId && <p className="yb-error" role="alert">{tr('bookingError')}</p>}
      </li>;
    })}</ul>
  </section>}
    <ReplaceBookingDialog id="yb-replace" open={Boolean(pending)} onKeep={keep} onDismiss={dismiss} onReplace={() => { const draft = pending; setPending(null); if (draft) start(draft); }} />
  </>;
}
