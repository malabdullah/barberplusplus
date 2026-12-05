import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import './PaymentMethodPicker.css';

const CODES = ['KNET', 'CARD', 'APPLE_PAY', 'GOOGLE_PAY'];
// Shown in place of a logo MyFatoorah did not supply (brand text, not translated).
// Plain text only: the Apple logo character shows as an empty box off Apple devices.
const BADGES = { KNET: 'KNET', CARD: 'VISA', APPLE_PAY: 'Apple Pay', GOOGLE_PAY: 'G Pay' };

// Apple Pay only works in Safari on Apple devices; elsewhere the button would
// lead to a payment page that cannot finish, so it is not offered.
export function applePayAvailable() {
  try {
    return typeof window !== 'undefined' && Boolean(window.ApplePaySession?.canMakePayments?.());
  } catch { return false; }
}

// Google Pay cannot finish on an iPhone or iPad, so it is not offered there.
// iPadOS reports itself as a Mac, so a touch screen marks it.
export function googlePayAvailable() {
  try {
    if (typeof navigator === 'undefined') return true;
    const ua = navigator.userAgent || '';
    return !(/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1));
  } catch { return true; }
}

// Wallets are offered only on devices that can use them; KNET and cards work everywhere.
export function usableOnDevice(code) {
  if (code === 'APPLE_PAY') return applePayAvailable();
  if (code === 'GOOGLE_PAY') return googlePayAvailable();
  return true;
}

// One method as the server lists it. Only a known code is kept, the currency
// is three capital letters, and a logo must be an inline image from the server.
function option(entry) {
  const code = typeof entry === 'string' ? entry : entry?.code;
  if (!CODES.includes(code)) return null;
  const currency = typeof entry?.currency === 'string' && /^[A-Z]{3}$/.test(entry.currency) ? entry.currency : 'KWD';
  const logo = typeof entry?.logo === 'string' && /^data:image\/(png|jpeg|webp|gif|svg\+xml);base64,[A-Za-z0-9+/=]+$/.test(entry.logo) ? entry.logo : null;
  return { code, currency, logo };
}

// The MyFatoorah methods to offer on this device, and whether the list is
// still loading, ready, or unavailable. `load` asks the server for the methods
// switched on for the account; any failure gives an empty list, and the
// customer then chooses on MyFatoorah's own page, as before.
export function usePaymentMethodList(load, enabled) {
  const [state, setState] = useState({ methods: [], status: 'idle' });
  useEffect(() => {
    if (!enabled) { setState({ methods: [], status: 'idle' }); return undefined; }
    let active = true;
    setState({ methods: [], status: 'loading' });
    Promise.resolve().then(() => load()).then(list => {
      if (!active) return;
      const seen = new Set();
      const methods = (Array.isArray(list) ? list : []).map(option)
        .filter(method => method && !seen.has(method.code) && seen.add(method.code))
        .filter(method => usableOnDevice(method.code))
        // Rows are drawn in this fixed order, so the default (the first) is the top row.
        .sort((a, b) => CODES.indexOf(a.code) - CODES.indexOf(b.code));
      setState({ methods, status: methods.length ? 'ready' : 'unavailable' });
    }).catch(() => { if (active) setState({ methods: [], status: 'unavailable' }); });
    return () => { active = false; };
  }, [load, enabled]);
  // Before the first lookup has started, an enabled list is already loading.
  return [state.methods, enabled && state.status === 'idle' ? 'loading' : state.status];
}

export function usePaymentMethods(load, enabled) {
  return usePaymentMethodList(load, enabled)[0];
}

// Keeps the chosen method valid as the list loads or changes: the first
// offered method is the default, and nothing is chosen when nothing is offered.
export function useChosenMethod(methods) {
  const [chosen, setChosen] = useState('');
  const codes = methods.map(method => method.code);
  const value = codes.includes(chosen) ? chosen : codes[0] || '';
  return [value, setChosen];
}

