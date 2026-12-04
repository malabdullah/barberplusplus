import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import './PaymentMethodPicker.css';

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

// The MyFatoorah methods to offer on this device. `load` asks the server for
// the methods switched on for the account; any failure gives an empty list,
// and the customer then chooses on MyFatoorah's own page, as before.
export function usePaymentMethods(load, enabled) {
  const [methods, setMethods] = useState([]);
  useEffect(() => {
    if (!enabled) { setMethods([]); return undefined; }
    let active = true;
    Promise.resolve().then(() => load()).then(list => {
      if (!active) return;
      const seen = new Set();
      setMethods((Array.isArray(list) ? list : []).map(option)
        .filter(method => method && !seen.has(method.code) && seen.add(method.code))
        .filter(method => method.code !== 'APPLE_PAY' || applePayAvailable()));
    }).catch(() => { if (active) setMethods([]); });
    return () => { active = false; };
  }, [load, enabled]);
  return methods;
}

// Keeps the chosen method valid as the list loads or changes: the first
// offered method is the default, and nothing is chosen when nothing is offered.
export function useChosenMethod(methods) {
  const [chosen, setChosen] = useState('');
  const codes = methods.map(method => method.code);
  const value = codes.includes(chosen) ? chosen : codes[0] || '';
  return [value, setChosen];
}

export default function PaymentMethodPicker({ methods, value, onChange, disabled = false, name = 'online-method' }) {
  const { t } = useTranslation();
  if (!methods.length) return null;
  const titleId = `${name}-title`;
  return <fieldset className="pm-card" disabled={disabled} aria-labelledby={titleId}>
    <legend className="pm-title" id={titleId}>{t('customerBooking.onlinePayment.selectTitle')}</legend>
    {methods.map(method => <label key={method.code} className={`pm-row${value === method.code ? ' pm-selected' : ''}`}>
      <input type="radio" name={name} value={method.code} checked={value === method.code} onChange={() => onChange(method.code)}
        aria-labelledby={`${name}-${method.code}-name`} aria-describedby={`${name}-${method.code}-currency`} />
      <span className="pm-logo" aria-hidden="true">
        {method.logo ? <img src={method.logo} alt="" /> : <span className={`pm-badge pm-badge-${method.code.toLowerCase()}`}>{BADGES[method.code]}</span>}
      </span>
      <span className="pm-text">
        <span className="pm-name" id={`${name}-${method.code}-name`}><bdi>{t(`customerBooking.onlinePayment.methods.${method.code}`)}</bdi></span>
        <span className="pm-currency" id={`${name}-${method.code}-currency`}><bdi>{method.currency}</bdi></span>
      </span>
    </label>)}
  </fieldset>;
}
