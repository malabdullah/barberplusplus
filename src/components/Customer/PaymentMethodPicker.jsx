import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

// Apple Pay only works in Safari on Apple devices; elsewhere the button would
// lead to a payment page that cannot finish, so it is not offered.
export function applePayAvailable() {
  try {
    return typeof window !== 'undefined' && Boolean(window.ApplePaySession?.canMakePayments?.());
  } catch { return false; }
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
      setMethods((Array.isArray(list) ? list : []).filter(method => method !== 'APPLE_PAY' || applePayAvailable()));
    }).catch(() => { if (active) setMethods([]); });
    return () => { active = false; };
  }, [load, enabled]);
  return methods;
}

// Keeps the chosen method valid as the list loads or changes: the first
// offered method is the default, and nothing is chosen when nothing is offered.
export function useChosenMethod(methods) {
  const [chosen, setChosen] = useState('');
  const value = methods.includes(chosen) ? chosen : methods[0] || '';
  return [value, setChosen];
}

export default function PaymentMethodPicker({ methods, value, onChange, disabled = false, name = 'online-method' }) {
  const { t } = useTranslation();
  if (!methods.length) return null;
  return <fieldset className="cb-payment-method cb-payment-provider" disabled={disabled}>
    <legend>{t('customerBooking.onlinePayment.payWith')}</legend>
    {methods.map(method => <label key={method}>
      <input type="radio" name={name} value={method} checked={value === method} onChange={() => onChange(method)} />
      <bdi>{t(`customerBooking.onlinePayment.methods.${method}`)}</bdi>
    </label>)}
  </fieldset>;
}
