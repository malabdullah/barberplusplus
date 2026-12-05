import React, { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import './BookingShare.css';

// The one "keep or replace" choice used whenever a new journey would overwrite
// a booking in progress. Closing the dialog keeps the current booking.
export default function ReplaceBookingDialog({ open, onKeep, onReplace, id = 'replace-booking' }) {
  const { t } = useTranslation();
  const dialog = useRef(null);
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open && !element.open) element.showModal();
    else if (!open && element.open) element.close?.();
  }, [open]);
  return <dialog ref={dialog} className="bs-entry-dialog" aria-labelledby={`${id}-title`} aria-describedby={`${id}-message`} onCancel={event => { event.preventDefault(); onKeep(); }}>
    <h2 id={`${id}-title`}>{t('bookingEntry.replaceTitle')}</h2><p id={`${id}-message`}>{t('bookingEntry.replaceMessage')}</p>
    <div className="bs-entry-actions"><button className="cb-secondary" type="button" autoFocus onClick={onKeep}>{t('bookingEntry.keep')}</button><button className="cb-primary" type="button" onClick={onReplace}>{t('bookingEntry.replace')}</button></div>
  </dialog>;
}
