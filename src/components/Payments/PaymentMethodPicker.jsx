import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CreditCard } from 'lucide-react';
import './PaymentMethodPicker.css';

// The one payment method list for Barber++: customer booking, pay after
// approval, B-Wallet top-up and manager subscriptions all build their
// "Select payment method" card from the pieces in this file, so rows, logos,
// loading and fallback states look and behave the same everywhere.

const CODES = ['KNET', 'CARD', 'APPLE_PAY', 'GOOGLE_PAY'];
// Shown in place of a logo MyFatoorah did not supply (brand text, not translated).
const BADGES = { KNET: 'KNET', CARD: 'VISA', APPLE_PAY: '\uF8FF Pay', GOOGLE_PAY: 'G Pay' };

// Apple Pay only works in Safari on Apple devices; elsewhere the button would
// lead to a payment page that cannot finish, so it is not offered.
export function applePayAvailable() {
  try {
    return typeof window !== 'undefined' && Boolean(window.ApplePaySession?.canMakePayments?.());
  } catch { return false; }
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
// still loading, ready, empty or unavailable. `load` asks the server for the
// methods switched on for the account. It returns either a plain list (customer
// checkout: an empty list or any failure is "unavailable", and the customer
// then chooses on MyFatoorah's own page, as before) or `{ methods, known }`
// (manager subscriptions). With `known: true` the list was read, so nothing to
// offer on this device, including Apple Pay alone without Apple Pay, is
// "empty"; `known: false` or a failure is "unavailable".
export function usePaymentMethodList(load, enabled) {
  const [state, setState] = useState({ methods: [], status: 'idle' });
  useEffect(() => {
    if (!enabled) { setState({ methods: [], status: 'idle' }); return undefined; }
    let active = true;
    setState({ methods: [], status: 'loading' });
    Promise.resolve().then(() => load()).then(result => {
      if (!active) return;
      const known = !Array.isArray(result) && result?.known === true && Array.isArray(result.methods);
      const list = Array.isArray(result) ? result : known ? result.methods : [];
      const seen = new Set();
      const methods = list.map(option)
        .filter(method => method && !seen.has(method.code) && seen.add(method.code))
        .filter(method => method.code !== 'APPLE_PAY' || applePayAvailable());
      setState({ methods, status: methods.length ? 'ready' : known ? 'empty' : 'unavailable' });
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
export function PaymentRow({ name, id, checked, onSelect, logo, label, detail }) {
  const rowId = `${name}-${id}`;
  return <label className={`pm-row${checked ? ' pm-selected' : ''}`}>
    <input type="radio" name={name} value={id} checked={checked} onChange={onSelect}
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

export function providerRows(methods, { name, value, active = true, onSelect, t }) {
  return methods.map(method => <PaymentRow key={method.code} name={name} id={method.code}
    checked={active && value === method.code} onSelect={() => onSelect(method.code)}
    logo={<ProviderLogo method={method} />} label={t(`customerBooking.onlinePayment.methods.${method.code}`)} detail={method.currency} />);
}

const NOTES = { loading: 'methodsLoading', empty: 'methodsNone' };
function MethodsNote({ status, className = 'pm-note' }) {
  const { t } = useTranslation();
  return <p className={status === 'loading' ? `${className} pm-loading` : className} role="status">
    {t(`customerBooking.onlinePayment.${NOTES[status] || 'methodsUnavailable'}`)}
  </p>;
}

// The provider rows inside a larger card (one that also offers the shop or
// B-Wallet). While the list loads a loading line stands in for them; when it
// cannot load, `fallback` ({ id, onSelect }) is one row that sends the payer
// to MyFatoorah's own choice page.
export function ProviderOptions({ methods, status, name, value, active = true, onSelect, fallback }) {
  const { t } = useTranslation();
  if (status === 'loading') return <MethodsNote status="loading" />;
  if (methods.length) return providerRows(methods, { name, value, active, onSelect, t });
  if (!fallback) return null;
  return <PaymentRow name={name} id={fallback.id} checked={active} onSelect={fallback.onSelect}
    logo={<IconLogo><CreditCard /></IconLogo>} label={t('customerBooking.onlinePayment.option')}
    detail={t('customerBooking.onlinePayment.methodsUnavailable')} />;
}

// A complete "Select payment method" card of provider methods. With `status`
// from usePaymentMethodList, an empty list shows the loading, empty or
// unavailable line instead of the card; without it, an empty list shows nothing.
export default function PaymentMethodPicker({ methods, value, onChange, disabled = false, name = 'online-method', title, compact = false, status }) {
  const { t } = useTranslation();
  if (!methods.length) return status && status !== 'idle' && status !== 'ready' ? <MethodsNote status={status} /> : null;
  return <PaymentCard title={title} name={name} disabled={disabled} compact={compact}>
    {providerRows(methods, { name, value, onSelect: onChange, t })}
  </PaymentCard>;
}
