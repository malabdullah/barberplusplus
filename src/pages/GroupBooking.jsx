import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Calendar, CheckCircle2, Loader2, Minus, Plus, Store, Users } from 'lucide-react';
import { useCustomerAuth } from '../context/CustomerAuthContext';
import { usePublicNavigationBusy } from '../components/Public/PublicNavigationContext';
import { customerBookingService } from '../services/customerBooking.service';
import { customerAuthService } from '../services/customerAuth.service';
import ConfirmationFavourites from '../components/Customer/ConfirmationFavourites';
import { IconLogo, PaymentCard, PaymentRow } from '../components/Customer/PaymentMethodPicker';
import { shopWording } from '../utils/customerTerminology';
import { addBookingDays, getBarberServices, getKuwaitDate } from '../utils/customerBooking';
import { GROUP_DEFAULT_MAX, ME, cleanPersonName, expandUnits, groupPeople, personStartTimes, validPersonName } from '../utils/groupBooking';
import './CustomerBooking.css';
import './CustomerAuth.css';
import './CustomerAccount.css';
import './GroupBooking.css';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NEW = 'new:';
// Codes the customer-booking Function returns only when the group was not
// saved (validation, verification and booking-rule refusals).
const DEFINITE_REFUSALS = ['SLOT_UNAVAILABLE', 'PRICE_CHANGED', 'GROUP_TOO_LARGE', 'GROUP_PAY_AT_SHOP_ONLY', 'INVALID_PERSON_NAME', 'SELF_BOOKING_NOT_ALLOWED',
  'BILLING_BOOKING_UNAVAILABLE', 'BOOKING_UNAVAILABLE', 'PHONE_VERIFICATION_REQUIRED', 'VERIFICATION_REQUIRED', 'AUTH_REQUIRED', 'EMAIL_REQUIRED',
  'BOOKING_POLICY_CHANGED', 'INVALID_DATE', 'INVALID_SELECTION', 'INVALID_REQUEST', 'NOT_AVAILABLE', 'FORBIDDEN'];
const KNOWN_ERRORS = ['SLOT_UNAVAILABLE', 'PRICE_CHANGED', 'GROUP_TOO_LARGE', 'GROUP_PAY_AT_SHOP_ONLY', 'INVALID_PERSON_NAME', 'SELF_BOOKING_NOT_ALLOWED',
  'BILLING_BOOKING_UNAVAILABLE', 'PHONE_VERIFICATION_REQUIRED', 'UNCERTAIN_EXPIRED', 'EMAIL_REQUIRED', 'BOOKING_POLICY_CHANGED', 'INVALID_DATE', 'UNASSIGNED', 'DUPLICATE_SERVICE', 'NEED_TWO', 'UNCERTAIN'];

