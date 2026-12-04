import React, { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useCustomerAuth } from '../context/CustomerAuthContext';
import { walletAmountFils, walletBooking, walletRpc } from '../services/bWallet.service';
import { customerBookingService } from '../services/customerBooking.service';
import { clearPendingPayment, onlinePaymentLink, savePendingPayment } from '../components/Customer/BookingPaymentReturn';
import { CreditCard, Split, Wallet } from 'lucide-react';
import PaymentMethodPicker, { IconLogo, PaymentCard, PaymentRow, providerRows, useChosenMethod, usePaymentMethodList } from '../components/Customer/PaymentMethodPicker';
import { reportMoney } from '../utils/reportFormatting';
import { onlinePaymentsEnabled } from '../lib/runtimeConfig';
import './CustomerBooking.css';
import './CustomerAccount.css';
import './Wallet.css';

function PayApproved({ id }) {
  const { t, i18n } = useTranslation();
  const tr = (key, args) => t(`bWallet.${key}`,args);
  const money = amount => reportMoney(String(amount), i18n.language);
  const navigate = useNavigate();
  const [detail, setDetail] = useState(null);
  const [balance, setBalance] = useState(0);
  const [splitAmount, setSplitAmount] = useState('');
  const [tender, setTender] = useState('gateway');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [viewPaused, setViewPaused] = useState(false);
  // A PAYMENTS_PAUSED refusal comes from the payment service itself; trust it
  // over the booking view for two minutes (the page then offers Pay again,
  // and a still-paused service simply refuses again).
  const [refused, setRefused] = useState(0);
  const [refresh, setRefresh] = useState(0);
  const running = useRef(false);
  const intent = useRef(null);

  useEffect(() => {
    let current = true;
    Promise.all([walletBooking('view',id),walletRpc('summary')]).then(([booking, summary]) => {
      if (current) {
        setDetail(booking || {}); setBalance(Number(summary.balanceFils));
        setViewPaused(booking?.paymentsPaused === true);
      }
    }).catch(() => { if (current) setError('WALLET_UNAVAILABLE'); });
    return () => { current = false; };
  },[id, refresh]);

  const total = Number(detail?.totalFils);
  const serverPaused = viewPaused || Date.now() - refused < 120000;
  // The server decides: a booking past its pay-by time is not expired while
  // the database holds it (during a pause or a payment check with MyFatoorah).
  const held = detail?.held === true;
  const expired = detail && (detail.state !== 'awaiting_payment' || (!held && Date.parse(detail.payBy) <= Date.now()));
  const waiting = !expired && detail && (held || serverPaused);
  // When the pay-by time arrives, look again: the booking is then either held
  // or released.
  useEffect(() => {
    if (!detail || detail.state !== 'awaiting_payment' || held) return undefined;
    const wait = Date.parse(detail.payBy) - Date.now();
    if (!(wait > 0)) return undefined;
    const timer = setTimeout(() => setRefresh(count => count + 1), Math.min(wait + 5000, 2147483647));
    return () => clearTimeout(timer);
  }, [detail, held]);
  // While the booking is held or payments are paused, look again every 30
  // seconds so the page follows the end of a pause without a reload.
  useEffect(() => {
    if (!waiting) return undefined;
    const timer = setInterval(() => setRefresh(count => count + 1), 30000);
    return () => clearInterval(timer);
  }, [waiting]);
  const chooseAll = balance >= total;
  const chooseSplit = balance>0 && total>1;
  const splitFils = walletAmountFils(splitAmount);
  const validSplit = splitFils>0 && splitFils<total && splitFils<=balance;
  const [offeredMethods, methodsStatus] = usePaymentMethodList(customerBookingService.onlinePaymentMethods, Boolean(detail) && onlinePaymentsEnabled && !expired && !waiting);
  const [onlineMethod, setOnlineMethod] = useChosenMethod(offeredMethods);
  // Part of the price goes through MyFatoorah, so a method can be picked.
  const cardPart = tender === 'gateway' || (tender === 'split' && chooseSplit);

  async function pay(event) {
    event.preventDefault();
    if (running.current || expired || waiting || tender==='split' && !validSplit || cardPart && methodsStatus === 'loading') return;
    running.current = true; setBusy(true); setError('');
    try {
      const amount = tender === 'wallet' && chooseAll ? total : tender === 'split' && chooseSplit ? splitFils : 0;
      if (intent.current?.amount !== amount) intent.current = { amount, key: crypto.randomUUID() };
      savePendingPayment(intent.current.key);
      const { attempt } = await customerBookingService.payApproved(id, amount, intent.current.key, i18n.language,
        cardPart && amount < total ? onlineMethod || undefined : undefined);
      setRefused(0);
      const link = onlinePaymentLink(attempt?.checkoutUrl);
      if (link) { window.location.assign(link); return; }
      navigate('/book?payment=return', { replace:true });
    } catch (failure) {
      if (['UNAVAILABLE','UPAYMENTS_CHECK_UNAVAILABLE'].includes(failure.message) || failure.name === 'TimeoutError') {
        navigate('/book?payment=return', { replace:true }); return;
      }
      clearPendingPayment();
      if (failure.message === 'PAYMENTS_PAUSED') { setRefused(Date.now()); return; }
      setError(failure.message);
    } finally { running.current = false; setBusy(false); }
  }

  return <div className="customer-booking ca-page"><main className="ca-main wallet-page">
    <Link to="/customer/account" className="cb-text-button">{tr('back')}</Link>
    <h1>{tr('payBooking')}</h1>
    {error && <p role="alert" className="cb-alert">{tr(`errors.${error}`, { defaultValue:tr('errors.WALLET_UNAVAILABLE') })}</p>}
    {expired ? <p role="status">{tr('holdExpired')}</p>
      : !onlinePaymentsEnabled || (detail && serverPaused) ? <p role="status">{tr('paymentsPaused')}</p>
      : detail && held && detail.checkingPayment ? <p role="status">{tr('paymentHeld')}</p>
      : detail && held ? <p role="status">{tr('paymentsPaused')}</p>
      : detail ? <section className="ca-profile-panel wallet-panel">
      <p>{tr('payBy', { date: new Intl.DateTimeFormat(i18n.language,{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kuwait'}).format(new Date(detail.payBy)) })}</p>
      <p className="wallet-balance"><bdi>{money(total)}</bdi></p>
      <form onSubmit={pay}>
        <PaymentCard name="approved-tender" disabled={busy}>
          {methodsStatus === 'loading' ? <p className="pm-note pm-loading" role="status">{t('customerBooking.onlinePayment.methodsLoading')}</p>
            : offeredMethods.length ? providerRows(offeredMethods, { name: 'approved-tender', value: onlineMethod, active: tender === 'gateway', t,
              onSelect: code => { setTender('gateway'); setOnlineMethod(code); } })
            : <PaymentRow name="approved-tender" id="gateway" checked={tender==='gateway'} onSelect={() => setTender('gateway')}
              logo={<IconLogo><CreditCard /></IconLogo>} label={t('customerBooking.onlinePayment.option')} detail={t('customerBooking.onlinePayment.methodsUnavailable')} />}
          {chooseAll && <PaymentRow name="approved-tender" id="wallet" checked={tender==='wallet'} onSelect={() => setTender('wallet')}
            logo={<IconLogo><Wallet /></IconLogo>} label={tr('walletOnly')} detail={t('customerBooking.onlinePayment.walletBalance', { amount: money(balance) })} />}
          {chooseSplit && <PaymentRow name="approved-tender" id="split" checked={tender==='split'}
            onSelect={() => { setTender('split'); setSplitAmount((Math.min(balance,total-1)/1000).toFixed(3)); }}
            logo={<IconLogo><Split /></IconLogo>} label={tr('splitChoice')} detail={t('customerBooking.onlinePayment.walletBalance', { amount: money(balance) })} />}
          {chooseSplit && tender==='split' && <div className="pm-split-detail">
            <label className="cb-field-label" htmlFor="approved-wallet-amount">{tr('walletAmount')}</label>
            <input className="cb-input" id="approved-wallet-amount" inputMode="decimal" maxLength={10} value={splitAmount} onChange={event => setSplitAmount(event.target.value)} />
            {validSplit && <p className="cb-helper">{tr('split',{wallet:money(splitFils),card:money(total-splitFils)})}</p>}
            {validSplit && <PaymentMethodPicker compact name="approved-split-method" methods={offeredMethods} value={onlineMethod} onChange={setOnlineMethod}
              disabled={busy} title={t('customerBooking.onlinePayment.remainderTitle', { amount: money(total-splitFils) })} />}
            {validSplit && methodsStatus === 'unavailable' && <p className="pm-note" role="status">{t('customerBooking.onlinePayment.methodsUnavailable')}</p>}
          </div>}
        </PaymentCard>
        <button className="cb-primary" type="submit" disabled={busy || tender==='split' && !validSplit || cardPart && methodsStatus === 'loading'}>{tr('payNow')}</button>
      </form>
    </section> : !error && <p role="status">{tr('loading')}</p>}
  </main></div>;
}

export default function WalletBookingPayment() {
  const { customer,loading } = useCustomerAuth();
  const location = useLocation();
  const booking = new URLSearchParams(location.search).get('booking') || '';
  if (loading) return null;
  if (!customer) return <Navigate to="/customer/sign-in" replace />;
  return /^[0-9a-f-]{36}$/i.test(booking) ? <PayApproved id={booking} key={customer.id+booking} /> : <Navigate to="/customer/account" replace />;
}
