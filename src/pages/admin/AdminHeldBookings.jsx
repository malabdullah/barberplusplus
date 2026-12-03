import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { adminHolds } from '../../services/bWallet.service';

// Approved bookings waiting for online payment. An Admin or Super Admin can
// free a slot early with a reason; the server refuses while a payment may
// still be coming through and records every use.
export default function AdminHeldBookings() {
  const { t, i18n } = useTranslation();
  const tr = (key, data) => t(`bWallet.holds.${key}`, data);
  const arabic = i18n.language?.startsWith('ar');
  const when = value => value ? new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kuwait' }).format(new Date(value)) : '';
  const appointment = row => `${new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(`${row.date}T00:00:00Z`))} ${String(row.time).slice(0, 5)}`;
  const [list, setList] = useState(null);
  const [choice, setChoice] = useState(null);
  const [reason, setReason] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const request = useRef(null);

  const load = useCallback(async () => {
    try { setList(await adminHolds('list')); }
    catch (failure) { setError(failure.message); }
  }, []);
  useEffect(() => { load(); }, [load]);

  async function release(event) {
    event.preventDefault();
    if (busy || !choice) return;
    const input = JSON.stringify([choice, reason.trim()]);
    if (request.current?.input !== input) request.current = { input, id: crypto.randomUUID() };
    setBusy(true); setError(''); setMessage('');
    try {
      const result = await adminHolds('release', { bookingId: choice, reason: reason.trim(), requestId: request.current.id });
      // A refusal is recorded on the server and returned as a reply.
      if (result?.released !== true) throw new Error(result?.error || 'WALLET_UNAVAILABLE');
      request.current = null; setChoice(null); setReason(''); setMessage('released');
      await load();
    } catch (failure) {
      setError(failure.message);
      if (failure.message === 'WALLET_PAYMENT_UNRESOLVED' || failure.message === 'WALLET_PAYMENT_WINDOW_CLOSED') {
        request.current = null; await load();
      }
    } finally { setBusy(false); }
  }

  return <section className="card wallet-admin-panel"><h2>{tr('title')}</h2>
    <p className="cb-helper">{tr('intro')}</p>
    {message && <p role="status">{tr(message)}</p>}
    {error && <p role="alert">{tr(`errors.${error}`, { defaultValue: t(`bWallet.errors.${error}`, { defaultValue: t('bWallet.errors.WALLET_UNAVAILABLE') }) })}</p>}
    {list?.paused && <p role="status">{tr('paused')}</p>}
    {list && (list.bookings.length ? <ul className="wallet-transactions">{list.bookings.map(row => <li key={row.id}>
      <div>
        <strong>{arabic && row.shopAr ? row.shopAr : row.shop}</strong>
        <span> · {tr('appointment', { when: appointment(row) })}</span>
        <span> · {tr(row.held ? 'heldSince' : 'payBy', { when: when(row.payBy) })}</span>
        {row.checkingPayment && <p className="cb-helper">{tr('checking')}</p>}
      </div>
      {!row.checkingPayment && (choice === row.id
        ? <form className="wallet-form" onSubmit={release}>
          <div><label className="form-label" htmlFor={`hold-reason-${row.id}`}>{t('bWallet.reason')}</label>
            <input className="form-input" id={`hold-reason-${row.id}`} value={reason} minLength={3} maxLength={240} onChange={event => setReason(event.target.value)} required /></div>
          <p className="cb-helper">{tr('confirmText')}</p>
          <button className="btn btn-primary" type="submit" disabled={busy}>{tr('confirm')}</button>{' '}
          <button className="btn btn-secondary" type="button" disabled={busy} onClick={() => { setChoice(null); setReason(''); }}>{t('common.cancel')}</button>
        </form>
        : <button className="btn btn-secondary" type="button" disabled={busy} onClick={() => { setChoice(row.id); setReason(''); setError(''); setMessage(''); }}>{tr('release')}</button>)}
    </li>)}</ul> : <p>{tr('empty')}</p>)}
    {list?.more && <p className="cb-helper">{tr('more')}</p>}
  </section>;
}