// Books back-to-back appointments with one barber for several people in one
// checkout. Each person gets an ordinary appointment, paid at the shop.
export default function GroupBooking() {
  const { t, i18n } = useTranslation(); const tr = (key, options) => t(`groupBooking.${key}`, options);
  const arabic = i18n.language.startsWith('ar'); const locale = arabic ? 'ar-KW' : 'en-KW';
  const { customer, loading: authLoading } = useCustomerAuth();
  const [params] = useSearchParams();
  const branchId = uuid.test(params.get('shop') || '') ? params.get('shop') : '';
  const barberId = uuid.test(params.get('barber') || '') ? params.get('barber') : '';
  const [catalog, setCatalog] = useState(null);
  const [catalogError, setCatalogError] = useState('');
  const [people, setPeople] = useState({ list: [], limit: 0 });
  const [quantities, setQuantities] = useState({});
  const [units, setUnits] = useState([]);
  const [newNames, setNewNames] = useState({});
  const [saveNew, setSaveNew] = useState({});
  const [date, setDate] = useState(getKuwaitDate());
  const [quote, setQuote] = useState(null);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [time, setTime] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [receipt, setReceipt] = useState(null);
  const [locked, setLocked] = useState(false);
  const pending = useRef(null);
  const newCounter = useRef(0);
  usePublicNavigationBusy(busy);
  const frozen = busy || error === 'UNCERTAIN' || locked;
  useEffect(() => { document.title = `${tr('title')} | Barber++`; }, [t]);
  useEffect(() => {
    let active = true;
    customerBookingService.getCatalog().then(result => { if (active) setCatalog(result); }).catch(failure => { if (active) setCatalogError(failure.message || 'UNAVAILABLE'); });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    if (!customer?.id) return undefined;
    let active = true;
    customerAuthService.savedPeople().then(result => { if (active) setPeople({ list: result.people || [], limit: result.limit || 0 }); }).catch(() => {});
    return () => { active = false; };
  }, [customer?.id]);
  const name = item => shopWording(arabic && item?.nameAr ? item.nameAr : item?.name || '');
  const money = value => new Intl.NumberFormat(locale, { style: 'currency', currency: 'KWD' }).format(value);
  const timeLabel = value => new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kuwait' }).format(new Date(`2000-01-01T${value}:00+03:00`));
  const branch = catalog?.branches.find(item => item.id === branchId);
  const barber = catalog?.barbers.find(item => item.id === barberId && item.branchId === branchId);
  const services = useMemo(() => (catalog && barber ? getBarberServices(catalog, branchId, barberId) : []), [catalog, barber, branchId, barberId]);
  const maxPeople = quote?.max_people || GROUP_DEFAULT_MAX;
  const totalUnits = Object.values(quantities).reduce((sum, value) => sum + value, 0);
  const grouped = groupPeople(units);
  const personLabel = key => key === ME ? tr('me', { name: customer?.name || '' })
    : key.startsWith(NEW) ? cleanPersonName(newNames[key]) || tr('newPerson') : people.list.find(item => item.id === key)?.name || '';
  const namesValid = grouped.people.every(person => person.key === ME || (person.key.startsWith(NEW) ? validPersonName(newNames[person.key]) : Boolean(personLabel(person.key))));
  const planError = !totalUnits ? '' : grouped.error || (grouped.people.length > maxPeople ? 'GROUP_TOO_LARGE' : '') || (!namesValid ? 'INVALID_PERSON_NAME' : '');
  const ready = Boolean(totalUnits && !planError);
  // Times depend only on services, so typing a name never refetches them.
  const request = useMemo(() => ready ? {
    branchId, barberId, date, people: grouped.people.map(person => ({ serviceIds: person.serviceIds })),
  } : null, [ready, branchId, barberId, date, JSON.stringify(grouped.people.map(person => person.serviceIds))]);
  const requestKey = JSON.stringify(request);
  useEffect(() => {
    setTime(''); setQuote(current => (request ? current : null));
    if (!request) return undefined;
    let active = true; setSlotsLoading(true); setError('');
    customerBookingService.groupSlots(request)
      .then(result => { if (active) setQuote(result); })
      .catch(failure => { if (active) { setQuote(null); setError(failure.message || 'UNAVAILABLE'); } })
      .finally(() => { if (active) setSlotsLoading(false); });
    return () => { active = false; };
  }, [requestKey]);
  // A changed plan needs a fresh checkout; an unchanged one may be retried.
  const namesKey = JSON.stringify(grouped.people.map(person => person.key === ME ? null : personLabel(person.key)));
  useEffect(() => { if (error !== 'UNCERTAIN' && error !== 'UNCERTAIN_EXPIRED') pending.current = null; }, [requestKey, time, notes, namesKey]);
  const changeQuantity = (serviceId, delta) => {
    const next = { ...quantities, [serviceId]: Math.max(0, Math.min(maxPeople, (quantities[serviceId] || 0) + delta)) };
    if (!next[serviceId]) delete next[serviceId];
    setQuantities(next); setUnits(current => expandUnits(next, current)); setError('');
  };
  const assign = (key, person) => {
    setUnits(current => current.map(unit => unit.key === key ? { ...unit, person } : unit)); setError('');
  };
  const message = code => tr(`errors.${KNOWN_ERRORS.includes(code) ? code : 'UNAVAILABLE'}`, { max: maxPeople });
  const confirm = async () => {
    if (busy || !request || !time || !quote) return;
    setBusy(true); setError('');
    try {
      // The same signed checkout is reused for a retry after an uncertain reply,
      // so the server returns the original bookings instead of new ones.
      if (!pending.current) {
        const proof = await customerBookingService.accountProof();
        pending.current = { ...request, time, notes, verification: proof.verification, language: arabic ? 'ar' : 'en', bookingPolicy: quote.booking_policy || undefined,
          people: grouped.people.map((person, index) => ({ serviceIds: person.serviceIds, name: person.key === ME ? null : personLabel(person.key),
            expectedPrice: String(quote.people[index].price), expectedDuration: String(quote.people[index].duration) })) };
      }
      let result;
      try { result = await customerBookingService.groupBook(pending.current); }
      catch (failure) {
        // Only a definite server refusal proves nothing was booked. A timeout,
        // network failure, error page or unknown code may still have
        // committed: never start a new checkout blindly.
        if (!DEFINITE_REFUSALS.includes(failure?.message)) throw new Error('UNCERTAIN', { cause: failure });
        // A retry after an uncertain reply that is refused (an expired checkout,
        // or a shop policy that changed since) cannot show whether the first
        // attempt committed: only the account can tell, so keep the checkout.
        if (error === 'UNCERTAIN') throw new Error('UNCERTAIN_EXPIRED', { cause: failure });
        throw failure;
      }
      // Saving new names is a convenience; the bookings already stand.
      for (const person of grouped.people) {
        if (person.key.startsWith(NEW) && saveNew[person.key]) await customerAuthService.savePerson(cleanPersonName(newNames[person.key])).catch(() => {});
      }
      setReceipt(result); pending.current = null;
    } catch (failure) {
      setError(failure.message || 'UNAVAILABLE');
      if (failure.message !== 'UNCERTAIN' && failure.message !== 'UNCERTAIN_EXPIRED') pending.current = null;
      if (failure.message === 'UNCERTAIN_EXPIRED') setLocked(true);
    } finally { setBusy(false); }
  };
  const back = <Link className="cb-text-button ca-back" to="/book"><ArrowLeft size={18} aria-hidden="true" />{tr('back')}</Link>;
  const shell = children => <div className="customer-booking ca-page gb-page" dir={arabic ? 'rtl' : 'ltr'}><main className="ca-main ca-account">{children}</main></div>;
  if (authLoading || (!catalog && !catalogError)) return shell(<p className="ca-loading" role="status"><Loader2 className="cb-spinner" size={22} aria-hidden="true" />{t('customerAuth.loading')}</p>);
  if (!customer) return shell(<>{back}<header className="ca-account-heading"><div><h1>{tr('title')}</h1></div></header>
    <section className="cf-empty"><Users size={34} aria-hidden="true" /><h2>{tr('signInTitle')}</h2><p>{tr('signInText')}</p><Link className="cb-primary" to="/customer/sign-in">{t('customerAuth.signIn')}</Link></section></>);
  if (catalogError || !branch || !barber || !services.length) return shell(<>{back}<p className="cb-alert" role="alert">{tr(catalogError ? 'errors.UNAVAILABLE' : 'chooseBarberFirst')}</p></>);
  // Optional hearts for this visit's shop and barber; saving never changes the booking.
  const favourites = <ConfirmationFavourites arabic={false} disabled={busy} receipt={{ branchId: branch.id, branchName: name(branch), barberId: barber.id, barberName: name(barber) }} />;
  if (receipt) return shell(<>
    <header className="ca-account-heading"><div><p className="ca-eyebrow"><CheckCircle2 size={16} aria-hidden="true" /> {tr('bookedEyebrow')}</p><h1>{tr('bookedTitle', { count: receipt.bookings.length })}</h1></div></header>
    <p className="gb-lead">{tr('bookedText', { shop: name(branch), barber: name(barber) })}</p>
    <ul className="gb-plan">{receipt.bookings.map(item => <li key={item.id}><strong dir="auto">{item.personName || tr('me', { name: customer.name })}</strong><span>{timeLabel(item.time)} · {item.services.map(service => arabic && service.nameAr ? service.nameAr : service.name).join(arabic ? '، ' : ', ')}</span><span>{money(item.price)} · {t(`bookings.status.${item.status}`, { defaultValue: item.status })}</span></li>)}</ul>
    <p className="gb-note">{tr('payAtShop')}</p>
    {favourites}
    <div className="gb-actions"><Link className="cb-primary" to="/customer/account">{tr('viewAppointments')}</Link></div>
  </>);
  const startTimes = time && quote ? personStartTimes(time, quote.people.map(item => item.duration)) : [];
  const choices = [{ value: ME, label: tr('me', { name: customer.name }) }, ...people.list.map(item => ({ value: item.id, label: item.name }))];
  const newKeys = [...new Set(units.filter(unit => unit.person.startsWith(NEW)).map(unit => unit.person))];
  return shell(<>
    {back}
    <header className="ca-account-heading"><div><p className="ca-eyebrow">{name(branch)} · {name(barber)}</p><h1>{tr('title')}</h1><p className="gb-lead">{tr('intro', { max: maxPeople })}</p></div></header>
    {error && <div className="cb-alert" role="alert"><span>{message(error)}</span>{error === 'UNCERTAIN' && <button type="button" className="cb-text-button" disabled={busy} onClick={confirm}>{tr('checkAgain')}</button>}{error === 'UNCERTAIN_EXPIRED' && <Link className="cb-text-button" to="/customer/account">{tr('viewAppointments')}</Link>}</div>}

    <section className="gb-step" aria-labelledby="gb-services"><h2 id="gb-services">{tr('servicesTitle')}</h2><p className="gb-hint">{tr('servicesHint')}</p>
      <ul className="gb-services">{services.map(service => { const count = quantities[service.id] || 0; return <li key={service.id} className={count ? 'selected' : ''}>
        <span className="gb-service-copy"><strong>{name(service)}</strong><span>{tr('minutes', { count: service.duration })} · {money(service.price)}</span></span>
        <span className="gb-stepper" role="group" aria-label={tr('quantityLabel', { service: name(service) })}>
          <button type="button" onClick={() => changeQuantity(service.id, -1)} disabled={!count || frozen} aria-label={tr('fewer', { service: name(service) })}><Minus size={16} aria-hidden="true" /></button>
          <output aria-live="polite">{count}</output>
          <button type="button" onClick={() => changeQuantity(service.id, 1)} disabled={count >= maxPeople || totalUnits >= 10 * maxPeople || frozen} aria-label={tr('more', { service: name(service) })}><Plus size={16} aria-hidden="true" /></button>
        </span></li>; })}</ul>
    </section>

    {units.length > 0 && <section className="gb-step" aria-labelledby="gb-who"><h2 id="gb-who">{tr('whoTitle')}</h2><p className="gb-hint">{tr('whoHint')}</p>
      <ul className="gb-assign">{units.map(unit => { const service = services.find(item => item.id === unit.serviceId); const count = quantities[unit.serviceId] || 0; const position = Number(unit.key.split(':')[1]) + 1; return <li key={unit.key}>
        <label htmlFor={`gb-unit-${unit.key}`}>{count > 1 ? tr('serviceNumber', { service: name(service), number: position, count }) : name(service)}</label>
        <select id={`gb-unit-${unit.key}`} className="cb-input" value={unit.person} disabled={frozen} onChange={event => assign(unit.key, event.target.value === 'add' ? `${NEW}${++newCounter.current}` : event.target.value)}>
          <option value="">{tr('choosePerson')}</option>
          {choices.map(choice => <option key={choice.value} value={choice.value}>{choice.label}</option>)}
          {newKeys.map(key => <option key={key} value={key}>{personLabel(key)}</option>)}
          <option value="add">{tr('addPerson')}</option>
        </select>
      </li>; })}</ul>
      {newKeys.map(key => <div key={key} className="gb-new-person">
        <label htmlFor={`gb-name-${key}`}>{tr('newNameLabel')}</label>
        <input id={`gb-name-${key}`} className="cb-input" value={newNames[key] || ''} maxLength={40} autoComplete="off" placeholder={tr('newNamePlaceholder')} disabled={frozen}
          onChange={event => setNewNames(current => ({ ...current, [key]: event.target.value }))} aria-invalid={Boolean(newNames[key]) && !validPersonName(newNames[key])} />
        {(people.list.length < people.limit) && <label className="gb-check"><input type="checkbox" checked={Boolean(saveNew[key])} disabled={frozen} onChange={event => setSaveNew(current => ({ ...current, [key]: event.target.checked }))} />{tr('saveToPeople')}</label>}
      </div>)}
      {planError && <p className="cb-field-error" role="status">{message(planError)}</p>}
      {!people.list.length && <p className="gb-hint"><Link to="/customer/people">{tr('managePeople')}</Link></p>}
    </section>}

    {ready && <section className="gb-step" aria-labelledby="gb-time"><h2 id="gb-time">{tr('timeTitle')}</h2>
      <label htmlFor="gb-date" className="cb-field-label">{t('customerBooking.dateLabel')}</label>
      <input id="gb-date" className="cb-input cb-date" type="date" value={date} min={getKuwaitDate()} max={addBookingDays(getKuwaitDate(), barber.maxBookingDays || 30)} disabled={frozen} onChange={event => setDate(event.target.value)} />
      <p className="cb-helper">{t('customerBooking.kuwaitTime')}</p>
      {slotsLoading ? <p className="cb-loading" role="status"><Loader2 size={20} className="cb-spinner" aria-hidden="true" />{t('customerBooking.loadingTimes')}</p>
        : quote && (quote.slots.length ? <fieldset className="cb-time-options"><legend className="sr-only">{tr('timeTitle')}</legend>{quote.slots.map(slot => <label key={slot} className={time === slot ? 'selected' : ''}><input type="radio" name="gb-time" checked={time === slot} disabled={frozen} onChange={() => setTime(slot)} /><span>{timeLabel(slot)}</span></label>)}</fieldset>
          : <div className="cb-empty"><Calendar size={28} aria-hidden="true" /><h3>{tr('noTimes')}</h3><p>{tr('noTimesHint')}</p></div>)}
    </section>}

    {ready && time && quote && <section className="gb-step" aria-labelledby="gb-review"><h2 id="gb-review">{tr('reviewTitle')}</h2>
      <ul className="gb-plan">{grouped.people.map((person, index) => <li key={person.key}><strong dir="auto">{personLabel(person.key)}</strong>
        <span>{timeLabel(startTimes[index])} · {person.serviceIds.map(id => name(services.find(item => item.id === id))).join(arabic ? '، ' : ', ')}</span>
        <span>{tr('minutes', { count: quote.people[index].duration })} · {money(quote.people[index].price)}</span></li>)}</ul>
      <p className="gb-total"><span>{tr('total')}</span><strong>{money(quote.price)}</strong></p>
      {/* Group visits are paid at the shop: show it as the one payment choice so it is not missed. */}
      <PaymentCard name="gb-payment" title={tr('paymentTitle')} disabled={frozen}>
        <PaymentRow name="gb-payment" id="shop" checked onSelect={() => {}} logo={<IconLogo><Store /></IconLogo>}
          label={t('customerBooking.payAtShop')} detail={tr('onlineNotForGroups')} />
      </PaymentCard>
      {quote.confirmation_required && <p className="gb-note">{tr('needsConfirmation')}</p>}
      {favourites}
      <label htmlFor="gb-notes" className="cb-field-label">{tr('notesLabel')}</label>
      <textarea id="gb-notes" className="cb-input" rows={3} maxLength={500} value={notes} disabled={frozen} onChange={event => setNotes(event.target.value)} />
      <div className="gb-actions"><button type="button" className="cb-primary" disabled={busy || slotsLoading || locked} onClick={confirm}>{busy && <Loader2 size={18} className="cb-spinner" aria-hidden="true" />}{tr('confirm', { count: grouped.people.length })}</button></div>
    </section>}
  </>);
}
