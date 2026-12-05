import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { supabase } from '../../lib/supabase';
import { appConfig, subscriptionPaymentsEnabled } from '../../lib/runtimeConfig';
import PaymentMethodPicker, { usePaymentMethodList } from '../Payments/PaymentMethodPicker';
import { subscriptionRpc } from '../../services/subscriptionBilling.service';

// A subscription always pays with a named method. When the account's list
// cannot be read, KNET and card (the methods every account has) are offered.
// When it was read but offers nothing usable here (for example Apple Pay alone
// on a browser without Apple Pay), nothing is offered and Review is disabled;
// the server refuses the same quotes.
const FALLBACK_METHODS = [{ code: 'KNET', currency: 'KWD', logo: null }, { code: 'CARD', currency: 'KWD', logo: null }];

export const showMyFatoorahTest = appConfig.environment === 'cloud-test'
  && appConfig.cloudTestProjectRef === 'qvkucvcjmojjbphlzlks'
  && appConfig.appUrl === 'https://barber-test.alabdullah-cs.workers.dev';

async function checkout(action, businessId, details) {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error('MYFATOORAH_FORBIDDEN');
  const params = new URLSearchParams(window.location.search.replace(/\?paymentId=/g, '&paymentId='));
  if (action === 'check') details = { ...details, attemptId: params.get('attempt'), paymentId: params.get('paymentId') };
  const response = await fetch('/test-api/myfatoorah-subscription', {
    method: 'POST', credentials: 'same-origin', redirect: 'error',
    headers: { Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...details, action, businessId }),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error);
  return result;
}

function openCheckout(url) {
  const link = new URL(url);
  if (link.origin !== 'https://demo.myfatoorah.com' || link.username || link.password) {
    throw new Error('MYFATOORAH_UNAVAILABLE');
  }
  window.location.assign(link.href);
}

