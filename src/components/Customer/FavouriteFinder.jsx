import React, { useEffect, useMemo, useState } from 'react';
import { Loader2, MapPin } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import FavouriteButton from './FavouriteButton';
import BookingImage from './BookingImage';
import { customerBookingService } from '../../services/customerBooking.service';
import { isFavouriteTarget } from '../../utils/customerFavourites';
import { getBarberServices } from '../../utils/customerBooking';
import { shopWording } from '../../utils/customerTerminology';

const FIRST_PAGE = 8;
const PAGE = 12;
// Match regardless of case, accents, Arabic diacritics, tatweel, final forms and digit style.
const fold = value => String(value || '').normalize('NFKD').toLocaleLowerCase()
  .replace(/[\u064B-\u065F\u0670\u0300-\u036f\u0640]/g, '')
  .replace(/[\u0622\u0623\u0625]/g, '\u0627').replace(/[\u0649\u06CC]/g, '\u064A').replace(/\u0629/g, '\u0647')
  .replace(/[\u0660-\u0669]/g, digit => String(digit.charCodeAt(0) - 0x660));

// Search the bookable shops and barbers and save any of them with the heart.
// Only adds or removes favourites; it never starts or changes a booking.
export default function FavouriteFinder({ disabled = false }) {
  const { t, i18n } = useTranslation();
  const tr = key => t(`customerFavourites.${key}`);
  const arabic = i18n.language.startsWith('ar');
  const [catalog, setCatalog] = useState(null);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(FIRST_PAGE);
  useEffect(() => {
    let active = true; setFailed(false);
    customerBookingService.getCatalog().then(result => { if (active) setCatalog(result); }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [retry]);
  useEffect(() => { setLimit(FIRST_PAGE); }, [query]);
  const display = item => shopWording(arabic && item?.nameAr || item?.name || '');
  const cityLabel = shop => shop?.city ? t(`customerBooking.cities.${shop.city}`, { defaultValue: arabic && shop.cityAr || shop.city }) : '';
  const entries = useMemo(() => {
    if (!catalog) return [];
    const shops = new Map(catalog.branches.filter(shop => isFavouriteTarget(shop.id) && shop.city).map(shop => [shop.id, shop]));
    const shopRows = [...shops.values()].map(shop => ({ kind: 'shop', id: shop.id, item: shop, shop,
      text: [shop.name, shop.nameAr, shop.area, shop.areaAr, shop.city, shop.cityAr].map(fold).join(' ') }));
    const barberRows = catalog.barbers.filter(barber => isFavouriteTarget(barber.id) && shops.has(barber.branchId)
      && getBarberServices(catalog, barber.branchId, barber.id).length).map(barber => {
      const shop = shops.get(barber.branchId);
      return { kind: 'barber', id: barber.id, item: barber, shop,
        text: [barber.name, barber.nameAr, shop.name, shop.nameAr, shop.area, shop.areaAr].map(fold).join(' ') };
    });
    return [...shopRows, ...barberRows];
  }, [catalog]);
  const words = fold(query).split(/\s+/).filter(Boolean);
  const matches = words.length ? entries.filter(entry => words.every(word => entry.text.includes(word))) : entries;
  return <section className="cf-add" aria-labelledby="favourite-add-title">
    <header><h2 id="favourite-add-title">{tr('addTitle')}</h2><p>{tr('addHint')}</p></header>
    <div className="cf-search">
      <label className="cb-field-label" htmlFor="favourite-search">{tr('searchLabel')}</label>
      <input id="favourite-search" className="cb-input" type="search" autoComplete="off" maxLength={80} value={query}
        placeholder={tr('searchPlaceholder')} onChange={event => setQuery(event.target.value)} disabled={!catalog} />
    </div>
    {failed ? <p className="cb-alert" role="status">{tr('catalogError')} <button type="button" className="cb-text-button" onClick={() => setRetry(value => value + 1)}>{tr('retry')}</button></p>
      : !catalog ? <p className="ca-loading" role="status"><Loader2 className="cb-spinner" size={20} aria-hidden="true" />{t('customerAuth.loading')}</p>
        : !matches.length ? <p className="cf-group-empty" role="status">{tr('noMatches')}</p>
          : <div className="cf-list">{matches.slice(0, limit).map(entry => <article className="cf-item" key={`${entry.kind}:${entry.id}`}>
            <BookingImage src={entry.kind === 'shop' ? entry.item.logoUrl : entry.item.avatarUrl} name={display(entry.item)} person={entry.kind === 'barber'} />
            <div className="cf-item-copy"><h3>{display(entry.item)}</h3>
              {entry.kind === 'barber' ? <p>{t('customerFavourites.barberAt', { shop: display(entry.shop) })}</p>
                : <p className="cf-location"><MapPin size={15} aria-hidden="true" />{[...new Set([arabic && entry.shop.areaAr || entry.shop.area, cityLabel(entry.shop)].filter(Boolean))].join(arabic ? '، ' : ', ')}</p>}
            </div>
            <FavouriteButton kind={entry.kind} targetId={entry.id} name={display(entry.item)} disabled={disabled} />
          </article>)}</div>}
    {catalog && matches.length > limit && <button type="button" className="cb-secondary cf-add-more" onClick={() => setLimit(value => value + PAGE)}>{tr('showMore')}</button>}
  </section>;
}
