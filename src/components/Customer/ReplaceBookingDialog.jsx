import React, { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import './BookingShare.css';

// The one "keep or replace" choice used whenever a new journey would overwrite
// a booking in progress. Dismissing the dialog (Escape, back gesture or any
// other native close) never replaces the current booking: it calls onDismiss,
// which defaults to onKeep.
export default function ReplaceBookingDialog({ open, onKeep, onReplace, onDismiss = onKeep, id = 'replace-booking' }) {
  const { t } = useTranslation();
  const dialog = useRef(null);
  const wanted = useRef(open); wanted.current = open;
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open && !element.open) element.showModal();
    else if (!open && element.open) element.close?.();
  }, [open]);
  // Some native closes (Escape without a recent user action, Android back)
  // skip the cancellable cancel event. Report them so the owner resets its state.
  const closed = () => { if (wanted.current) onDismiss(); };
  return <dialog ref={dialog} className="bs-entry-dialog" aria-labelledby={`${id}-title`} aria-describedby={`${id}-message`} onCancel={event => { event.preventDefault(); onDismiss(); }} onClose={closed}>
    <h2 id={`${id}-title`}>{t('bookingEntry.replaceTitle')}</h2><p id={`${id}-message`}>{t('bookingEntry.replaceMessage')}</p>
    <div className="bs-entry-actions"><button className="cb-secondary" type="button" autoFocus onClick={onKeep}>{t('bookingEntry.keep')}</button><button className="cb-primary" type="button" onClick={onReplace}>{t('bookingEntry.replace')}</button></div>
  </dialog>;
}
