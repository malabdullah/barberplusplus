import React from 'react';
import { useTranslation } from 'react-i18next';
import { Users } from 'lucide-react';
import './BookingPersonName.css';

// Shows who an appointment is for. In a group booking each person has their
// own appointment: the person's name leads and the booker is named beside it.
export function bookingPersonName(booking) {
  return booking?.personName || booking?.customerName || '';
}

export default function BookingPersonName({ booking, fallback = '' }) {
  const { t } = useTranslation();
  const name = bookingPersonName(booking) || fallback;
  if (!booking?.groupId) return <>{name}</>;
  return <span className="booking-person">
    <span className="booking-person-name" dir="auto">{name}</span>
    <span className="booking-person-group"><Users size={12} aria-hidden="true" />{booking.personName && booking.customerName
      ? t('groupBooking.staffTag', { name: booking.customerName }) : t('groupBooking.staffTagSelf')}</span>
  </span>;
}