export function ProviderLogo({ method }) {
  return <span className="pm-logo" aria-hidden="true">
    {method.logo ? <img src={method.logo} alt="" /> : <span className={`pm-badge pm-badge-${method.code.toLowerCase()}`}>{BADGES[method.code]}</span>}
  </span>;
}

export function IconLogo({ children }) {
  return <span className="pm-logo pm-icon" aria-hidden="true">{children}</span>;
}

// One selectable full-width row. The radio's name comes from the row's label
// element; the line underneath (currency, balance) is its description.
// A disabled row is shown but can never be chosen.
export function PaymentRow({ name, id, checked, onSelect, logo, label, detail, disabled = false }) {
  const rowId = `${name}-${id}`;
  return <label className={`pm-row${checked ? ' pm-selected' : ''}${disabled ? ' pm-disabled' : ''}`}>
    <input type="radio" name={name} value={id} checked={!disabled && checked} onChange={onSelect} disabled={disabled}
      aria-labelledby={`${rowId}-name`} aria-describedby={detail ? `${rowId}-detail` : undefined} />
    {logo}
    <span className="pm-text">
      <span className="pm-name" id={`${rowId}-name`}><bdi>{label}</bdi></span>
      {detail && <span className="pm-currency" id={`${rowId}-detail`}><bdi>{detail}</bdi></span>}
    </span>
  </label>;
}

// A "Select payment method" card. Children are rows and any note under them.
export function PaymentCard({ title, name, disabled = false, compact = false, children }) {
  const { t } = useTranslation();
  const titleId = `${name}-title`;
  return <fieldset className={`pm-card${compact ? ' pm-compact' : ''}`} disabled={disabled} aria-labelledby={titleId}>
    <legend className="pm-title" id={titleId}>{title || t('customerBooking.onlinePayment.selectTitle')}</legend>
    {children}
  </fieldset>;
}

// The offered methods first, so the default (the first offered) is the top
// row, then the methods this device could use but the server does not offer
// (switched off for the business), greyed out so they can never be chosen.
// Each group keeps the fixed order; wallets the device cannot use are left out.
export function providerRows(methods, { name, value, active = true, onSelect, t }) {
  const offered = CODES.map(code => methods.find(entry => entry.code === code)).filter(Boolean);
  const switchedOff = CODES.filter(code => !offered.some(method => method.code === code) && usableOnDevice(code));
  return [
    ...offered.map(method => <PaymentRow key={method.code} name={name} id={method.code}
      checked={active && value === method.code} onSelect={() => onSelect(method.code)}
      logo={<ProviderLogo method={method} />} label={t(`customerBooking.onlinePayment.methods.${method.code}`)} detail={method.currency} />),
    ...switchedOff.map(code => <PaymentRow key={code} name={name} id={code} checked={false} disabled onSelect={() => {}}
      logo={<ProviderLogo method={{ code, logo: null }} />} label={t(`customerBooking.onlinePayment.methods.${code}`)}
      detail={t('customerBooking.onlinePayment.notAvailable')} />),
  ];
}

// Every MyFatoorah method, greyed out as "Coming soon" on every device, where
// online payment is not offered (on Live, and during a pause). Nothing is
// asked of the server and no row can be chosen, so no payment can start from
// them; the server refuses new online payments there on its own as well.
export function unavailableProviderRows({ name, t }) {
  return CODES.map(code => <PaymentRow key={code} name={name} id={code} checked={false} disabled onSelect={() => {}}
      logo={<ProviderLogo method={{ code, logo: null }} />} label={t(`customerBooking.onlinePayment.methods.${code}`)}
      detail={t('customerBooking.onlinePayment.comingSoon')} />);
}

export default function PaymentMethodPicker({ methods, value, onChange, disabled = false, name = 'online-method', title, compact = false }) {
  const { t } = useTranslation();
  if (!methods.length) return null;
  return <PaymentCard title={title} name={name} disabled={disabled} compact={compact}>
    {providerRows(methods, { name, value, onSelect: onChange, t })}
  </PaymentCard>;
}
