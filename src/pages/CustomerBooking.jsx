import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, ArrowRight, Calendar, Check, CheckCircle2, Clock, CreditCard, Download, Hourglass, Loader2, Search, ShieldCheck, Split, Store, UserRound, RotateCcw, Wallet } from 'lucide-react';
import { useCustomerAuth } from '../context/CustomerAuthContext';
import { useCustomerFavourites } from '../context/CustomerFavouritesContext';
import { usePublicNavigationBusy } from '../components/Public/PublicNavigationContext';
import { shopWording } from '../utils/customerTerminology';
import { readBookingDraft, readBookingReturnDraft, saveBookingDraft, readBookingReceipt, saveBookingReceipt, saveOnlineBookingReceipt, rememberBookingReturn, forgetBookingReturn } from '../utils/customerBookingDraft';
import './CustomerAuth.css';
import { customerBookingService } from '../services/customerBooking.service';
import { GCC_COUNTRIES } from '../constants/countries';
import { bookingCityGroups } from '../utils/bookingCityGroups';
import BookingFinder from '../components/Customer/BookingFinder';
import BookingEntry from '../components/Customer/BookingEntry';
import { parseBookingEntry } from '../utils/bookingEntry';
import CityPicker from '../components/Customer/CityPicker';
import CatalogRating from '../components/Customer/CatalogRating';
import PackagePicker from '../components/Packages/PackagePicker';
import { packageErrors, packageError } from '../utils/servicePackages';
import { packageSelection, packageTotals } from '../utils/servicePackages';
import BookingShareControls from '../components/Customer/BookingShareControls';
import BookingImage from '../components/Customer/BookingImage';
import FavouriteButton from '../components/Customer/FavouriteButton';
import FavouriteFeedback from '../components/Customer/FavouriteFeedback';
import ConfirmationFavourites from '../components/Customer/ConfirmationFavourites';
import { validatePhoneNumber } from '../utils/validation';
import { addBookingDays, downloadBookingCalendar, getBarberServices, getKuwaitDate, safeBookingUrl, searchBranches } from '../utils/customerBooking';
import { onlinePaymentsEnabled } from '../lib/runtimeConfig';
import { walletAmountFils, walletRpc } from '../services/bWallet.service';
import { BookingPaymentReturn, clearPendingPayment, onlinePaymentLink, pendingPaymentKey, savePendingPayment } from '../components/Customer/BookingPaymentReturn';
import PaymentMethodPicker, { IconLogo, PaymentCard, PaymentRow, providerRows, unavailableProviderRows, useChosenMethod, usePaymentMethodList } from '../components/Customer/PaymentMethodPicker';
import './CustomerBooking.css';

const EMPTY_CATALOG = { branches: [], barbers: [], services: [] };
const PANELS = ['city', 'shop', 'barber', 'services', 'time', 'details'];
const ERROR_CODES = ['BILLING_BOOKING_UNAVAILABLE', 'SELF_BOOKING_NOT_ALLOWED', 'INVALID_DETAILS', 'INVALID_CODE', 'VERIFICATION_REQUIRED', 'SLOT_UNAVAILABLE', 'INVALID_DATE', 'INVALID_SELECTION', 'BOOKING_UNAVAILABLE', 'BOOKING_POLICY_CHANGED', 'PHONE_IN_USE', 'PHONE_TEST_NUMBER', 'PHONE_RATE_LIMIT', 'PHONE_UNAVAILABLE', 'PHONE_CHANGED', 'BOOKING_RATE_LIMIT', 'EMAIL_REQUIRED', 'UPAYMENTS_NOT_AVAILABLE', 'UPAYMENTS_CHECK_UNAVAILABLE', 'SHOP_PAYMENT_CHANGED', 'PAYMENTS_PAUSED'];


function BookingSection({ id, title, summary, open, onEdit, onDone, editLabel, doneLabel, feedback, children, disabled, back }) {
  return <section id={id} className={`cb-appointment-section ${open ? 'is-open' : ''} ${!open && !summary ? 'is-pending' : ''}`} aria-labelledby={`${id}-title`} data-booking-section={id}>
    {open && back}
    <div className="cb-section-heading">
      <h2 id={`${id}-title`} tabIndex={-1}>{title}</h2>
      {!open && summary && <button type="button" className="cb-text-button" onClick={onEdit} disabled={disabled} aria-label={`${editLabel}: ${title}`} aria-expanded={false} aria-controls={`${id}-content`}>{editLabel}</button>}
      {open && summary && onDone && <button type="button" className="cb-text-button" onClick={onDone} disabled={disabled} aria-expanded={true} aria-controls={`${id}-content`}>{doneLabel}</button>}
    </div>
    {!open && summary && <p className="cb-section-summary"><CheckCircle2 size={18} aria-hidden="true" /><span>{summary}</span></p>}
    <div id={`${id}-content`} hidden={!open}>{feedback}{children}</div>
  </section>;
}

function favouritesFirst(options, favourites, kind) {
  const saved = new Set(favourites.filter(item => item.kind === kind).map(item => item.targetId));
  return [...options].sort((a, b) => Number(saved.has(b.id)) - Number(saved.has(a.id)));
}