export default function MyFatoorahTestCheckout({ business, date, money, returnPending, onEligible, onPaid }) {
  const { t, i18n } = useTranslation();
  const label = (key, options) => t(`myfatoorahTest.${key}`, options);
  const [eligible, setEligible] = useState(false);
  const [attempt, setAttempt] = useState(null);
  const [count, setCount] = useState(null);
  const [frequency, setFrequency] = useState(business.nextFrequency || business.frequency);
  const [code, setCode] = useState('');
  const [chosenMethod, setChosenMethod] = useState('');
  const [quote, setQuote] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // The server reports its own pause, so a site built without the pause flag
  // still offers no new or resumed checkout while subscriptions are paused.
  const [serverPaused, setServerPaused] = useState(false);
  const paymentsAllowed = subscriptionPaymentsEnabled && !serverPaused;
  const request = useRef(null);
  const operation = useRef(false);
  const mounted = useRef(false);
  // An older Function answers without `known`; a non-empty list from it was
  // still read successfully.
  const loadMethods = useCallback(() => checkout('methods', business.id).then(result => {
    if (result.paymentsPaused === true && mounted.current) setServerPaused(true);
    if (!Array.isArray(result.methods)) return { methods: [], known: false };
    return { methods: result.methods, known: result.known === true || (result.known === undefined && result.methods.length > 0) };
  }), [business.id]);
  const [listedMethods, methodsStatus] = usePaymentMethodList(loadMethods, eligible);
  const methods = methodsStatus === 'ready' ? listedMethods : methodsStatus === 'unavailable' ? FALLBACK_METHODS : [];
  const paymentMethod = methods.some(method => method.code === chosenMethod) ? chosenMethod : methods[0]?.code || '';

  useEffect(() => {
    mounted.current = true;
    let current = true;
    checkout(returnPending ? 'check' : 'read', business.id).then(result => {
      if (current) {
        setEligible(result.eligible);
        if (result.eligible) onEligible(business.id);
        setAttempt(result.attempt);
        setServerPaused(result.paymentsPaused === true);
      }
    }).catch(() => {
      // A transient provider status failure must not hide an existing attempt.
      if (returnPending) checkout('read', business.id).then(result => {
        if (current) {
          setEligible(result.eligible);
          if (result.eligible) onEligible(business.id);
          setAttempt(result.attempt);
          if (result.eligible) setError('MYFATOORAH_VERIFY_UNAVAILABLE');
        }
      }).catch(() => {});
    });
    return () => { current = false; mounted.current = false; };
  }, [business.id, returnPending, onEligible]);

  useEffect(() => {
    if (attempt?.state !== 'paid') return;
    const receiptEnd = Date.parse(attempt.periodEnd);
    const currentEnd = Date.parse(business.periodEndsAt) || 0;
    if (receiptEnd > currentEnd || (receiptEnd === currentEnd && receiptEnd > Date.now()
      && attempt.quote.count > (business.paidCapacity ?? 0))) onPaid();
  }, [attempt, business.periodEndsAt, business.paidCapacity, onPaid]);

  const state = attempt?.state;
  const unresolved = ['pending','creating','review'].includes(state);
  const periodEnd = Math.max(Date.parse(business.periodEndsAt) || 0,
    state === 'paid' ? Date.parse(attempt.periodEnd) || 0 : 0);
  const termActive = periodEnd > Date.now();
  const paidPlaces = Math.max(business.paidCapacity ?? 0,
    state === 'paid' && Date.parse(attempt.periodEnd) === periodEnd ? attempt.quote.count : 0);
  const minPlaces = Math.max(1, business.count, termActive ? paidPlaces + 1 : 1);
  const requestedPlaces = count ?? minPlaces;
  const canQuote = !unresolved && minPlaces <= 100;
  const placesWanted = Number(requestedPlaces);
  const checkPlaces = eligible && termActive && canQuote
    && Number.isInteger(placesWanted) && placesWanted >= minPlaces && placesWanted <= 100;
  // Mid-term, the plan may already cover the wanted places at no extra cost
  // (the price does not rise). The server refuses a paid quote then, so say no
  // purchase is needed instead of offering Review. When billing is not enforced
  // the server also refuses, but places are not free, so say it is unavailable.
  // An unreadable or slow answer keeps Review; the server stays the authority.
  const [coverage, setCoverage] = useState(null);
  const coverageKey = `${business.id}:${placesWanted}:${business.paidCapacity ?? ''}:${business.count}:${business.periodEndsAt ?? ''}`;
  useEffect(() => {
    if (!checkPlaces) return undefined;
    let current = true;
    let limit;
    const timer = setTimeout(() => {
      const timeout = new Promise((_, reject) => { limit = setTimeout(() => reject(new Error('timeout')), 8000); });
      Promise.race([subscriptionRpc('capacity-quote', { businessId: business.id, count: placesWanted }), timeout])
        .then(result => (result?.allowed !== true ? 'paid'
          : result.reason == null && result.additionalFils === 0 ? 'free' : 'unavailable'))
        .catch(() => 'unknown')
        .then(answer => { clearTimeout(limit); if (current) setCoverage({ key: coverageKey, answer }); });
    }, 250);
    return () => { current = false; clearTimeout(timer); clearTimeout(limit); };
  }, [checkPlaces, coverageKey, business.id, placesWanted]);
  const coverageSettled = coverage?.key === coverageKey;
  const noPurchaseNeeded = checkPlaces && coverageSettled && coverage.answer === 'free';
  const capacityUnavailable = checkPlaces && coverageSettled && coverage.answer === 'unavailable';
  const coverageChecking = checkPlaces && !coverageSettled;

  async function run(action) {
    if (operation.current || (action === 'quote' && (!paymentMethod || noPurchaseNeeded || capacityUnavailable || coverageChecking))) return;
    operation.current = true;
    setBusy(true);
    setError('');
    try {
      const intent = termActive
        ? { kind: 'capacity', count: Number(requestedPlaces), paymentMethod }
        : { count: Number(requestedPlaces), frequency, code: code.trim(), paymentMethod };
      if (action === 'quote') {
        setQuote(await checkout('quote', business.id, intent));
        request.current = null;
      } else if (action === 'start') {
        request.current ||= crypto.randomUUID();
        const response = await checkout('start', business.id, {
          ...intent, paymentMethod: quote.paymentMethod || intent.paymentMethod,
          requestId: request.current, quote, language: i18n.language,
        });
        if (!mounted.current) return;
        setAttempt(response.attempt);
        setQuote(null);
        if (response.attempt?.checkoutUrl) openCheckout(response.attempt.checkoutUrl);
      } else {
        const result = await checkout('check', business.id, { language: i18n.language });
        if (mounted.current) {
          setAttempt(result.attempt);
          if (result.attempt?.state === 'paid') setCount(null);
        }
      }
    } catch (failure) {
      if (mounted.current) {
        setError(failure.message);
        if (failure.message === 'PAYMENTS_PAUSED') setServerPaused(true);
        if (action === 'start') {
          const latest = await checkout('read', business.id).catch(() => null);
          if (mounted.current && latest?.attempt) {
            setAttempt(latest.attempt);
            setQuote(null);
          }
        }
      }
    } finally {
      operation.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  if (!eligible) return null;
  const capacityAttempt = attempt?.quote?.kind === 'capacity';

  return <section className="manager-billing-summary" aria-labelledby="myfatoorah-test-heading">
    <div className="manager-billing-summary-top">
      <h2 id="myfatoorah-test-heading">{label('title')}</h2>
      <span className="billing-preview-label">{label('badge')}</span>
    </div>
    <p>{label('sandbox')}</p>
    {state && <div aria-live="polite">
      <strong>{label(['declined', 'cancelled'].includes(attempt.paymentOutcome) ? attempt.paymentOutcome : state === 'paid' && capacityAttempt ? 'additionalPlacesVerified' : `states.${state}`)}</strong>
      {(state === 'paid' || unresolved) && <dl className="billing-review-rows">
        <div><dt>{label('total')}</dt><dd><bdi>{money(attempt.quote.totalFils)}</bdi></dd></div>
        {capacityAttempt && <div><dt>{label('addedPlaces')}</dt><dd>{attempt.quote.addedPlaces}</dd></div>}
        <div><dt>{label(capacityAttempt ? 'totalPlaces' : 'places')}</dt><dd>{attempt.quote.count}</dd></div>
        {state === 'paid' && <>
          <div><dt>{label('periodEnd')}</dt><dd><time dateTime={attempt.periodEnd}>{date(attempt.periodEnd)}</time></dd></div>
          <div><dt>{label('receipt')}</dt><dd><bdi className="payment-receipt">{attempt.invoiceId}</bdi></dd></div>
        </>}
      </dl>}
      {state === 'paid' && capacityAttempt && termActive && <Link className="billing-text-button" to="/dashboard/barbers">
        {label('manageBarbers')}
      </Link>}
    </div>}
    {['pending', 'creating'].includes(state) && <div className="payment-actions">
      <button type="button" className="billing-secondary" disabled={busy} onClick={() => run('check')}>{label('check')}</button>
      {attempt.checkoutUrl && paymentsAllowed && <button type="button" className="billing-secondary" disabled={busy}
        onClick={() => { try { openCheckout(attempt.checkoutUrl); } catch { setError('MYFATOORAH_UNAVAILABLE'); } }}>
        {label('resume')}
      </button>}
    </div>}
    {canQuote && termActive && <div className="payment-capacity-heading">
      <h3>{label('addPlaces')}</h3>
      <p>{label('placesInUse', { active: business.count, paid: paidPlaces })}</p>
    </div>}
    {canQuote && <form className="subscription-form manager-billing-estimate" onSubmit={event => { event.preventDefault(); run('quote'); }}>
      {methodsStatus === 'empty' && !paymentsAllowed
        ? <p className="pm-note" role="status">{label('errors.PAYMENTS_PAUSED')}</p>
        : <PaymentMethodPicker methods={methods} status={methodsStatus} value={paymentMethod} disabled={busy} name="subscription-method" compact
          onChange={code => { setChosenMethod(code); setQuote(null); }}/>}
      {!termActive && <label className="subscription-field">{t('billingPreview.billingFrequency')}
        <select value={frequency} disabled={busy} onChange={event => { setFrequency(event.target.value); setQuote(null); }}>
          <option value="monthly">{t('billingPreview.monthly')}</option>
          <option value="yearly">{t('billingPreview.yearly')}</option>
        </select>
      </label>}
      <label className="subscription-field">{label(termActive ? 'placesAfterPurchase' : 'places')}
        <input type="number" min={minPlaces} max={100} step={1} required value={requestedPlaces}
          disabled={busy} onChange={event => { setCount(event.target.value); setQuote(null); }}/>
      </label>
      {!termActive && <label className="subscription-field">{t('subscriptionDesign.discountCode')}
        <input value={code} maxLength={24} disabled={busy} onChange={event => { setCode(event.target.value); setQuote(null); }}/>
      </label>}
      {noPurchaseNeeded
        ? <p className="pm-note" role="status">
          {label('noPurchaseNeeded', { count: placesWanted })}{' '}
          <Link className="billing-text-button" to="/dashboard/barbers">{label('manageBarbers')}</Link>
        </p>
        : capacityUnavailable
        ? <p className="pm-note" role="status">{label('errors.MYFATOORAH_CAPACITY_UNAVAILABLE')}</p>
        : <button type="submit" className="billing-secondary" disabled={busy || !paymentMethod || coverageChecking}>
          {label(termActive ? 'reviewAdditionalPlaces' : 'review')}
        </button>}
    </form>}
    {quote && canQuote && (quote.kind === 'capacity') === termActive && <>
      <dl className="billing-review-rows" aria-live="polite">
        {termActive ? <>
          <div><dt>{label('addedPlaces')}</dt><dd>{quote.addedPlaces}</dd></div>
          <div><dt>{label('totalPlaces')}</dt><dd>{quote.count}</dd></div>
          <div><dt>{label('periodEnd')}</dt><dd><time dateTime={quote.periodEnd}>{date(quote.periodEnd)}</time></dd></div>
        </> : <>
          <div><dt>{t('subscriptionFoundation.subtotal')}</dt><dd><bdi>{money(quote.subtotalFils)}</bdi></dd></div>
          {quote.discountFils > 0 && <div><dt>{t('subscriptionDesign.discount')}</dt><dd><bdi>{money(quote.discountFils)}</bdi></dd></div>}
        </>}
        <div><dt>{label(termActive ? 'proratedTotal' : 'total')}</dt><dd><strong><bdi>{money(quote.totalFils)}</bdi></strong></dd></div>
      </dl>
      {paymentsAllowed
        ? <button type="button" className="billing-primary" disabled={busy} onClick={() => run('start')}>{label('pay')}</button>
        : <p role="status">{label('errors.PAYMENTS_PAUSED')}</p>}
    </>}
    {busy && <p role="status">{t('common.loading')}</p>}
    {error && <p role="alert" className="subscription-error">
      {t(`myfatoorahTest.errors.${error}`, { defaultValue: label('errors.default') })}
    </p>}
  </section>;
}
