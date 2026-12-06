import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Loader2 } from 'lucide-react';
import { useCustomerAuth } from '../../context/CustomerAuthContext';
import { customerBookingService } from '../../services/customerBooking.service';
import { bookingEntryDraft, hasBookingSelection } from '../../utils/bookingEntry';
import { readBookingDraft, readBookingReturnDraft, saveBookingDraft, saveBookingReceipt, forgetBookingReturn } from '../../utils/customerBookingDraft';
import ReplaceBookingDialog from './ReplaceBookingDialog';

export default function BookingEntry({ target }) {
  const { t, i18n } = useTranslation();
  const { loading: authLoading } = useCustomerAuth();
  const navigate = useNavigate();
  const tr = key => t(`bookingEntry.${key}`);
  const [error, setError] = useState(target.invalid ? 'unavailable' : '');
  const [resolved, setResolved] = useState(null);
  const [retry, setRetry] = useState(0);
  const enter = entry => {
    const draft = bookingEntryDraft(entry);
    // This is the only point where the previous journey is replaced, after
    // validation and explicit consent when another draft is in progress.
    forgetBookingReturn(); saveBookingReceipt(null); saveBookingDraft(draft);
    navigate('/book', { replace: true, state: { bookingDraft: draft } });
  };
  useEffect(() => {
    if (authLoading || target.invalid) return;
    let current = true; setError('');
    customerBookingService.entry(target).then(entry => {
      bookingEntryDraft(entry);
      if (!current) return;
      if (hasBookingSelection(readBookingReturnDraft() || readBookingDraft())) setResolved(entry);
      else enter(entry);
    }).catch(failure => { if (current) setError(failure.message === 'INVALID_SELECTION' ? 'unavailable' : 'error'); });
    return () => { current = false; };
  }, [target.kind, target.targetId, target.invalid, authLoading, retry]);
  const keep = () => navigate('/book', { replace: true });
  return <div className="customer-booking cb-air bs-page" dir={i18n.language.startsWith('ar') ? 'rtl' : 'ltr'}><main className="bs-main">
    {error ? <section className="bs-state"><h1>{tr(error === 'unavailable' ? 'unavailableTitle' : 'errorTitle')}</h1><p role="alert">{tr(error)}</p>
      <button className="cb-secondary" type="button" onClick={keep}>{tr('back')}</button>{error === 'error' && <button className="cb-secondary" type="button" onClick={() => setRetry(value => value + 1)}>{t('customerBooking.retry')}</button>}</section>
      : <p className="cb-loading" role="status"><Loader2 className="cb-spinner" size={24} aria-hidden="true" />{t('customerBooking.loading')}</p>}
    <ReplaceBookingDialog id="booking-entry" open={Boolean(resolved)} onKeep={keep} onReplace={() => enter(resolved)} />
  </main></div>;
}