export function CustomerBookingCheckout({ initialDraft, scopedCatalog, cityMetadata = [], onEditProvider, onClearSelection, paidReceipt }) {
  const { t, i18n } = useTranslation();
  const { customer, refresh, updateProfile, loading: accountPending, error: accountError, workOnly } = useCustomerAuth();
  const accountLoading = accountPending || accountError;
  const { items: favourites } = useCustomerFavourites();
  const location = useLocation();
  const navigate = useNavigate();
  const [returnDraft] = useState(readBookingReturnDraft);
  const [draft] = useState(() => initialDraft || location.state?.bookingDraft || location.state?.rebookingDraft || returnDraft || readBookingDraft());
  const [rebookNotice, setRebookNotice] = useState(draft?.rebookNotice || '');
  const restoredDraft = useRef(false);
  const pageLeaving = useRef(false);
  const tr = (key, values) => t(`customerBooking.${key}`, values);
  const isArabic = i18n.language.startsWith('ar');
  const name = item => shopWording(isArabic && item?.nameAr ? item.nameAr : item?.name || '');
  const cityName = value => t(`customerBooking.cities.${value}`, {
    defaultValue: (isArabic && (catalog.branches.find(item => item.city === value)?.cityAr || cityMetadata.find(item => item.city === value)?.city_ar)) || value,
  });
  const [catalog, setCatalog] = useState(scopedCatalog || EMPTY_CATALOG);
  const [catalogLoading, setCatalogLoading] = useState(!scopedCatalog);
  const [catalogError, setCatalogError] = useState(false);
  const [reload, setReload] = useState(0);
  const [panel, setPanel] = useState('city');
  const [draftRestored, setDraftRestored] = useState(!draft);
  const [city, setCity] = useState(draft?.city || '');
  const [query, setQuery] = useState(() => typeof draft?.query === 'string' ? draft.query : '');
  const [branchId, setBranchId] = useState(draft?.branchId || '');
  const [barberId, setBarberId] = useState(draft?.barberId || '');
  const [serviceIds, setServiceIds] = useState(draft?.serviceIds || []);
  const [packageOfferId, setPackageOfferId] = useState(draft?.packageOfferId || '');
  const [cachedPackage, setCachedPackage] = useState(draft?.packageOffer || null);
  const [packages, setPackages] = useState([]);
  const [packagesLoading, setPackagesLoading] = useState(false);
  const [packagesError, setPackagesError] = useState(false);
  const [packageRetry, setPackageRetry] = useState(0);
  const [packageQuote, setPackageQuote] = useState(null);
  const [date, setDate] = useState(draft?.date || getKuwaitDate());
  const [time, setTime] = useState(draft?.time || '');
  const [slots, setSlots] = useState([]);
  const [bookingPolicy, setBookingPolicy] = useState(null);
  const [confirmationRequired, setConfirmationRequired] = useState(false);
  const [onlineAvailable, setOnlineAvailable] = useState(false);
  const [payAtShopAllowed, setPayAtShopAllowed] = useState(true);
  const [paymentSelection, setPaymentMethod] = useState('shop');
  const [walletAvailable, setWalletAvailable] = useState(false);
  const [approvalPaymentAvailable, setApprovalPaymentAvailable] = useState(false);
  const [paymentsPaused, setPaymentsPaused] = useState(false);
  const [balance, setBalance] = useState(null);
  const [splitAmount, setSplitAmount] = useState('');
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [slotRetry, setSlotRetry] = useState(0);
  const [slotError, setSlotError] = useState(false);
  const [details, setDetails] = useState(() => ({ name: '', email: '', countryCode: '+965', phone: '', notes: '', ...draft?.details }));
  const [verification, setVerification] = useState('');
  const [phoneConfig, setPhoneConfig] = useState(null);
  const [checkoutPolicy, setCheckoutPolicy] = useState(null);
  const phoneOptional = checkoutPolicy === 'email_only';
  const [accountPhoneCheck, setAccountPhoneCheck] = useState(null);
  const [phoneSession, setPhoneSession] = useState(null);
  const [phoneChallenge, setPhoneChallenge] = useState(null);
  const phoneChallengeRef = useRef(null);
  const [phoneCode, setPhoneCode] = useState('');
  const [resendIn, setResendIn] = useState(0);
  const captchaRef = useRef(null);
  const phoneCodeRef = useRef(null);
  useEffect(() => () => phoneChallengeRef.current?.abort(), []);
  const [receipt, setReceipt] = useState(() => paidReceipt || ((location.state?.bookingDraft || location.state?.rebookingDraft || returnDraft) ? null : readBookingReceipt()));
  const [guest, setGuest] = useState(draft?.guest === true);
  const [claimBusy, setClaimBusy] = useState(false);
  const [claimError, setClaimError] = useState('');
  const [busy, setBusy] = useState(false);
  usePublicNavigationBusy(busy);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const headingRef = useRef(null);
  const formRef = useRef(null);
  const appointmentFocusRef = useRef('');
  const cities = useMemo(() => [...new Set(catalog.branches.map(branch => branch.city).filter(Boolean))].sort(), [catalog]);
  const cityGroups = useMemo(() => bookingCityGroups(catalog.branches), [catalog.branches]);
  const governorateName = group => group.key === 'other' ? tr('otherLocations') : tr(`governorates.${group.key}`, { defaultValue: isArabic && group.nameAr ? group.nameAr : group.name });
  const branch = catalog.branches.find(item => item.id === branchId);
  const bookableBarbers = catalog.barbers.filter(item => !customer?.ownBarberIds?.includes(item.id));
  const barber = bookableBarbers.find(item => item.id === barberId && item.branchId === branchId && getBarberServices(catalog, branchId, item.id).length);
  const branches = useMemo(() => favouritesFirst(searchBranches(catalog.branches, city, query), favourites, 'shop'), [catalog.branches, city, query, favourites]);
  const ownShopProfile = catalog.barbers.some(item => item.branchId === branchId && customer?.ownBarberIds?.includes(item.id));
  const eligibleBarbers = bookableBarbers.filter(item => item.branchId === branchId && getBarberServices(catalog, branchId, item.id).length > 0);
  const barbers = favouritesFirst(eligibleBarbers, favourites, 'barber');
  const services = getBarberServices(catalog, branchId, barberId);
  const selectedServices = services.filter(item => serviceIds.includes(item.id));
  const availablePackage = packages.find(item => item.id === packageOfferId);
  const selectedPackage = packageOfferId ? availablePackage || cachedPackage : null;
  const packageInvalid = Boolean(packageOfferId && (!availablePackage || !selectedPackage?.serviceIds.every(id => serviceIds.includes(id)) || date < selectedPackage.startsOn || date > selectedPackage.endsOn));
  const { duration, price } = packageTotals(services, serviceIds, selectedPackage);
  const selection = { branchId, barberId, serviceIds, date, ...(packageOfferId ? { packageOfferId } : {}) };
  const locale = isArabic ? 'ar-KW' : 'en-KW';
  const money = value => new Intl.NumberFormat(locale, { style: 'currency', currency: 'KWD' }).format(value);
  const dateLabel = value => new Intl.DateTimeFormat(locale, { dateStyle: 'full', timeZone: 'Asia/Kuwait' }).format(new Date(`${value}T12:00:00+03:00`));
  const timeLabel = value => new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kuwait' }).format(new Date(`2000-01-01T${value}:00+03:00`));
  const totalLabel = `${tr('minutes', { count: duration })} · ${money(price)}`;
  const openPanel = target => {
    appointmentFocusRef.current = `choose-${target}-title`;
    setPanel(target);
  };
  const currentDraft = () => ({ ...draft, city, branchId, barberId, serviceIds, packageOfferId, packageOffer: selectedPackage, date, time, panel, details, guest, step: Math.floor(PANELS.indexOf(panel) / 2) });
  const editSection = target => {
    setError('');
    if (onEditProvider && ['city', 'shop', 'barber', 'range', 'method'].includes(target)) onEditProvider(target, currentDraft());
    else openPanel(target);
  };
  const clearAfterBranch = () => { setBarberId(''); setServiceIds([]); setPackageOfferId(''); setCachedPackage(null); setTime(''); setSlots([]); };
  const changeCity = value => {
    if (value !== city) { setCity(value); setBranchId(''); setQuery(''); clearAfterBranch(); }
    openPanel(value ? 'shop' : 'city'); setError(''); setRebookNotice('');
  };
  const selectBranch = id => {
    if (id !== branchId) { setBranchId(id); clearAfterBranch(); }
    openPanel('barber'); setError(''); setRebookNotice('');
  };
  const selectBarber = id => {
    if (id !== barberId) { setBarberId(id); setServiceIds([]); setPackageOfferId(''); setCachedPackage(null); setTime(''); setSlots([]); }
    openPanel('services'); setError(''); setRebookNotice('');
  };
  const toggleService = id => {
    if (selectedPackage?.serviceIds.includes(id)) return;
    setServiceIds(current => current.includes(id) ? current.filter(value => value !== id) : [...current, id]);
    setTime(''); setSlots([]); setError('');
  };
  const errorText = value => packageErrors.includes(value) ? packageError({ message: value }, t) : tr(`errors.${ERROR_CODES.includes(value) ? value : 'UNAVAILABLE'}`);
  const selectPackage = offer => {
    setServiceIds(current => packageSelection(current, selectedPackage, offer));
    setPackageOfferId(offer?.id || ''); setCachedPackage(offer); setTime(''); setSlots([]); setPackageQuote(null); setError('');
    if (offer && (date < offer.startsOn || date > offer.endsOn)) setDate(getKuwaitDate());
  };
  useEffect(() => {
    if (!branchId || !barberId || receipt) return;
    let active = true;
    setPackagesLoading(true); setPackagesError(false);
    customerBookingService.packages(branchId, barberId, draft?.bookingMode === 'time' ? date : null).then(items => {
      if (active) { setPackages(items); const selected = items.find(item => item.id === packageOfferId); if (selected) setCachedPackage(selected); }
    }).catch(() => { if (active) { setPackages([]); setPackagesError(true); } }).finally(() => { if (active) setPackagesLoading(false); });
    return () => { active = false; };
  }, [branchId, barberId, packageRetry, draft?.bookingMode, draft?.bookingMode === 'time' ? date : null, receipt]);

  const recoverUnavailableSelection = async (isCurrent = () => true, reloadPackages = false) => {
    try {
      const latest = scopedCatalog ? await customerBookingService.selection({ barberId, mode: draft?.bookingMode || 'shop', date, rangeStart: draft?.rangeStart, rangeEnd: draft?.rangeEnd }) : await customerBookingService.getCatalog();
      if (!isCurrent()) return;
      if (reloadPackages) setPackageRetry(value => value + 1);
      setCatalog(latest);
      setTime('');
      setSlots([]);
      const shop = latest.branches.find(item => item.id === branchId && item.city === city);
      if (!shop) {
        setBranchId('');
        clearAfterBranch();
        const cityStillAvailable = latest.branches.some(item => item.city === city);
        if (!cityStillAvailable) { setCity(''); setQuery(''); }
        openPanel(cityStillAvailable ? 'shop' : 'city');
      } else {
        const remainingServices = getBarberServices(latest, branchId, barberId);
        if (!remainingServices.length) {
          clearAfterBranch();
          openPanel('barber');
        } else {
          setServiceIds(current => current.filter(id => remainingServices.some(service => service.id === id)));
          openPanel('services');
        }
      }
    } catch {
      if (!isCurrent()) return;
      setTime('');
      setSlotError(true);
      openPanel('time');
    }
  };

  useEffect(() => {
    // WebKit cancels fetches before unloading. Those failures must not replace
    // the saved journey just before the new page reads it.
    const leave = () => { pageLeaving.current = true; };
    const resume = event => {
      pageLeaving.current = false;
      if (event.persisted) setSlotRetry(value => value + 1);
    };
    window.addEventListener('beforeunload', leave);
    window.addEventListener('pagehide', leave);
    window.addEventListener('pageshow', resume);
    return () => {
      window.removeEventListener('beforeunload', leave);
      window.removeEventListener('pagehide', leave);
      window.removeEventListener('pageshow', resume);
    };
  }, []);
  useEffect(() => {
    if (returnDraft && draft === returnDraft) { saveBookingDraft(returnDraft); saveBookingReceipt(null); }
    forgetBookingReturn();
    if (location.state?.bookingDraft || location.state?.rebookingDraft) { saveBookingReceipt(null); navigate(location.pathname, { replace: true, state: null }); }
  }, []);
  useEffect(() => {
    if (customer) { setDetails(current => ({ ...current, name: customer.name, countryCode: customer.countryCode || '+965', phone: customer.phone || '' })); setVerification(''); }
  }, [customer?.id, customer?.name, customer?.phone]);
  useEffect(() => {
    if (catalogLoading || catalogError || restoredDraft.current) return;
    restoredDraft.current = true;
    if (!draft) return;
    setDraftRestored(true);
    if (!cities.includes(city)) { setCity(''); setBranchId(''); clearAfterBranch(); if (draft.rebooking || draft.favourite) setRebookNotice('shopUnavailable'); return; }
    if (!branch || branch.city !== city) { setBranchId(''); clearAfterBranch(); openPanel('shop'); if (draft.rebooking || draft.favourite) setRebookNotice('shopUnavailable'); return; }
    const validServices = barber && serviceIds.length > 0 && selectedServices.length === serviceIds.length && (draft?.bookingMode !== 'time' || duration <= (catalog.maxDuration || 480));
    const validDate = barber && /^\d{4}-\d{2}-\d{2}$/.test(date) && date >= getKuwaitDate() && date <= addBookingDays(getKuwaitDate(), barber.maxBookingDays || 30);
    const validTime = validDate && /^([01]\d|2[0-3]):[0-5]\d$/.test(time);
    if (!barber) { clearAfterBranch(); if (draft.rebooking || (draft.favourite && draft.barberId)) setRebookNotice('barberUnavailable'); }
    else if (!validServices) { setServiceIds([]); setTime(''); }
    if (!validDate) { setDate(getKuwaitDate()); setTime(''); }
    if (!validTime) setTime('');
    const nextIncomplete = !barber ? 'barber' : !validServices ? 'services' : validTime ? 'details' : 'time';
    const requestedPanel = PANELS.includes(draft.panel) ? draft.panel : draft.step === 0 ? 'barber' : draft.step === 1 ? 'services' : nextIncomplete;
    const available = { city: true, shop: Boolean(city), barber: Boolean(branch), services: Boolean(barber), time: validServices, details: validServices && validTime };
    openPanel(available[requestedPanel] ? requestedPanel : nextIncomplete);
  }, [catalogLoading, catalogError, catalog]);
  useEffect(() => {
    if (pageLeaving.current) return;
    if (receipt) saveBookingDraft(null);
    else if (draftRestored && city) saveBookingDraft({
      bookingMode: draft?.bookingMode, rangeStart: draft?.rangeStart, rangeEnd: draft?.rangeEnd,
      locationCities: draft?.locationCities, locationGovernorateId: draft?.locationGovernorateId,
      city, branchId, barberId, serviceIds, packageOfferId, packageOffer: selectedPackage, date, time, panel, query,
      step: Math.floor(PANELS.indexOf(panel) / 2),
      rebooking: Boolean(draft?.rebooking), favourite: Boolean(draft?.favourite), rebookNotice, guest, details,
    });
  }, [draftRestored, city, branchId, barberId, serviceIds, packageOfferId, selectedPackage, date, time, panel, query, receipt, rebookNotice, guest, details]);
  useEffect(() => {
    const previous = document.title;
    document.title = t('customerBooking.pageTitle');
    return () => { document.title = previous; };
  }, [t]);
  useEffect(() => {
    let active = true;
    setCatalogLoading(true); setCatalogError(false); setError('');
    (scopedCatalog ? Promise.resolve(scopedCatalog) : customerBookingService.getCatalog()).then(data => { if (active) setCatalog(data); })
      .catch(() => { if (active) { setError('UNAVAILABLE'); setCatalogError(true); } })
      .finally(() => { if (active) setCatalogLoading(false); });
    return () => { active = false; };
  }, [reload]);
  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [receipt]);
  useEffect(() => {
    if (!appointmentFocusRef.current) return;
    const target = document.getElementById(appointmentFocusRef.current);
    if (target) {
      target.focus({ preventScroll: true });
      const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
      document.getElementById(`choose-${panel}`)?.scrollIntoView?.({ block: 'start', behavior: reducedMotion ? 'instant' : 'smooth' });
      appointmentFocusRef.current = '';
    }
  }, [panel, catalogLoading]);
  const serviceKey = serviceIds.join(',');
  const checkingAvailability = (panel === 'time' || panel === 'details') && Boolean(branch && barber && selectedServices.length);
  useEffect(() => {
    if (!checkingAvailability || !date || receipt) return undefined;
    let active = true;
    setSlotsLoading(true); setSlots([]); setBookingPolicy(null); setConfirmationRequired(false); setOnlineAvailable(false); setWalletAvailable(false); setApprovalPaymentAvailable(false); setPaymentsPaused(false); setPayAtShopAllowed(true); setSlotError(false);
    customerBookingService.getSlots({ branchId, barberId, serviceIds: serviceKey.split(','), date, ...(packageOfferId ? { packageOfferId } : {}) })
      .then(async result => { if (active && !pageLeaving.current) {
        if (!packageOfferId && Number.isFinite(result.duration) && result.duration !== duration) { setTime(''); setError('PRICE_CHANGED'); await recoverUnavailableSelection(() => active, true); return; }
        if (packageOfferId && (!result.package_quote || Math.abs(Number(result.package_quote.price) - price) > 0.0005 || Number(result.package_quote.duration) !== duration)) {
          setPackageQuote(null); setTime(''); setError('PACKAGE_CHANGED');
          await recoverUnavailableSelection(() => active, true);
          return;
        }
        const available = draft?.bookingMode === 'time' ? result.slots.filter(slot => slot >= draft.rangeStart && slot <= draft.rangeEnd) : result.slots; setSlots(available); setPackageQuote(result.package_quote || null); setBookingPolicy(result.booking_policy || null); setConfirmationRequired(result.confirmation_required === true); setOnlineAvailable(result.online_payment === true); setPayAtShopAllowed(result.pay_at_shop !== false); setWalletAvailable(result.wallet_payment === true); setApprovalPaymentAvailable(result.approval_payment === true || result.wallet_payment === true); setPaymentsPaused(result.payments_paused === true); setTime(current => available.includes(current) ? current : ''); if (time && !available.includes(time)) { openPanel('time'); setError('SLOT_UNAVAILABLE'); } } })
      .catch(async failure => {
        if (!active || pageLeaving.current) return;
        setError(failure.message);
        if (failure.message === 'INVALID_SELECTION' && onEditProvider) editSection('barber');
        else if (failure.message === 'INVALID_SELECTION') await recoverUnavailableSelection(() => active);
        else { setSlotError(true); setTime(''); openPanel('time'); }
      })
      .finally(() => { if (active && !pageLeaving.current) setSlotsLoading(false); });
    return () => { active = false; };
  }, [checkingAvailability, branchId, barberId, serviceKey, packageOfferId, packageRetry, date, slotRetry, receipt, customer?.id]);

  const validGuestDetails = () => {
    const errors = {};
    if (details.name.trim().length < 2 || details.name.trim().length > 120) errors.name = tr('nameError');
    if (((customer && !phoneOptional) || details.phone.trim()) && !validatePhoneNumber(details.phone.replace(/[\s()-]/g, ''), details.countryCode).valid) errors.phone = tr('phoneError');
    if (!customer && (details.email.length > 254 || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(details.email.trim()))) errors.email = tr('emailError');
    setFieldErrors(errors);
    if (Object.keys(errors).length) setTimeout(() => formRef.current?.querySelector('[aria-invalid="true"]')?.focus(), 0);
    return !Object.keys(errors).length;
  };
  const fullPhone = details.countryCode + details.phone.replace(/[\s()-]/g, '');
  useEffect(() => {
    if (!customer?.ownBarberIds?.includes(barberId)) return;
    if (onEditProvider) { editSection('barber'); return; }
    setBarberId(''); setServiceIds([]); setTime(''); setPanel('barber'); setError('SELF_BOOKING_NOT_ALLOWED');
  }, [customer?.id, customer?.ownBarberIds?.join(','), barberId]);

  const activePhoneSession = phoneSession?.phone === fullPhone && phoneSession?.account === customer?.id ? phoneSession : null;
  useEffect(() => {
    let active = true;
    customerBookingService.checkoutPolicy().then(config => { if (active) { setPhoneConfig(config.phone); setCheckoutPolicy(config.checkoutPolicy || 'standard'); } }).catch(() => { if (active) setError('UNAVAILABLE'); });
    return () => { active = false; };
  }, []);
  const accountPhoneKey = phoneConfig && customer?.phone
    ? [customer.id, customer.countryCode, customer.phone].join(':')
    : null;
  useEffect(() => {
    if (!accountPhoneKey || panel !== 'details' || receipt) return;
    let active = true;
    const finish = required => {
      if (active) setAccountPhoneCheck({ key: accountPhoneKey, required });
    };
    customerBookingService.accountProof().then(
      () => finish(false),
      failure => finish(failure.message === 'PHONE_VERIFICATION_REQUIRED'),
    );
    return () => { active = false; };
  }, [accountPhoneKey, panel, receipt]);
  useEffect(() => {
    if (!activePhoneSession) return;
    // The send request disables the fieldset. Move focus once it is enabled.
    const focus = requestAnimationFrame(() => phoneCodeRef.current?.focus());
    const tick = () => setResendIn(Math.max(0, Math.ceil((activePhoneSession.resendAt - Date.now()) / 1000)));
    tick();
    const timer = setInterval(tick, 1000);
    return () => { cancelAnimationFrame(focus); clearInterval(timer); };
  }, [activePhoneSession]);
  const sendPhoneCode = async config => {
    if (!captchaRef.current) throw new Error('PHONE_UNAVAILABLE');
    let session;
    if (config.testPhones) {
      session = await customerBookingService.startTestPhone(fullPhone);
    } else {
      const challenge = new AbortController();
      phoneChallengeRef.current = challenge;
      setPhoneChallenge(challenge);
      try {
        const { sendCheckoutPhoneCode } = await import('../services/checkoutPhone.service');
        session = await sendCheckoutPhoneCode(config, fullPhone, captchaRef.current, isArabic ? 'ar' : 'en', challenge.signal);
      } finally {
        phoneChallengeRef.current = null;
        setPhoneChallenge(null);
      }
    }
    setPhoneCode('');
    setPhoneSession({ session, phone: fullPhone, account: customer?.id, resendAt: Date.now() + 30_000 });
  };
  const resendPhoneCode = async () => {
    if (busy || resendIn || !phoneConfig || !validGuestDetails()) return;
    setBusy(true); setError('');
    try { await sendPhoneCode(phoneConfig); }
    catch (failure) { if (failure.message !== 'PHONE_CANCELLED') setError(failure.message); }
    finally { setBusy(false); }
  };
  const confirmBooking = async event => {
    event.preventDefault();
    if (busy || !appointmentReady || panel !== 'details' || accountLoading || (!customer && !guest)) return;
    if (!validGuestDetails() || paymentUnavailable) return;
    setBusy(true); setError('');
    try {
      const policy = await customerBookingService.checkoutPolicy();
      const config = customer ? policy.phone : null;
      setPhoneConfig(policy.phone); setCheckoutPolicy(policy.checkoutPolicy || 'standard');
      if (customer && !customer.phone && details.phone.trim()) {
        await updateProfile({ name: customer.name, email: customer.email, countryCode: details.countryCode, phone: details.phone });
      }
      // Preserve the same signed booking ID across uncertain network retries.
      let proof = verification;
      if (!proof && customer && activePhoneSession) {
        if (!/^\d{6}$/.test(phoneCode)) throw new Error('INVALID_CODE');
        proof = (await customerBookingService.confirmPhone({ ...details, session: activePhoneSession.session, code: phoneCode })).verification;
        setPhoneCode('');
        setPhoneSession(null);
      }
      if (!proof) {
        try {
          proof = (customer ? await customerBookingService.accountProof() : await customerBookingService.guestProof({ ...details,contactMode:'email',language:isArabic?'ar':'en' })).verification;
        } catch (failure) {
          if (failure.message !== 'PHONE_VERIFICATION_REQUIRED') throw failure;
          const settings = config || await customerBookingService.phoneConfig();
          if (!settings) throw new Error('PHONE_UNAVAILABLE', { cause: failure });
          setPhoneConfig(settings);
          if (accountPhoneKey) setAccountPhoneCheck({ key: accountPhoneKey, required: true });
          await sendPhoneCode(settings);
          return;
        }
      }
      setVerification(proof);
      const booking = { ...selection, time, expectedDuration: String(duration), expectedPrice: String(price),
        verification: proof, ...(packageOfferId ? { packageQuote } : {}), notes: details.notes,
        language: isArabic ? 'ar' : 'en', bookingPolicy: bookingPolicy || undefined };
      if (requestOnlineApproval) {
        await customerBookingService.requestPaidApproval(booking);
        saveBookingDraft(null);
        navigate('/customer/account', { replace: true, state: { paidRequestSent: true } });
        return;
      }
      if (paymentMethod==='split' && splitWallet && !validSplit) return;
      if (methodsPending) return;
      if (payOnline) {
        const capability = crypto.randomUUID();
        saveOnlineBookingReceipt(null);
        try { savePendingPayment(capability); }
        catch { throw new Error('UPAYMENTS_CHECK_UNAVAILABLE'); }
        try {
          const { attempt } = await customerBookingService.startOnlinePayment(booking, capability,
            canUseWallet && customer ? selectedWalletFils : undefined, cardPart && (customer || guest) ? onlineMethod || undefined : undefined);
          const link = onlinePaymentLink(attempt?.checkoutUrl);
          if (link) window.location.assign(link);
          else navigate('/book?payment=return', { replace: true });
        } catch (failure) {
          if (['UNAVAILABLE','UPAYMENTS_CHECK_UNAVAILABLE'].includes(failure.message) || failure.name === 'TimeoutError' || failure instanceof TypeError) {
            navigate('/book?payment=return', { replace: true });
            return;
          }
          clearPendingPayment();
          throw failure;
        }
        return;
      }
      const result = await customerBookingService.book(booking);
      // The booked shop and barber ids let the confirmation offer favourites.
      const confirmed = { ...result, accountSaved: Boolean(customer), branchId: selection.branchId, barberId: selection.barberId };
      saveBookingReceipt(confirmed, customer ? undefined : details.email); setReceipt(confirmed);
    } catch (failure) {
      if (failure.message === 'PHONE_CANCELLED') return;
      if (packageErrors.includes(failure.message)) { setPackageRetry(value => value + 1); setSlotRetry(value => value + 1); openPanel('services'); }
      setError(failure.message);
      if (failure.message === 'PRICE_CHANGED') { setTime(''); await recoverUnavailableSelection(() => true, true); }
      if (failure.message === 'SLOT_UNAVAILABLE') { setTime(''); openPanel('time'); setSlotRetry(value => value + 1); }
      if (['BOOKING_POLICY_CHANGED', 'SHOP_PAYMENT_CHANGED', 'PAYMENTS_PAUSED'].includes(failure.message)) setSlotRetry(value => value + 1);
      if (failure.message === 'INVALID_SELECTION') await recoverUnavailableSelection();
      if (failure.message === 'PHONE_VERIFICATION_REQUIRED' || failure.message === 'PHONE_CHANGED') {
        setVerification(''); setPhoneSession(null); setPhoneCode('');
        setError('PHONE_CHANGED');
        if (customer) await refresh();
      }
      if (failure.message === 'VERIFICATION_REQUIRED') { setVerification(''); if (customer) await refresh(); }
    } finally { setBusy(false); }
  };
  const appointmentReady = Boolean(branch && barber && selectedServices.length && time && !slotsLoading && !slotError && !packagesLoading && !packageInvalid && (!packageOfferId || packageQuote));
  const finalDetails = panel === 'details';
  const canPayOnline = onlinePaymentsEnabled && onlineAvailable && !confirmationRequired && Boolean(time)
    && Date.parse(`${date}T${time}:00+03:00`) > Date.now() + 8 * 60_000;
  const customerId = customer?.id;
  const [offeredMethods, methodsStatus] = usePaymentMethodList(customerBookingService.onlinePaymentMethods, canPayOnline && panel === 'details');
  const [onlineMethod, setOnlineMethod] = useChosenMethod(offeredMethods);
  useEffect(() => {
    if (!onlinePaymentsEnabled || !walletAvailable || panel !== 'details' || !customerId) return;
    let active = true;
    walletRpc('summary').then(summary => {
      if (active && summary.acceptPayments) setBalance({ owner: customerId, fils: Number(summary.balanceFils) });
    }).catch(() => {});
    return () => { active = false; };
  }, [walletAvailable, customerId, panel]);
  const totalFils = Math.round(price * 1000);
  const canUseWallet = onlinePaymentsEnabled && canPayOnline && walletAvailable
    && Boolean(customerId && balance && balance.owner === customerId);
  const fullWallet = canUseWallet && balance.fils >= totalFils;
  const splitWallet = canUseWallet && balance.fils > 0 && totalFils > 1;
  const splitFils = walletAmountFils(splitAmount);
  const validSplit = splitFils > 0 && splitFils < totalFils && splitFils <= (balance?.fils ?? 0);
  const onlineOnly = !payAtShopAllowed;
  const needsOnlineAccount = onlineOnly && confirmationRequired && !customer;
  const chosenWalletAvailable = (paymentSelection === 'wallet' && fullWallet) || (paymentSelection === 'split' && splitWallet);
  const paymentMethod = onlineOnly
    ? confirmationRequired ? 'after-approval' : chosenWalletAvailable ? paymentSelection : 'online'
    : paymentSelection;
  const payOnline = canPayOnline && (paymentMethod === 'online'
    || (paymentMethod === 'wallet' && fullWallet) || (paymentMethod === 'split' && splitWallet));
  const canRequestOnlineApproval = onlinePaymentsEnabled && approvalPaymentAvailable && Boolean(customer && confirmationRequired && time)
    && Date.parse(`${date}T${time}:00+03:00`) > Date.now() + 8 * 60_000;
  const requestOnlineApproval = canRequestOnlineApproval && paymentMethod === 'after-approval';
  const paymentUnavailable = onlineOnly && !payOnline && !requestOnlineApproval;
  const selectedWalletFils = paymentMethod === 'wallet' ? totalFils : paymentMethod === 'split' ? splitFils : 0;
  // Part of the price goes through MyFatoorah, so a method can be picked.
  const cardPart = payOnline && (paymentMethod === 'online' || (paymentMethod === 'split' && splitWallet));
  // Wait for the method list before a card payment can start.
  const methodsPending = cardPart && methodsStatus === 'loading';
  const canContinue = panel === 'city' ? Boolean(city) : panel === 'shop' ? Boolean(branch) : panel === 'barber' ? Boolean(barber) : panel === 'services' ? Boolean(selectedServices.length && !packagesLoading && !packageInvalid) : appointmentReady && !accountLoading && (!finalDetails || Boolean(customer) || guest);
  const phoneCheckPending = accountPhoneKey && accountPhoneCheck?.key !== accountPhoneKey;
  const showPhoneVerification = Boolean(customer) && phoneConfig && !verification
    && (activePhoneSession || !accountPhoneKey || (!phoneCheckPending && accountPhoneCheck?.required));
  const inlinePhoneError = showPhoneVerification
    && ['INVALID_CODE', 'PHONE_TEST_NUMBER', 'PHONE_RATE_LIMIT', 'PHONE_UNAVAILABLE', 'PHONE_CHANGED'].includes(error);
  const testNumber = phoneConfig?.testPhones?.[0];
  const hasUnsupportedSavedNumber = testNumber && customer?.phone && !phoneConfig.testPhones.includes(fullPhone);
  const nextLabel = panel === 'city' ? tr('continue.branch') : panel === 'shop' ? tr('continue.barber') : panel === 'barber' ? tr('continue.services') : panel === 'services' ? tr('guided.nextTime') : tr('continue.details');
  const bookingSubmit = (label, disabled = false) => (
    <button id="booking-next" type="submit" form="booking-confirm-form" className="cb-primary"
      disabled={!canContinue || busy || catalogError || disabled || paymentMethod === 'split' && splitWallet && !validSplit}>
      {busy && <Loader2 size={19} className="cb-spinner" />}{busy ? tr(phoneChallenge ? 'phoneVerification.waiting' : 'working') : label}
      {!busy && <ArrowRight size={20} className="cb-directional" />}
    </button>
  );
  const panelIndex = PANELS.indexOf(panel);
  const awaitingConfirmation = receipt?.status === 'pending';
  const title = receipt ? (awaitingConfirmation ? t('autoConfirmation.requestSent') : tr('successTitle')) : tr(draft?.rebooking ? 'rebooking.title' : 'onePage.title');
  const downloadCalendar = () => {
    downloadBookingCalendar(receipt);
  };
  const renderSummary = (data = null) => <dl className="cb-review-list">
    <div><dt>{tr('steps.branch')}</dt><dd>{data ? (isArabic && data.branchNameAr || data.branchName) : name(branch)}{!data && <button type="button" onClick={() => editSection('shop')} disabled={busy} aria-label={`${tr('edit')}: ${tr('steps.branch')}`}>{tr('edit')}</button>}</dd></div>
    <div><dt>{tr('steps.barber')}</dt><dd>{data ? (isArabic && data.barberNameAr || data.barberName) : name(barber)}{!data && <button type="button" onClick={() => editSection('barber')} disabled={busy} aria-label={`${tr('edit')}: ${tr('steps.barber')}`}>{tr('edit')}</button>}</dd></div>
    {(data?.package || selectedPackage) && <div><dt>{t('packages.package')}</dt><dd>{name(data?.package || selectedPackage)}</dd></div>}
    <div><dt>{tr('steps.services')}</dt><dd>{(data?.services || selectedServices).map(name).join(isArabic ? '، ' : ', ')}{!data && <button type="button" onClick={() => editSection('services')} disabled={busy} aria-label={`${tr('edit')}: ${tr('steps.services')}`}>{tr('edit')}</button>}</dd></div>
    <div><dt>{tr('steps.time')}</dt><dd>{dateLabel(data?.date || date)}<br />{timeLabel(data?.time || time)} · {tr('minutes', { count: data?.duration || duration })}{!data && <button type="button" onClick={() => editSection('time')} disabled={busy} aria-label={`${tr('edit')}: ${tr('steps.time')}`}>{tr('edit')}</button>}</dd></div>
    <div className="cb-total"><dt>{tr('total')}</dt><dd>{money(data?.price ?? price)}</dd></div>
  </dl>;

  const policyDeadline = (minutes, action) => {
    const start = new Date(`${date}T${time}:00+03:00`);
    const deadline = new Date(start.getTime() - minutes * 60000);
    if (deadline <= new Date()) return t(`bookingPolicy.${action}Closed`);
    const label = new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kuwait' }).format(deadline);
    return t(`bookingPolicy.${action}By`, { date: label });
  };

  const stepOpen = { city: panel === 'city', shop: panel === 'shop' && Boolean(city), barber: panel === 'barber', services: panel === 'services' && Boolean(barber), time: panel === 'time', details: panel === 'details' && Boolean(time) };
  const anyStepOpen = Object.values(stepOpen).some(Boolean);
  const backTo = target => <button type="button" className="cb-back" disabled={busy} onClick={() => editSection(target)}><ArrowLeft size={18} className="cb-directional" aria-hidden="true" />{tr(`stepBack.${target}`)}</button>;
  const maxBookingDate = selectedPackage ? [selectedPackage.endsOn, addBookingDays(getKuwaitDate(), barber?.maxBookingDays || 30)].sort()[0] : addBookingDays(getKuwaitDate(), barber?.maxBookingDays || 30);
  const dayChoices = Array.from({ length: 14 }, (_, index) => addBookingDays(getKuwaitDate(), index)).filter(value => value <= maxBookingDate && (!selectedPackage?.startsOn || value >= selectedPackage.startsOn));
  const dayParts = value => {
    const day = new Date(`${value}T12:00:00+03:00`);
    return { weekday: new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'Asia/Kuwait' }).format(day), day: new Intl.DateTimeFormat(locale, { day: 'numeric', timeZone: 'Asia/Kuwait' }).format(day) };
  };
  const pickDate = value => { setDate(value); setTime(''); setPanel('time'); setError(''); };
  const slotGroups = ['morning', 'afternoon', 'evening'].map(key => ({ key, slots: slots.filter(slot => {
    const hour = Number(slot.slice(0, 2));
    return key === 'morning' ? hour < 12 : key === 'afternoon' ? hour >= 12 && hour < 17 : !(hour < 17);
  }) })).filter(group => group.slots.length);
  const showTicket = !catalogLoading && !receipt && (!finalDetails || ((customer || (guest && !needsOnlineAccount)) && !showPhoneVerification));
  const stubSteps = ['barber', 'services', 'time', 'details'];
  const stubStep = Math.max(0, stubSteps.indexOf(panel));
  const shortDate = value => new Intl.DateTimeFormat(locale, { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Asia/Kuwait' }).format(new Date(`${value}T12:00:00+03:00`));
  const stubLine = time && date ? `${shortDate(date)} · ${timeLabel(time)}` : selectedServices.length ? totalLabel : barber ? name(barber) : branch ? name(branch) : cityName(city);
  const stubDetail = time && selectedServices.length ? money(price) : barber && branch ? `${name(barber)} · ${name(branch)}` : '';
  const ticketRows = [
    branch && ['shop', tr('steps.branch'), name(branch)],
    barber && ['barber', tr('steps.barber'), name(barber)],
    selectedPackage && ['package', t('packages.package'), name(selectedPackage)],
    selectedServices.length > 0 && ['services', tr('steps.services'), `${selectedServices.map(name).join(isArabic ? '، ' : ', ')} · ${tr('minutes', { count: duration })}`],
    time && ['time', tr('steps.time'), `${shortDate(date)} · ${timeLabel(time)}`],
    selectedServices.length > 0 && ['total', tr('total'), money(price)],
  ].filter(Boolean);
  const bookingError = error && <div className="cb-alert" role="alert"><span>{errorText(error)}</span>{(catalogError || slotError) && <button type="button" disabled={busy} onClick={() => { setError(''); if (catalogError) setReload(value => value + 1); else setSlotRetry(value => value + 1); }}>{tr('retry')}</button>}</div>;

  return <div className={`customer-booking cb-air ${!receipt && anyStepOpen ? 'cb-step-flow' : ''}`} dir={isArabic ? 'rtl' : 'ltr'}>

    <div className={`cb-layout ${showTicket ? 'has-ticket' : receipt ? 'is-receipt' : ''}`}>
      <main className="cb-main" id="booking-content">
        {!receipt && <div className="cb-progress" role="status">
          <span>{tr('onePage.sectionOf', { current: panelIndex + 1, total: PANELS.length })}</span>
          <div className="cb-progress-track" aria-hidden="true"><span style={{ width: `${(panelIndex + 1) / PANELS.length * 100}%` }} /></div>
        </div>}
        {receipt && (awaitingConfirmation ? <Clock size={46} className="cb-success-icon" aria-hidden="true" /> : <CheckCircle2 size={46} className="cb-success-icon" aria-hidden="true" />)}
        <h1 ref={headingRef} tabIndex={-1}>{title}</h1>
        <p className="cb-intro">{receipt ? (awaitingConfirmation ? t('autoConfirmation.awaiting') : tr('successIntro')) : draft?.rebooking ? tr('rebooking.intro') : scopedCatalog ? t('bookingFinder.finishIntro') : tr('onePage.intro')}</p>
        {!receipt && (onEditProvider || onClearSelection) && <div className="bf-toolbar">
          {onEditProvider && <button className="cb-text-button" type="button" disabled={busy} onClick={() => editSection('method')}>{t('bookingFinder.changeMethod')}</button>}
          {onClearSelection && <button className="cb-text-button" type="button" disabled={busy} onClick={onClearSelection} data-clear-booking><RotateCcw size={16} aria-hidden="true" />{t('bookingFinder.clearSelection')}</button>}
        </div>}
        {accountError && <p className="cb-alert" role="alert">{t('accountMode.loadFailed')} <button type="button" className="cb-text-button" onClick={refresh}>{t('common.retry')}</button></p>}
        {!receipt && ['shopUnavailable', 'barberUnavailable'].includes(rebookNotice) && <p className="cb-alert cb-note" role="status">{tr(`rebooking.${rebookNotice}`)}</p>}
        {catalogError && bookingError}
        {catalogLoading ? <div className="cb-loading" role="status"><Loader2 size={22} className="cb-spinner" />{tr('loading')}</div> : receipt ? <div className="cb-success">
          <section className="cb-ticket" aria-label={tr('ticket.label')}>
            <div className="cb-ticket-top">
              <span className={`cb-badge ${awaitingConfirmation ? 'is-pending' : 'is-confirmed'}`}>{awaitingConfirmation ? <Clock size={14} aria-hidden="true" /> : <Check size={14} aria-hidden="true" />}{tr(awaitingConfirmation ? 'ticket.pending' : 'ticket.confirmed')}</span>
              <p className="cb-ticket-time"><bdi>{timeLabel(receipt.time)}</bdi></p>
              <p className="cb-ticket-date">{dateLabel(receipt.date)}</p>
            </div>
            <div className="cb-ticket-tear" aria-hidden="true" />
            <div className="cb-ticket-bottom">
              <div className="cb-reference"><ShieldCheck size={20} aria-hidden="true" /><span>{tr('reference')} <strong dir="ltr">{receipt.reference}</strong></span></div>
              {renderSummary(receipt)}
            </div>
          </section>
          <p className="cb-payment"><Store size={20} aria-hidden="true" /><span>{tr(receipt.paidOnline ? 'onlinePayment.paid' : 'payAtShop')}</span></p>
          {customer && <ConfirmationFavourites receipt={receipt} arabic={isArabic} />}
          <section className="cb-account-choice" aria-label={tr('accountChoice.saveTitle')}>
            {receipt.accountSaved ? <><p role="status"><CheckCircle2 size={20} aria-hidden="true" />{tr('accountChoice.saved')}</p><Link className="cb-text-button" to="/customer/account">{t('customerAuth.myAccount')}</Link></> : <>
              <h2>{tr('accountChoice.saveTitle')}</h2><p>{tr('accountChoice.saveHint')}</p>
              {claimError && <p className="cb-alert" role="alert">{tr(`accountChoice.${claimError === 'CLAIM_UNAVAILABLE' ? 'claimMismatch' : 'claimFailed'}`)}</p>}
              {!customer ? <Link className="cb-secondary" to="/customer/sign-in?next=book" state={{ returnTo: '/book' }} onClick={() => rememberBookingReturn({ claimGuestReceipt: true })}>{tr('accountChoice.signInSave')}</Link> : <>
                <button className="cb-secondary" type="button" disabled={claimBusy || accountLoading || !receipt.claimToken} onClick={async () => {
                  setClaimBusy(true); setClaimError('');
                  try { await customerBookingService.claim(receipt.claimToken); const saved = { ...receipt, accountSaved: true, claimToken: undefined }; saveBookingReceipt(saved); setReceipt(saved); }
                  catch (failure) { setClaimError(failure.message); } finally { setClaimBusy(false); }
                }}>{claimBusy && <Loader2 className="cb-spinner" size={18} aria-hidden="true" />}{tr('accountChoice.save')}</button>
                {claimError === 'CLAIM_UNAVAILABLE' && <Link className="cb-text-button" to="/customer/account">{t('customerAuth.manageAccount')}</Link>}
              </>}
            </>}
          </section>
          <div className="cb-success-actions"><BookingShareControls bookingId={receipt.id} receipt={receipt.accountSaved ? undefined : receipt.claimToken} shareUrl={receipt.shareUrl} /><button type="button" className="cb-primary" onClick={downloadCalendar}><Download size={18} />{tr('addCalendar')}</button>{safeBookingUrl(receipt.locationUrl) && <a className="cb-secondary" href={safeBookingUrl(receipt.locationUrl)} target="_blank" rel="noreferrer">{tr('directions')}</a>}<button type="button" className="cb-text-button" onClick={() => { saveBookingReceipt(null); saveOnlineBookingReceipt(null); clearPendingPayment(); saveBookingDraft(null); window.location.href = '/book'; }}>{tr('anotherBooking')}</button></div>
        </div> : <>
          <FavouriteFeedback />
          <BookingSection feedback={panel === 'city' && !catalogError ? bookingError : null} id="choose-city" title={tr('titles.city')} summary={cityName(city)} open={panel === 'city'} onEdit={() => editSection('city')} onDone={() => openPanel('shop')} editLabel={tr('edit')} doneLabel={tr('guided.done')} disabled={busy}>
            <div className="cb-city-step"><CityPicker groups={cityGroups} value={city} onChange={changeCity} cityName={cityName} governorateName={governorateName} disabled={busy || !cities.length} />{cities.length === 0 && !error && <p className="cb-empty">{tr('noCities')}</p>}</div>
          </BookingSection>
          <BookingSection feedback={panel === 'shop' && !catalogError ? bookingError : null} back={backTo('city')} id="choose-shop" title={tr('titles.branch')} summary={name(branch)} open={panel === 'shop' && Boolean(city)} onEdit={() => editSection('shop')} onDone={() => openPanel('barber')} editLabel={tr('edit')} doneLabel={tr('guided.done')} disabled={busy}>
              <label className="cb-field-label" htmlFor="branch-search">{tr('searchLabel')}</label><div className="cb-search"><Search size={23} aria-hidden="true" /><input id="branch-search" type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder={tr('searchPlaceholder')} /></div><p className="cb-result-count" aria-live="polite">{tr('branchesCount', { count: branches.length })}</p>
              <fieldset className="cb-options"><legend className="sr-only">{tr('titles.branch')}</legend>{branches.map(item => <div key={item.id} className="cf-select-row"><label className={`cb-option ${branchId === item.id ? 'selected' : ''}`}><input type="radio" name="branch" value={item.id} checked={branchId === item.id} onClick={() => { if (branchId === item.id) openPanel('barber'); }} onChange={() => selectBranch(item.id)} /><BookingImage src={item.logoUrl} name={name(item)} /><span className="cb-option-copy"><strong>{name(item)}</strong><span>{(isArabic ? item.areaAr : item.area) || item.address || item.city}</span><CatalogRating rating={item.rating} /></span><span className="cb-radio" aria-hidden="true">{branchId === item.id && <Check size={17} />}</span></label><FavouriteButton kind="shop" targetId={item.id} name={name(item)} disabled={busy} /></div>)}</fieldset>
              {branches.length === 0 && <div className="cb-empty"><Store size={28} aria-hidden="true" /><h2>{tr('noBranches')}</h2><p>{tr('noBranchesHint')}</p>{query && <button type="button" className="cb-text-button" onClick={() => setQuery('')}>{tr('clearSearch')}</button>}</div>}
          </BookingSection>
          <BookingSection feedback={panel === 'barber' && !catalogError ? bookingError : null} back={backTo('shop')} id="choose-barber" title={tr('titles.barber')} summary={name(barber)} open={panel === 'barber'} onEdit={() => editSection('barber')} editLabel={tr('edit')} doneLabel={tr('guided.done')} onDone={() => openPanel('services')} disabled={busy}>
              <fieldset className="cb-options"><legend className="sr-only">{tr('titles.barber')}</legend>{barbers.map(item => <div key={item.id} className="cf-select-row"><label className={`cb-option ${barberId === item.id ? 'selected' : ''}`}><input type="radio" name="barber" checked={barberId === item.id} onClick={() => { if (barberId === item.id) openPanel('services'); }} onChange={() => selectBarber(item.id)} /><BookingImage src={item.avatarUrl} name={name(item)} person /><span className="cb-option-copy"><strong>{name(item)}</strong><span>{tr('servicesCount', { count: getBarberServices(catalog, branchId, item.id).length })}</span><CatalogRating rating={item.rating} /></span><span className="cb-radio" aria-hidden="true">{barberId === item.id && <Check size={17} />}</span></label><FavouriteButton kind="barber" targetId={item.id} name={name(item)} disabled={busy} /></div>)}</fieldset>
              {branch && !barbers.length && <div className="cb-empty"><UserRound size={28} /><h2>{ownShopProfile ? t('accountMode.noOtherBarbers') : tr('noBarbers')}</h2><p>{ownShopProfile ? t('accountMode.chooseOtherShop') : tr('noBarbersHint')}</p><button type="button" className="cb-text-button" onClick={() => editSection('shop')}>{tr('changeBranch')}</button></div>}
          </BookingSection>
          <BookingSection feedback={panel === 'services' && !catalogError ? bookingError : null} back={backTo('barber')} id="choose-services" title={tr('steps.services')} summary={selectedServices.map(name).join(isArabic ? '، ' : ', ')} open={panel === 'services' && Boolean(barber)} onEdit={() => openPanel('services')} editLabel={tr('edit')} disabled={busy}>
                {packagesLoading && <p role="status">{tr('loading')}</p>}
                {packagesError && <p className="cb-alert" role="alert">{t('packages.errors.UNAVAILABLE')} <button className="cb-text-button" type="button" onClick={() => setPackageRetry(value => value + 1)}>{tr('retry')}</button></p>}
                {!packagesLoading && packageInvalid && <p className="cb-alert" role="alert">{t(`packages.errors.${availablePackage ? 'PACKAGE_DATE_UNAVAILABLE' : 'PACKAGE_UNAVAILABLE'}`)}</p>}
                <PackagePicker offers={selectedPackage && !availablePackage ? [{ ...selectedPackage, unavailable: true }, ...packages] : packages} selected={packageOfferId} services={services} onChange={selectPackage} disabled={busy || packagesLoading} />
                <fieldset className="cb-options" disabled={!barber}><legend className="sr-only">{tr('titles.services')}</legend>{services.map(item => <label key={item.id} className={`cb-option cb-service ${serviceIds.includes(item.id) ? 'selected' : ''}`}><input type="checkbox" disabled={selectedPackage?.serviceIds.includes(item.id) || (!serviceIds.includes(item.id) && (serviceIds.length >= 10 || duration + item.duration > (draft?.bookingMode === 'time' ? catalog.maxDuration || 480 : 480)))} checked={serviceIds.includes(item.id)} onChange={() => toggleService(item.id)} /><span className="cb-option-copy"><strong>{name(item)}</strong><span>{tr('minutes', { count: item.duration })}</span></span><strong className="cb-service-price">{selectedPackage?.serviceIds.includes(item.id) ? t('packages.included') : money(item.price)}</strong><span className="cb-radio cb-checkbox" aria-hidden="true">{serviceIds.includes(item.id) && <Check size={17} />}</span></label>)}</fieldset>
                {barber && draft?.bookingMode !== 'time' && <p className="cb-helper"><Link className="cb-text-button" to={`/book/group?shop=${encodeURIComponent(branchId)}&barber=${encodeURIComponent(barberId)}`}>{t('groupBooking.entryLink')}</Link></p>}
                {draft?.bookingMode === 'time' && <p className="cb-helper">{t('bookingFinder.serviceFit')} <button type="button" className="cb-text-button" onClick={() => editSection('range')}>{t('bookingFinder.changeRange')}</button></p>}<p className="cb-helper"><Clock size={17} aria-hidden="true" />{tr('serviceHint')}</p>
          </BookingSection>
          <BookingSection feedback={panel === 'time' && !catalogError ? bookingError : null} back={backTo('services')} id="choose-time" title={tr('steps.time')} summary={time ? `${dateLabel(date)} · ${timeLabel(time)}` : ''} open={panel === 'time'} onEdit={() => openPanel('time')} editLabel={tr('edit')} doneLabel={tr('guided.done')} onDone={() => openPanel('details')} disabled={busy || !appointmentReady}>
                {draft?.bookingMode !== 'time' && dayChoices.length > 1 && <div className="cb-days" role="group" aria-label={tr('dayChoices')}>{dayChoices.map(value => { const parts = dayParts(value); return <button key={value} type="button" className="cb-day" aria-label={dateLabel(value)} aria-pressed={date === value} disabled={busy} onClick={() => pickDate(value)}><span>{value === getKuwaitDate() ? tr('today') : parts.weekday}</span><strong>{parts.day}</strong></button>; })}</div>}
                <label htmlFor="booking-date" className="cb-field-label">{tr('dateLabel')}</label><div className="cb-date-field"><input className="cb-input cb-date" id="booking-date" type="date" readOnly={draft?.bookingMode === 'time'} value={date} min={getKuwaitDate()} max={maxBookingDate} onChange={event => pickDate(event.target.value)} required /></div>{draft?.bookingMode === 'time' && <button className="cb-text-button" type="button" onClick={() => editSection('range')}>{t('bookingFinder.changeRange')} <bdi>{draft.rangeStart}–{draft.rangeEnd}</bdi></button>}<p className="cb-helper">{tr('kuwaitTime')}</p><h3 className="cb-time-heading">{tr('timeLabel')}</h3>
                {slotsLoading ? <p className="cb-loading" role="status"><Loader2 size={20} className="cb-spinner" />{tr('loadingTimes')}</p> : <fieldset className="cb-time-fieldset"><legend className="sr-only">{tr('timeLabel')}</legend>{slotGroups.map(group => <div key={group.key} className="cb-slot-group" role="group" aria-label={tr(`dayParts.${group.key}`)}><p className="cb-slot-group-title" aria-hidden="true">{tr(`dayParts.${group.key}`)}</p><div className="cb-time-options">{group.slots.map(slot => <label key={slot} className={time === slot ? 'selected' : ''}><input type="radio" name="time" checked={time === slot} onChange={() => { setTime(slot); openPanel('details'); setError(''); }} /><span>{timeLabel(slot)}</span>{time === slot && <Check size={15} aria-hidden="true" />}</label>)}</div></div>)}</fieldset>}
                {checkingAvailability && !slotsLoading && !slots.length && !slotError && <div className="cb-empty"><Calendar size={28} aria-hidden="true" /><h3>{tr('noTimes')}</h3><p>{tr('noTimesHint')}</p>{draft?.bookingMode !== 'time' && date < maxBookingDate && <button type="button" className="cb-secondary" disabled={busy} onClick={() => pickDate(addBookingDays(date, 1))}>{tr('tryNextDay')}</button>}</div>}
          </BookingSection>
          <BookingSection feedback={panel === 'details' && !catalogError && !inlinePhoneError ? bookingError : null} back={backTo('time')} id="choose-details" title={tr('guided.details')} summary={time ? customer?.name || (details.name && details.email ? `${details.name} · ${details.email}` : '') : ''} open={panel === 'details' && Boolean(time)} onEdit={() => openPanel('details')} editLabel={tr('edit')} disabled={busy || !appointmentReady}>
              {time && date && <>
                {!customer && !accountLoading && <section className="cb-account-choice" aria-labelledby="booking-account-choice-title">
                  <h3 id="booking-account-choice-title">{tr('accountChoice.title')}</h3><p data-work-account={(workOnly && !needsOnlineAccount) || undefined}>{workOnly && !needsOnlineAccount ? t('bookingFinder.workAccount') : tr('accountChoice.hint')}</p>
                  <div className="cb-account-choice-actions"><Link className="cb-primary" to="/customer/sign-in?next=book" state={{ returnTo: '/book' }} onClick={rememberBookingReturn}>{t('customerAuth.signIn')}</Link>{!needsOnlineAccount && <button className="cb-secondary" type="button" onClick={() => { setGuest(true); setTimeout(() => formRef.current?.querySelector('input')?.focus(), 0); }} aria-pressed={guest}>{tr('accountChoice.guest')}</button>}</div>
                  {needsOnlineAccount ? <p className="cb-helper">{t('shopPayment.signInForApproval')}</p> : guest && <p className="cb-helper">{tr('accountChoice.guestHint')}</p>}
                </section>}
                <section className="cb-confirm-summary" aria-label={tr('three.bookingSummary')}>{renderSummary()}</section>
                {customer && branch && barber && <ConfirmationFavourites arabic={false} disabled={busy} showFeedback={false} receipt={{ branchId: branch.id, branchName: name(branch), barberId: barber.id, barberName: name(barber) }} />}
                {(customer || (guest && !needsOnlineAccount)) && !accountLoading && <form ref={formRef} className="cb-details" onSubmit={confirmBooking} id="booking-confirm-form" noValidate>
                  <fieldset className="cb-details-fields" disabled={busy}>
                    {customer ? <>
                      <div className="cb-verified-details"><div><strong>{customer.name}</strong><br /><bdi>{customer.email}</bdi>{customer.phone && <><br /><bdi>{customer.countryCode} {customer.phone}</bdi></>}</div><Link to="/customer/account">{t('customerAuth.manageAccount')}</Link></div><p className="cb-helper">{t('customerAuth.accountDetails')}</p>
                      {!customer.phone && <><label className="cb-field-label" htmlFor="customer-phone">{tr(phoneOptional ? 'optionalPhoneLabel' : 'phoneLabel')}</label><div className="cb-phone-input" dir="ltr"><select aria-label={tr('countryCode')} value={details.countryCode} onChange={event => { setDetails(current => ({ ...current, countryCode: event.target.value })); setVerification(''); setPhoneSession(null); setPhoneCode(''); setFieldErrors(current => ({ ...current, phone: '' })); }}>{GCC_COUNTRIES.map(country => <option key={country.code} value={country.code}>{country.flag} {country.code}</option>)}</select><input id="customer-phone" type="tel" autoComplete="tel-national" value={details.phone} maxLength={14} onChange={event => { setDetails(current => ({ ...current, phone: event.target.value.replace(/[^0-9\s()-]/g, '') })); setVerification(''); setPhoneSession(null); setPhoneCode(''); setFieldErrors(current => ({ ...current, phone: '' })); }} aria-invalid={Boolean(fieldErrors.phone)} aria-describedby={fieldErrors.phone ? 'customer-phone-error' : undefined} required={!phoneOptional} /></div>{fieldErrors.phone && <p className="cb-field-error" id="customer-phone-error">{fieldErrors.phone}</p>}</>}
                      <label htmlFor="booking-notes" className="cb-field-label">{tr('notesLabel')}</label><textarea id="booking-notes" className="cb-input" rows={2} maxLength={500} value={details.notes} onChange={event => setDetails(current => ({ ...current, notes: event.target.value }))} />
                    </> : <>
                      <label className="cb-field-label" htmlFor="customer-name">{tr('nameLabel')}</label><input id="customer-name" className="cb-input" autoComplete="name" value={details.name} maxLength={120} onChange={event => { setDetails(current => ({ ...current, name: event.target.value })); setVerification(''); setFieldErrors(current => ({ ...current, name: '' })); }} aria-invalid={Boolean(fieldErrors.name)} aria-describedby={fieldErrors.name ? 'customer-name-error' : undefined} required />{fieldErrors.name && <p className="cb-field-error" id="customer-name-error">{fieldErrors.name}</p>}
                      <label className="cb-field-label" htmlFor="guest-email">{tr('emailLabel')}</label><input id="guest-email" className="cb-input" type="email" dir="ltr" autoComplete="email" value={details.email} maxLength={254} onChange={event => { setDetails(current => ({ ...current,email:event.target.value }));setVerification('');setFieldErrors(current=>({...current,email:''})); }} aria-invalid={Boolean(fieldErrors.email)} aria-describedby={fieldErrors.email?'guest-email-error':undefined} required />{fieldErrors.email&&<p className="cb-field-error" id="guest-email-error">{fieldErrors.email}</p>}
                      <label className="cb-field-label" htmlFor="customer-phone">{tr('optionalPhoneLabel')}</label><div className="cb-phone-input" dir="ltr"><select aria-label={tr('countryCode')} value={details.countryCode} onChange={event => { setDetails(current => ({ ...current, countryCode: event.target.value })); setVerification(''); setPhoneSession(null); setPhoneCode(''); setFieldErrors(current => ({ ...current, phone: '' })); }}>{GCC_COUNTRIES.map(country => <option key={country.code} value={country.code}>{country.flag} {country.code}</option>)}</select><input id="customer-phone" type="tel" autoComplete="tel-national" value={details.phone} maxLength={14} onChange={event => { setDetails(current => ({ ...current, phone: event.target.value.replace(/[^0-9\s()-]/g, '') })); setVerification(''); setPhoneSession(null); setPhoneCode(''); setFieldErrors(current => ({ ...current, phone: '' })); }} aria-invalid={Boolean(fieldErrors.phone)} aria-describedby={fieldErrors.phone ? 'customer-phone-error' : undefined} /></div>{fieldErrors.phone && <p className="cb-field-error" id="customer-phone-error">{fieldErrors.phone}</p>}
                      <label htmlFor="booking-notes" className="cb-field-label">{tr('notesLabel')}</label><textarea id="booking-notes" className="cb-input" rows={2} maxLength={500} value={details.notes} onChange={event => setDetails(current => ({ ...current, notes: event.target.value }))} /><p className="cb-helper">{tr('noAccount')}</p>
                    </>}
                    <div ref={captchaRef} />
                    {showPhoneVerification && <div className="cb-account-choice">
                      <h3>{tr('phoneVerification.title')}</h3>
                      <p>{activePhoneSession
                        ? tr('phoneVerification.sent', { phone: '\u2066' + fullPhone + '\u2069' })
                        : tr('phoneVerification.hint')}</p>
                      {testNumber && <p>{tr(hasUnsupportedSavedNumber ? 'phoneVerification.testSavedNumber' : 'phoneVerification.testHint', {
                        phone: '\u2066' + testNumber + '\u2069',
                      })}</p>}
                      {activePhoneSession && <>
                        <label className="cb-field-label" htmlFor="booking-phone-code">{tr('phoneVerification.code')}</label>
                        <input ref={phoneCodeRef} id="booking-phone-code" className="cb-input" dir="ltr" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={phoneCode} onChange={event => setPhoneCode(event.target.value.replace(/[^0-9]/g, ''))} />
                      </>}
                      {inlinePhoneError && bookingError}
                      <div className="cb-account-choice-actions cb-phone-verification-actions">
                        {bookingSubmit(tr(activePhoneSession ? (payOnline ? 'onlinePayment.verifyAndPay' : 'phoneVerification.verifyAndBook') : 'phoneVerification.send'),
                          Boolean(paymentUnavailable || hasUnsupportedSavedNumber || methodsPending || (activePhoneSession && phoneCode.length !== 6)))}
                        {activePhoneSession && <button className="cb-secondary" type="button" disabled={resendIn > 0}
                          onClick={resendPhoneCode}>{resendIn > 0 ? tr('phoneVerification.wait', { count: resendIn }) : tr('phoneVerification.resend')}</button>}
                      </div>
                    </div>}
                  </fieldset>
                  {phoneChallenge && <button type="button" className="cb-secondary"
                    onClick={() => phoneChallenge.abort()}>{tr('phoneVerification.cancel')}</button>}
                </form>}
                {confirmationRequired && time && <p className="cb-alert cb-note" role="status">{t('autoConfirmation.beforeBooking')}</p>}
                {bookingPolicy && time && <div className="cb-account-choice">
                  <h3>{t('bookingPolicy.checkoutTitle')}</h3>
                  <p>{policyDeadline(bookingPolicy.cancel_minutes, 'cancel')}</p>
                  <p>{policyDeadline(bookingPolicy.reschedule_minutes, 'reschedule')}</p>
                  <p>{t('customerAuth.account.timezone')}</p>
                </div>}
                {canRequestOnlineApproval && <PaymentCard name="payment-method" disabled={busy}>
                  {payAtShopAllowed && <PaymentRow name="payment-method" id="shop" checked={!requestOnlineApproval} onSelect={() => setPaymentMethod('shop')}
                    logo={<IconLogo><Store /></IconLogo>} label={tr('payAtShop')} />}
                  <PaymentRow name="payment-method" id="after-approval" checked={requestOnlineApproval} onSelect={() => setPaymentMethod('after-approval')}
                    logo={<IconLogo><Hourglass /></IconLogo>} label={t('bWallet.afterApproval')} />
                </PaymentCard>}
                {canPayOnline && (customer || guest) ? <PaymentCard name="payment-method" disabled={busy}>
                  {payAtShopAllowed && <PaymentRow name="payment-method" id="shop" checked={!payOnline} onSelect={() => setPaymentMethod('shop')}
                    logo={<IconLogo><Store /></IconLogo>} label={tr('payAtShop')} />}
                  {methodsStatus === 'loading' ? <p className="pm-note pm-loading" role="status">{tr('onlinePayment.methodsLoading')}</p>
                    : offeredMethods.length ? providerRows(offeredMethods, { name: 'payment-method', value: onlineMethod, active: payOnline && paymentMethod === 'online', t,
                      onSelect: code => { setPaymentMethod('online'); setOnlineMethod(code); } })
                    : <PaymentRow name="payment-method" id="online" checked={payOnline && paymentMethod === 'online'} onSelect={() => setPaymentMethod('online')}
                      logo={<IconLogo><CreditCard /></IconLogo>} label={tr('onlinePayment.option')} detail={tr('onlinePayment.methodsUnavailable')} />}
                  {fullWallet && <PaymentRow name="payment-method" id="wallet" checked={paymentMethod === 'wallet'} onSelect={() => setPaymentMethod('wallet')}
                    logo={<IconLogo><Wallet /></IconLogo>} label={t('bWallet.walletOnly')} detail={tr('onlinePayment.walletBalance', { amount: money(balance.fils / 1000) })} />}
                  {splitWallet && <PaymentRow name="payment-method" id="split" checked={paymentMethod === 'split'}
                    onSelect={() => { setPaymentMethod('split'); setSplitAmount((Math.min(balance.fils,totalFils-1)/1000).toFixed(3)); }}
                    logo={<IconLogo><Split /></IconLogo>} label={t('bWallet.splitChoice')} detail={tr('onlinePayment.walletBalance', { amount: money(balance.fils / 1000) })} />}
                  {splitWallet && paymentMethod==='split' && <div className="pm-split-detail">
                    <label className="cb-field-label" htmlFor="booking-wallet-amount">{t('bWallet.walletAmount')}</label>
                    <input className="cb-input" id="booking-wallet-amount" inputMode="decimal" maxLength={10} value={splitAmount} onChange={event => setSplitAmount(event.target.value)} />
                    {validSplit && <p className="cb-helper">{t('bWallet.split', {
                      wallet: new Intl.NumberFormat(i18n.language, {style:'currency',currency:'KWD'}).format(splitFils/1000),
                      card: new Intl.NumberFormat(i18n.language, {style:'currency',currency:'KWD'}).format((totalFils-splitFils)/1000),
                    })}</p>}
                    {validSplit && <PaymentMethodPicker compact name="split-method" methods={offeredMethods} value={onlineMethod} onChange={setOnlineMethod}
                      disabled={busy} title={tr('onlinePayment.remainderTitle', { amount: new Intl.NumberFormat(i18n.language, {style:'currency',currency:'KWD'}).format((totalFils-splitFils)/1000) })} />}
                    {validSplit && !offeredMethods.length && <p className="pm-note" role="status">{tr(methodsStatus === 'loading' ? 'onlinePayment.methodsLoading' : 'onlinePayment.methodsUnavailable')}</p>}
                  </div>}
                </PaymentCard> : !canRequestOnlineApproval && (payAtShopAllowed
                  ? onlinePaymentsEnabled && !paymentsPaused ? <p className="cb-payment"><Store size={20} aria-hidden="true" /><span>{tr('payAtShop')}</span></p>
                    : <PaymentCard name="payment-method" disabled={busy}>
                      <PaymentRow name="payment-method" id="shop" checked onSelect={() => setPaymentMethod('shop')}
                        logo={<IconLogo><Store /></IconLogo>} label={tr('payAtShop')} />
                      {/* Online payment is off here (Live or a pause): its methods show, switched off. */}
                      {unavailableProviderRows({ name: 'payment-method', t })}
                      <p className="pm-note" role="note">{tr('onlinePayment.unavailableNote')}</p>
                    </PaymentCard>
                  : !canPayOnline && !needsOnlineAccount && <p className="cb-alert cb-note" role="status">{paymentsPaused ? tr('errors.PAYMENTS_PAUSED') : t('shopPayment.onlineUnavailable')}</p>)}
              </>}
          </BookingSection>
        </>}
      </main>
        {showTicket && <footer className="cb-actions"><div className="cb-stub-inner">
        <div className="cb-stub-pips" aria-hidden="true">{stubSteps.map((step, index) => <span key={step} className={index <= stubStep ? 'is-done' : ''} />)}</div>
        {ticketRows.length > 0 && <div className="cb-stub-summary"><p className="cb-stub-label">{tr('ticket.yourBooking')}</p><dl>{ticketRows.map(([key, label, value]) => <div key={key}><dt>{label}</dt><dd>{value}</dd></div>)}</dl></div>}
        <div className="cb-action-context" aria-live="polite"><strong>{stubLine}</strong>{stubDetail && <span>{stubDetail}</span>}</div>
        <div className="cb-action-buttons">
          {finalDetails
            ? bookingSubmit(requestOnlineApproval ? t('bWallet.sendRequest') : tr(phoneCheckPending || !checkoutPolicy ? 'phoneVerification.checking' : payOnline ? (cardPart && offeredMethods.length ? 'onlinePayment.payNow' : 'onlinePayment.continue') : 'confirm'), Boolean(paymentUnavailable || phoneCheckPending || !checkoutPolicy || methodsPending))
            : <button id="booking-next" type="button" className="cb-primary" disabled={!canContinue || busy || catalogError}
              onClick={() => openPanel(PANELS[panelIndex + 1])}>{nextLabel}<ArrowRight size={20} className="cb-directional" /></button>}
        </div>
        </div></footer>}
    </div>
  </div>;
}

export default function CustomerBooking() {
  const location = useLocation();
  const { bookingOwner } = useCustomerAuth();
  if (new URLSearchParams(location.search).get('payment') === 'return' || pendingPaymentKey()) {
    return <BookingPaymentReturn key={bookingOwner || 'guest'} checkout={CustomerBookingCheckout} />;
  }
  const target = parseBookingEntry(location.search);
  if (target) return <BookingEntry key={`${bookingOwner || 'guest'}:${location.search}`} target={target} />;
  return <BookingFinder key={bookingOwner || 'guest'} checkout={CustomerBookingCheckout} />;
}
