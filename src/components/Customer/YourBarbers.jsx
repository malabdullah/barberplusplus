import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Heart, Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useCustomerAuth } from '../../context/CustomerAuthContext';
import { useCustomerFavourites } from '../../context/CustomerFavouritesContext';
import BookingImage from './BookingImage';
import { favouriteBookingDraft, homeFavourites } from '../../utils/customerFavourites';
import { saveBookingDraft } from '../../utils/customerBookingDraft';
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
  const account = useRef(customer?.id); account.current = customer?.id;
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => { setOpening(''); setFailed(''); }, [customer?.id]);
  const shown = homeFavourites(items);
  if (authLoading || loading || error || !customer || !shown.length) return null;
  const display = (en, ar) => shopWording((arabic && ar) || en || '');
  const book = async item => {
    if (opening) return;
    const owner = customer.id;
    setOpening(item.targetId); setFailed('');
    try {
      const { customerBookingService } = await import('../../services/customerBooking.service');
      const catalog = await customerBookingService.getCatalog();
      // Ignore a slow reply after an account switch or after leaving Home.
      if (owner !== account.current || !mounted.current) return;
      const draft = favouriteBookingDraft(item, catalog);
      // A barber who moved shop needs the location review on the favourites page.
      if (item.kind === 'barber' && draft.barberId && draft.branchId !== item.shopId) { navigate('/customer/favourites'); return; }
      saveBookingDraft(draft); navigate('/book', { state: { bookingDraft: draft } });
    } catch { if (owner === account.current && mounted.current) setFailed(item.targetId); }
    finally { if (owner === account.current && mounted.current) setOpening(''); }
  };
  return <section className="yb-section" aria-labelledby="yb-title">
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
  </section>;
}
