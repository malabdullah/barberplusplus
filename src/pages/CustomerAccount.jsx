import React, { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { CalendarDays, CheckCircle2, ChevronRight, Loader2, Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react';
import UpcomingBookingActions from '../components/Customer/UpcomingBookingActions';
import BookingShareControls from '../components/Customer/BookingShareControls';
import BookingRating from '../components/Customer/BookingRating';
import FavouriteButton from '../components/Customer/FavouriteButton';
import FavouriteFeedback from '../components/Customer/FavouriteFeedback';
import FavouritePrompt from '../components/Customer/FavouritePrompt';
import CustomerSignOutButton from '../components/Customer/CustomerSignOutButton';
import { useCustomerAuth } from '../context/CustomerAuthContext';
import { customerAuthService } from '../services/customerAuth.service';
import { customerBookingService } from '../services/customerBooking.service';
import { appointmentDate, isPastAppointment, rebookingDraft } from '../utils/customerRebooking';
import { favouritePromptBookingIds, isFavouriteTarget } from '../utils/customerFavourites';
import { saveBookingDraft } from '../utils/customerBookingDraft';
import { GCC_COUNTRIES } from '../constants/countries';
import { validatePhoneNumber } from '../utils/validation';
import { shopWording } from '../utils/customerTerminology';
import { usePublicNavigationBusy } from '../components/Public/PublicNavigationContext';
import { walletTestEnvironment } from '../lib/runtimeConfig';
import { walletRpc } from '../services/bWallet.service';
import './CustomerBooking.css';
import './CustomerAuth.css';
import './CustomerAccount.css';

export default function CustomerAccount() {
  const { t, i18n } = useTranslation();
  const tr = key => t(`customerAuth.${key}`);
  const { customer, loading, error: accountError, refresh, logout, updateProfile } = useCustomerAuth();
  const navigate = useNavigate();
  const [bookings, setBookings] = useState([]);
  const [appointmentMessage, setAppointmentMessage] = useState('');
  // Favourites messages show on Upcoming only after a heart is tapped here.
  const [heartTapped, setHeartTapped] = useState(false);
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({ name: '', email: '', countryCode: '+965', phone: '' });
  const [busy, setBusy] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [showPast, setShowPast] = useState(false);
  const [rebookingId, setRebookingId] = useState('');
  const [rebookErrorId, setRebookErrorId] = useState('');
  const accountRequest = useRef(0);
  const errorRef = useRef(null);
  const arabic = i18n.language.startsWith('ar');
  const locale = arabic ? 'ar-KW' : 'en-KW';
  usePublicNavigationBusy(busy || Boolean(rebookingId));
  useEffect(() => { document.title = `${t('customerAuth.myAccount')} | Barber++`; }, [t]);
  useEffect(() => { if (error) errorRef.current?.focus(); }, [error]);
  useEffect(() => {
    accountRequest.current++;
    setBookings([]); setAppointmentMessage(''); setRebookingId(''); setRebookErrorId('');
    if (accountError) return <p className="cb-alert" role="alert">{t('accountMode.loadFailed')} <button type="button" onClick={refresh}>{t('common.retry')}</button></p>;
  if (!customer) return undefined;
    let active = true; setListLoading(true); setListError(false);
    customerAuthService.bookings().then(data => { if (active) setBookings(data); }).catch(() => { if (active) setListError(true); }).finally(() => { if (active) setListLoading(false); });
    let polling = false;
    const refreshNotices = async () => {
      if (polling || document.visibilityState !== 'visible') return;
      polling = true;
      try {
        const latest = await customerAuthService.bookings();
        if (!active) return;
        // Merge only staff cancellations so background refreshes cannot undo a
        // rating or a successful customer reschedule that just returned.
        const notices = new Map(latest.filter(item => item.staff_cancellation).map(item => [item.id, item]));
        setBookings(items => items.map(item => notices.get(item.id) || item));
      } catch { /* The history view still works if a background refresh fails. */ }
      finally { polling = false; }
    };
    const timer = window.setInterval(refreshNotices, 30000);
    window.addEventListener('focus', refreshNotices);
    return () => {
      active = false; accountRequest.current++;
      window.clearInterval(timer);
      window.removeEventListener('focus', refreshNotices);
    };
  }, [customer?.id, retry]);
  const edit = () => {
    setForm({ name: customer.name, email: customer.email || '', countryCode: customer.countryCode || '+965', phone: customer.phone || '' });
    setEditing(true); setSaved(false); setError('');
  };
  const submit = async event => {
    event.preventDefault(); if (busy) return;
    setError(''); setSaved(false);
    if (form.name.trim().length < 2 || form.name.trim().length > 120 || !form.email || form.email.trim().length > 254 || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(form.email.trim()) || form.phone && !validatePhoneNumber(form.phone.replace(/[\s()-]/g, ''), form.countryCode).valid) { setError(tr('errors.INVALID_DETAILS')); return; }
    setBusy(true);
    try {
      await updateProfile({...form,email:customer.email || ''}); setEditing(false); setSaved('profile');
    } catch (failure) { setError(tr(failure.message === 'PHONE_IN_USE' ? 'errors.PHONE_IN_USE' : 'errors.UNAVAILABLE')); }
    finally { setBusy(false); }
  };
  const signOut = async () => {
    if (busy) return;
    setSigningOut(true); setBusy(true); setError('');
    try { await logout(); navigate('/book', { replace: true }); }
    catch { setSigningOut(false); setError(tr('errors.UNAVAILABLE')); }
    finally { setBusy(false); }
  };
  const repeatBooking = async booking => {
    if (busy || rebookingId) return;
    const request = accountRequest.current;
    setRebookingId(booking.id); setRebookErrorId('');
    try {
      const catalog = await customerBookingService.getCatalog();
      if (request !== accountRequest.current) return;
      const draft = rebookingDraft(booking, catalog);
      saveBookingDraft(draft);
      navigate('/book', { state: { rebookingDraft: draft } });
    } catch { if (request === accountRequest.current) setRebookErrorId(booking.id); }
    finally { if (request === accountRequest.current) setRebookingId(''); }
  };
  const updateRating = (bookingId, ratings) => {
    setBookings(items => items.map(item => item.id === bookingId ? { ...item, ...ratings } : item));
  };
  const updateAppointment = (changed, message) => {
    setBookings(items => items.map(item => item.id === changed.id ? { ...item, ...changed } : item));
    setAppointmentMessage(message);
  };
  const now = Date.now();
  const appointments = bookings.filter(booking => isPastAppointment(booking, now) === showPast)
    .sort((a, b) => (appointmentDate(a) - appointmentDate(b)) * (showPast ? -1 : 1));
  const favouritePrompts = showPast ? favouritePromptBookingIds(bookings) : new Set();
  const location = useLocation();
  const [walletOwner, setWalletOwner] = useState(null);
  const [walletOff, setWalletOff] = useState(null);
  useEffect(() => {
    if (!walletTestEnvironment || !customer?.id) return;
    let active = true;
    walletRpc('status').then(status => { if (active) (status.enabled ? setWalletOwner : setWalletOff)(customer.id); })
      .catch(() => { if (active) setWalletOff(customer.id); });
    return () => { active = false; };
  }, [customer?.id]);
  const dateOptions = { timeZone: 'Asia/Kuwait' };
  if (!loading && !customer) return <Navigate to={signingOut ? '/book' : '/customer/sign-in'} state={{ returnTo: '/customer/account' }} replace />;
  return <div className="customer-booking ca-page" dir={arabic ? 'rtl' : 'ltr'}><main className="ca-main ca-account">
    {loading ? <p className="ca-loading" role="status"><Loader2 className="cb-spinner" size={24} aria-hidden="true" />{tr('loading')}</p> : <>
      <header className="ca-account-heading">
        <div><p className="ca-eyebrow">{tr('customerAccount')}</p><h1>{tr('myAccount')}</h1><p className="cb-intro">{tr('account.intro')}</p></div>
        <Link className="cb-primary" to="/book"><Plus size={18} aria-hidden="true" />{tr('bookNow')}</Link>
      </header>
      <div className="ca-account-layout">
        <section className="ca-profile-panel" aria-labelledby="profile-title">
          <header className="ca-section-heading"><h2 id="profile-title">{tr('account.profileTitle')}</h2>{!editing && <button type="button" className="cb-text-button" onClick={edit} disabled={busy}><Pencil size={16} aria-hidden="true" />{tr('editDetails')}</button>}</header>
          {error && <p className="cb-alert" role="alert" id="profile-error" ref={errorRef} tabIndex={-1}>{error}</p>}
          {saved && <p className="ca-profile-saved" role="status"><CheckCircle2 size={18} aria-hidden="true" />{tr(saved === 'email' ? 'email.changeSent' : 'profileSaved')}</p>}
          {editing ? <form onSubmit={submit} noValidate><fieldset className="cb-details-fields" disabled={busy}>
            <div className="ca-profile-field"><label className="cb-field-label" htmlFor="account-name">{tr('name')}</label><input className="cb-input" id="account-name" autoComplete="name" value={form.name} maxLength={120} onChange={event => setForm(current => ({ ...current, name: event.target.value }))} required /></div>
            <div className="ca-profile-field"><label className="cb-field-label" htmlFor="account-email">{tr('email.label')}</label><input className="cb-input" id="account-email" type="email" dir="ltr" value={customer.email || ''} readOnly aria-describedby="account-email-hint" /><p id="account-email-hint" className="cb-helper">{t('accountEmail.adminOnly')}</p></div>
            <div className="ca-profile-field"><label className="cb-field-label" htmlFor="account-phone">{tr('phone')} <span className="ca-optional">{tr('account.optional')}</span></label><div className="cb-phone-input" dir="ltr"><select aria-label={tr('countryCode')} value={form.countryCode} onChange={event => setForm(current => ({ ...current, countryCode: event.target.value }))}>{GCC_COUNTRIES.map(country => <option key={country.code} value={country.code}>{country.flag} {country.code}</option>)}</select><input id="account-phone" type="tel" autoComplete="tel-national" inputMode="tel" value={form.phone} maxLength={14} onChange={event => setForm(current => ({ ...current, phone: event.target.value.replace(/[^0-9\s()-]/g, '') }))} /></div></div>
            <div className="ca-profile-buttons"><button type="submit" className="cb-primary" disabled={busy}>{busy && <Loader2 size={18} className="cb-spinner" aria-hidden="true" />}{tr('save')}</button><button type="button" className="cb-secondary" disabled={busy} onClick={() => { setEditing(false); setError(''); }}>{tr('cancel')}</button></div>
          </fieldset></form> : <dl className="ca-profile-details">
            <div><dt>{tr('name')}</dt><dd>{customer.name}</dd></div>
            <div><dt>{tr('email.label')}</dt><dd><bdi>{customer.email || tr('notProvided')}</bdi></dd></div>
            <div><dt>{tr('phone')}</dt><dd><bdi>{customer.phone ? `${customer.countryCode} ${customer.phone}` : tr('notProvided')}</bdi></dd></div>
          </dl>}
          <div className="ca-profile-actions">{walletOwner && walletOwner === customer.id ? <Link to="/customer/wallet">{t('bWallet.title')}<ChevronRight size={18} aria-hidden="true" /></Link> : (!walletTestEnvironment || walletOff === customer.id) && <p className="ca-profile-soon"><span>{t('bWallet.title')}</span><span className="ca-profile-soon-badge">{t('bWallet.soon')}</span></p>}<Link to="/customer/favourites">{t('customerFavourites.title')}<ChevronRight size={18} aria-hidden="true" /></Link><Link to="/customer/people">{t('customerPeople.title')}<ChevronRight size={18} aria-hidden="true" /></Link><Link to="/customer/password">{t('customerPassword.title')}<ChevronRight size={18} aria-hidden="true" /></Link><Link to="/customer/sessions">{t('settings.activeSessions')}<ChevronRight size={18} aria-hidden="true" /></Link><Link to="/customer/activity">{t('accountTools.activity')}<ChevronRight size={18} aria-hidden="true" /></Link><Link to="/support?audience=customer">{t('settings.contactSupport')}<ChevronRight size={18} aria-hidden="true" /></Link></div>
          <section className="ca-account-controls" aria-label={tr('account.actions')}>
            <CustomerSignOutButton pending={signingOut} disabled={busy} onClick={signOut} />
            <Link className="ca-delete-account-link" to="/customer/delete-account" reloadDocument><Trash2 size={18} aria-hidden="true" /><span>{t('customerDeletion.title')}</span></Link>
          </section>
        </section>
        <section className="ca-appointments" aria-labelledby="appointments" onClickCapture={event => { if (event.target.closest?.('.cf-heart')) setHeartTapped(true); }}>
          <header className="ca-appointments-heading"><h2 id="appointments">{tr('myAppointments')}</h2><p>{tr('account.appointmentsIntro')}</p></header>
          <div className="ca-appointment-filters" role="group" aria-label={tr('myAppointments')}>
            <button type="button" aria-pressed={!showPast} onClick={() => setShowPast(false)}>{tr('account.upcoming')}</button>
            <button type="button" aria-pressed={showPast} onClick={() => setShowPast(true)}>{tr('account.pastAppointments')}</button>
          </div>
          {!showPast && bookings.filter(item => item.staff_cancellation && appointmentDate(item).getTime() > now - 86400000).map(item =>
            <div className="ca-staff-cancellation" role="status" key={item.id}>
              <p>{t('bookingPolicy.shopCancelled', { shop: shopWording((arabic && item.shop_name_ar) || item.shop_name), date: new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short', ...dateOptions }).format(appointmentDate(item)) })}</p>
              <p>{t('bookingPolicy.customerReason', { reason: item.staff_cancellation.reason })}</p>
            </div>)}
          {location.state?.paidRequestSent && <p role="status" className="ca-profile-saved">{t('bWallet.requestSent')}</p>}
          {appointmentMessage && <p className="ca-profile-saved" role="status">{appointmentMessage}</p>}
          {(showPast || heartTapped) && <FavouriteFeedback showSaved={false} />}
          {listLoading ? <p className="ca-appointments-state ca-loading" role="status"><Loader2 className="cb-spinner" size={22} aria-hidden="true" />{tr('loading')}</p> : listError ? <div className="cb-alert" role="alert">{tr('bookingsError')}<button type="button" onClick={() => setRetry(value => value + 1)}>{tr('retry')}</button></div> : !appointments.length ? <div className="ca-appointments-empty"><CalendarDays size={32} aria-hidden="true" /><h3>{tr(showPast ? 'account.noPastTitle' : 'account.noAppointmentsTitle')}</h3><p>{tr(showPast ? 'account.noPastDescription' : 'noAppointments')}</p><Link className="cb-text-button" to="/book">{tr('account.findShop')}<ChevronRight size={18} aria-hidden="true" /></Link></div> : <div className="ca-booking-list">{appointments.map(booking => {
            const date = appointmentDate(booking);
            const canRate = showPast && booking.status === 'completed'
              && date.getTime() + Number(booking.duration ?? 0) * 60000 <= now;
            return <article className="ca-booking-row" key={booking.id}>
              <div className="ca-booking-date" aria-hidden="true"><span>{new Intl.DateTimeFormat(locale, { month: 'short', ...dateOptions }).format(date)}</span><strong>{new Intl.DateTimeFormat(locale, { day: 'numeric', ...dateOptions }).format(date)}</strong></div>
              <div className="ca-booking-copy"><div className="ca-booking-heading">{isFavouriteTarget(booking.branch_id) ? <div className="ca-booking-shop"><h3>{shopWording(arabic && booking.shop_name_ar || booking.shop_name)}</h3><FavouriteButton kind="shop" targetId={booking.branch_id} name={shopWording(arabic && booking.shop_name_ar || booking.shop_name)} disabled={busy} /></div> : <h3>{shopWording(arabic && booking.shop_name_ar || booking.shop_name)}</h3>}<span className="ca-status" data-status={booking.status}>{t(`bookings.status.${booking.status === 'no_show' ? 'noShow' : booking.status}`)}</span></div>
                {isFavouriteTarget(booking.barber_id) ? <div className="ca-booking-barber"><p>{arabic && booking.barber_name_ar || booking.barber_name}</p><FavouriteButton kind="barber" targetId={booking.barber_id} name={arabic && booking.barber_name_ar || booking.barber_name} disabled={busy} /></div> : <p>{arabic && booking.barber_name_ar || booking.barber_name}</p>}{booking.group_id && <p className="ca-booking-person" dir="auto">{booking.person_name ? t('groupBooking.forPerson', { name: booking.person_name }) : t('groupBooking.forMe')}</p>}{booking.package && <p className="package-badge">{arabic && booking.package.name_ar || booking.package.name}</p>}<p>{(booking.services || []).map(item => arabic && item.name_ar || item.name).join(arabic ? '، ' : ', ')}</p>
                <div className="ca-booking-meta"><time dateTime={date.toISOString()}>{new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short', ...dateOptions }).format(date)}</time><strong>{new Intl.NumberFormat(locale, { style: 'currency', currency: 'KWD' }).format(booking.price)}</strong></div>
                {!showPast && <UpcomingBookingActions booking={booking} walletEnabled={walletOwner === customer.id} onChange={updateAppointment} onRefresh={() => setRetry(value => value + 1)} />}
                {showPast && booking.staff_cancellation && <p>{t('bookingPolicy.customerReason', { reason: booking.staff_cancellation.reason })}</p>}
                {canRate && <BookingRating bookingId={booking.id} shopRating={booking.shop_rating} barberRating={booking.barber_rating} onSaved={updateRating} />}
                {canRate && favouritePrompts.has(booking.id) && <FavouritePrompt booking={booking} owner={customer.id} />}
                {showPast && <div className="ca-rebook-action"><button type="button" className="cb-secondary" disabled={busy || Boolean(rebookingId)} onClick={() => repeatBooking(booking)}>{rebookingId === booking.id ? <Loader2 className="cb-spinner" size={17} aria-hidden="true" /> : <RotateCcw size={17} aria-hidden="true" />}{tr('account.bookAgain')}</button><BookingShareControls bookingId={booking.id} />{rebookErrorId === booking.id && <p role="alert" className="cb-alert">{tr('account.rebookError')}</p>}</div>}
              </div>
            </article>;
          })}<p className="ca-timezone-note">{tr('account.timezone')}</p></div>}
        </section>
      </div>
    </>}
  </main></div>;
}
