import BookingCompletionPayment from '../../components/BookingPolicy/BookingCompletionPayment';
import BookingContact from '../../components/BookingContact';
import { useNotificationBooking } from '../../hooks/useNotificationBooking';
import React, { useState, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Calendar,
  Plus,
  ChevronLeft,
  ChevronRight,
  Clock,
  User,
  Scissors,
  X,
  Check,
  AlertCircle,
  Coffee,
  Umbrella,
  XCircle,
  UserCog,
  Shield,
  Bot,
} from 'lucide-react';
import {
  format,
  startOfWeek,
  addDays,
  addWeeks,
  subWeeks,
  isToday,
  getDay,
  isWithinInterval,
  parseISO,
} from 'date-fns';
import { ar, enUS } from 'date-fns/locale';
import { useApp } from '../../context/AppContext';
import Modal from '../../components/UI/Modal';
import StaffCancelBookingDialog from '../../components/BookingPolicy/StaffCancelBookingDialog';
import BookingForm from '../../components/Forms/BookingForm';
import ModifyServicesSection from '../../components/Bookings/ModifyServicesSection';
import { BOOKING_STATUSES } from '../../constants/bookingStatuses';
import { appointmentDate } from '../../utils/customerRebooking';
import { getAddedByConfig } from '../../constants/addedByTypes';
import './MyBookings.css';
import BookingPersonName from '../../components/Bookings/BookingPersonName';

// Icon mapping for actor types
const ADDED_BY_ICONS = {
  manager: UserCog,
  barber: Scissors,
  whatsapp_agent: UserCog,
  admin: Shield,
  system: Bot,
  customer: User,
};

// Day index to key mapping (0=Sunday in JS Date.getDay())
const DAY_INDEX_TO_KEY = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

// Unavailability block component for time-offs, vacations, and days-off
function UnavailabilityBlock({ block }) {
  const configs = {
    'day-off': {
      icon: XCircle,
      className: 'unavailable-block day-off',
      showTime: false,
    },
    'vacation': {
      icon: Umbrella,
      className: 'unavailable-block vacation',
      showTime: false,
    },
    'time-off-recurring': {
      icon: Coffee,
      className: 'unavailable-block time-off recurring',
      showTime: true,
    },
    'time-off-one-time': {
      icon: Clock,
      className: 'unavailable-block time-off one-time',
      showTime: true,
    },
  };

  const config = configs[block.type];
  const Icon = config.icon;

  return (
    <div className={config.className}>
      {config.showTime && (
        <span className="unavailable-block-time">
          {block.start} - {block.end}
        </span>
      )}
      <div className="unavailable-block-content">
        <Icon size={12} strokeWidth={2} />
        <span className="unavailable-block-label">
          {block.label || block.reason || block.type.replace(/-/g, ' ')}
        </span>
      </div>
    </div>
  );
}

function BookingCard({ booking, onEdit }) {
  const { t } = useTranslation();
  const statusConfig = {
    confirmed: { color: 'success', label: 'Confirmed' },
    pending: { color: 'warning', label: 'Pending' },
    completed: { color: 'muted', label: 'Completed' },
    cancelled: { color: 'error', label: 'Cancelled' },
    'no-show': { color: 'error', label: 'No Show' },
  };

  const status = booking.onlinePaymentState === 'awaiting_payment' && booking.status==='pending'
    ? { color:'warning', label:t('bWallet.awaitingPayment') } : statusConfig[booking.status] || statusConfig.pending;

  return (
    <div className={`booking-card status-${status.color}`} onClick={() => onEdit(booking)}>
      <div className="booking-card-time">{booking.time}</div>
      <div className="booking-card-content">
        <div className="booking-card-customer"><BookingPersonName booking={booking} /></div>
        <div className="booking-card-service">{booking.serviceName}</div>
      </div>
      <div className={`booking-card-status ${status.color}`}>{status.label}</div>
    </div>
  );
}

// Calculate end time from start time and duration
const calculateEndTime = (startTime, durationMinutes) => {
  const [hours, minutes] = startTime.split(':').map(Number);
  const totalMinutes = hours * 60 + minutes + durationMinutes;
  const endHours = Math.floor(totalMinutes / 60) % 24;
  const endMinutes = totalMinutes % 60;
  return `${String(endHours).padStart(2, '0')}:${String(endMinutes).padStart(2, '0')}`;
};

function BookingDetails({ booking, onClose, onStatusChange, services, barberData, existingBookings, onModifyServices }) {
  const { t, i18n } = useTranslation();
  const dateLocale = i18n.language === 'ar' ? ar : enUS;
  const awaitingPayment = booking.status === 'pending' && booking.onlinePaymentState === 'awaiting_payment';
  const needsApproval = booking.status === 'pending' && booking.onlinePaymentState === 'pending_approval';
  const waitingForCheckout = needsApproval || awaitingPayment;
  return (
    <div className="booking-details">
      <div className="booking-details-header">
        <div className={`booking-status-badge ${booking.status}`}>
          {awaitingPayment ? t('bWallet.awaitingPayment') : needsApproval ? t('bWallet.pendingApproval') : booking.status.replace('-', ' ')}
        </div>
        <button className="booking-close-btn" onClick={onClose}>
          <X size={20} />
        </button>
      </div>

      <div className="booking-details-section">
        <div className="booking-detail-row">
          <User size={18} strokeWidth={1.5} />
          <div>
            <span className="detail-label">Customer</span>
            <span className="detail-value"><BookingPersonName booking={booking} /></span>
          </div>
        </div>
        <BookingContact booking={booking} />
      </div>

      <div className="booking-details-section">
        {booking.packageSnapshot && <div className="booking-detail-row"><Scissors size={18} strokeWidth={1.5} /><div><span className="detail-label">{t('packages.package')}</span><span className="detail-value">{i18n.language.startsWith('ar') && booking.packageSnapshot.name_ar || booking.packageSnapshot.name}</span></div></div>}
        <div className="booking-detail-row">
          <Scissors size={18} strokeWidth={1.5} />
          <div>
            <span className="detail-label">Service</span>
            <span className="detail-value">{booking.serviceName}</span>
          </div>
        </div>
        <div className="booking-detail-row">
          <Calendar size={18} strokeWidth={1.5} />
          <div>
            <span className="detail-label">Date</span>
            <span className="detail-value">
              {format(new Date(booking.date), 'EEEE, MMMM d, yyyy')}
            </span>
          </div>
        </div>
        <div className="booking-detail-row">
          <Clock size={18} strokeWidth={1.5} />
          <div>
            <span className="detail-label">Time</span>
            <span className="detail-value">
              {booking.time?.substring(0, 5)} - {calculateEndTime(booking.time, booking.duration)} ({booking.duration} {t('common.min')})
            </span>
          </div>
        </div>
      </div>

      <div className="booking-details-price">
        <span>{t('bookings.total')}</span>
        <span className="price">{booking.price} {t('common.currency')}</span>
      </div>

      {!waitingForCheckout && booking.onlinePaymentState !== 'paid' && <ModifyServicesSection
        booking={booking}
        services={services}
        barberData={barberData}
        existingBookings={existingBookings}
        onSave={onModifyServices}
      />}

      {booking.notes && (
        <div className="booking-details-notes">
          <AlertCircle size={14} />
          <span>{booking.notes}</span>
        </div>
      )}

      {/* Added By / Modified By Section */}
      {(booking.addedByType || booking.createdAt) && (
        <div className="booking-details-section booking-audit-section">
          {(booking.addedByType || booking.createdAt) && (
            <div className="booking-detail-row">
              {React.createElement(ADDED_BY_ICONS[booking.addedByType] || Bot, {
                size: 18,
                strokeWidth: 1.5,
              })}
              <div>
                <span className="detail-label">{t('bookings.addedBy.label')}</span>
                <span className="detail-value">
                  {booking.addedByType ? t(getAddedByConfig(booking.addedByType).labelKey) : '—'}
                  {booking.createdAt && (
                    <span className="detail-timestamp">
                      {t('bookings.addedBy.at')} {format(new Date(booking.createdAt), 'MMM d, yyyy h:mm a', { locale: dateLocale })}
                    </span>
                  )}
                </span>
              </div>
            </div>
          )}
          {(booking.modifiedByType || (booking.updatedAt && booking.updatedAt !== booking.createdAt)) && (
            <div className="booking-detail-row">
              {React.createElement(ADDED_BY_ICONS[booking.modifiedByType] || Bot, {
                size: 18,
                strokeWidth: 1.5,
              })}
              <div>
                <span className="detail-label">{t('bookings.modifiedBy.label')}</span>
                <span className="detail-value">
                  {booking.modifiedByType ? t(getAddedByConfig(booking.modifiedByType).labelKey) : '—'}
                  {booking.updatedAt && (
                    <span className="detail-timestamp">
                      {t('bookings.modifiedBy.at')} {format(new Date(booking.updatedAt), 'MMM d, yyyy h:mm a', { locale: dateLocale })}
                    </span>
                  )}
                </span>
              </div>
            </div>
          )}
        </div>
      )}

      <BookingCompletionPayment booking={booking} />
      <div className="booking-status-change">
        <span className="status-change-label">{t('bookings.changeStatus')}</span>
        <select
          className="status-change-select"
          value={booking.status?.replace('_', '-')}
          onChange={(e) => onStatusChange(booking.id, e.target.value)}
        >
          {BOOKING_STATUSES.filter(status => !waitingForCheckout || ['pending', 'cancelled'].includes(status) || (needsApproval && status === 'confirmed')).map(status => (
            <option key={status} value={status}
              disabled={status === 'no-show' && booking.status !== 'no_show' && appointmentDate(booking).getTime() > Date.now()}>
              {t(awaitingPayment && status === 'pending' ? 'bWallet.awaitingPayment'
                : needsApproval && status === 'confirmed' ? 'bWallet.approveForPayment'
                  : `bookings.status.${status === 'no-show' ? 'noShow' : status}`)}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}

export default function MyBookings() {
  const { t } = useTranslation();
  const {
    currentBarber,
    barberBookings,
    barberServices,
    barberBranch,
    addBooking,
    updateBooking,
    cancelBooking,
    changeBookingServices,
  } = useApp();

  const [currentWeek, setCurrentWeek] = useState(new Date());
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingBooking, setEditingBooking] = useState(null);
  const [selectedBooking, setSelectedBooking] = useState(null);
  const [cancellingBooking, setCancellingBooking] = useState(null);
  const [statusError, setStatusError] = useState('');

  const weekStart = startOfWeek(currentWeek, { weekStartsOn: 1 });
  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));

  const bookingsByDate = useMemo(() => {
    const map = {};
    barberBookings.forEach((booking) => {
      if (!map[booking.date]) map[booking.date] = [];
      map[booking.date].push(booking);
    });
    Object.keys(map).forEach((date) => {
      map[date].sort((a, b) => a.time.localeCompare(b.time));
    });
    return map;
  }, [barberBookings]);

  // Enrich bookings with resolved service names
  const enrichedBookingsByDate = useMemo(() => {
    const servicesMap = new Map(barberServices.map(s => [s.id, s]));
    const enriched = {};

    Object.entries(bookingsByDate).forEach(([date, bookings]) => {
      enriched[date] = bookings.map(booking => {
        const services = (booking.serviceIds || [])
          .map(id => servicesMap.get(id))
          .filter(Boolean);

        return {
          ...booking,
          serviceName: services.map(s => s.name).join(', ') || 'No service',
          duration: booking.duration || services.reduce((sum, s) => sum + s.duration, 0),
          price: booking.price || services.reduce((sum, s) => sum + s.price, 0),
        };
      });
    });

    return enriched;
  }, [bookingsByDate, barberServices]);

  const notificationBookingUnavailable = useNotificationBooking(barberServices, setSelectedBooking, setCurrentWeek);

  // Compute unavailability blocks for each day in the visible week
  const unavailabilityByDate = useMemo(() => {
    if (!currentBarber) return {};

    const { availability, timeOffs = [], vacations = [] } = currentBarber;
    const map = {};

    weekDays.forEach((day) => {
      const dateStr = format(day, 'yyyy-MM-dd');
      const dayKey = DAY_INDEX_TO_KEY[getDay(day)];
      const blocks = [];

      // 1. Check if it's a day off from weekly schedule
      const daySchedule = availability?.[dayKey];
      const isEnabled = daySchedule?.enabled ?? daySchedule?.available;
      if (availability && daySchedule && !isEnabled) {
        blocks.push({
          type: 'day-off',
          fullDay: true,
          label: 'Day Off',
        });
      }

      // 2. Check if date falls within any vacation period
      vacations.forEach((vacation) => {
        const startDate = parseISO(vacation.startDate);
        const endDate = parseISO(vacation.endDate);
        if (isWithinInterval(day, { start: startDate, end: endDate })) {
          blocks.push({
            type: 'vacation',
            fullDay: true,
            label: 'Vacation',
            reason: vacation.reason,
            id: vacation.id,
          });
        }
      });

      // Only add partial blocks if no full-day block exists
      const hasFullDayBlock = blocks.some((b) => b.fullDay);

      if (!hasFullDayBlock) {
        // 3. Check for one-time time-offs on this date
        timeOffs
          .filter((t) => t.type === 'one-time' && t.date === dateStr)
          .forEach((timeOff) => {
            blocks.push({
              type: 'time-off-one-time',
              fullDay: false,
              start: timeOff.start,
              end: timeOff.end,
              reason: timeOff.reason,
              id: timeOff.id,
            });
          });

        // 4. Check for recurring time-offs on this day of week
        timeOffs
          .filter((t) => t.type === 'recurring' && t.day === dayKey)
          .forEach((timeOff) => {
            blocks.push({
              type: 'time-off-recurring',
              fullDay: false,
              start: timeOff.start,
              end: timeOff.end,
              reason: timeOff.reason,
              id: timeOff.id,
            });
          });
      }

      if (blocks.length > 0) {
        map[dateStr] = blocks;
      }
    });

    return map;
  }, [currentBarber, weekDays]);

  const navigateWeek = (direction) => {
    setCurrentWeek((prev) =>
      direction === 'next' ? addWeeks(prev, 1) : subWeeks(prev, 1)
    );
  };

  const goToToday = () => {
    setCurrentWeek(new Date());
  };

  const handleAdd = () => {
    setEditingBooking(null);
    setIsFormOpen(true);
  };

  const handleEdit = (booking) => {
    setSelectedBooking(booking);
  };

  const handleFormSubmit = (data) => {
    if (editingBooking) {
      updateBooking(editingBooking.id, data);
    } else {
      addBooking(data);
    }
    setIsFormOpen(false);
    setEditingBooking(null);
  };

  const handleComplete = (booking) => {
    updateBooking(booking.id, { status: 'completed' });
    setSelectedBooking(null);
  };



  if (!currentBarber) return null;

  return (
    <div className="bookings-page barber-bookings-page">
      {notificationBookingUnavailable && <p className="alert alert-info" role="status">{t('notifications.bookingUnavailable')}</p>}
      <div className="page-header animate-fade-in">
        <div className="page-header-content">
          <h2 className="page-title">{t('nav.myBookings')}</h2>
          <p className="page-description">
            {t('bookings.yourScheduleAt')} {barberBranch?.name}
          </p>
        </div>
        <button className="btn btn-primary" onClick={handleAdd}>
          <Plus size={18} strokeWidth={2} />
          {t('bookings.newBooking')}
        </button>
      </div>

      {/* Calendar Navigation */}
      <div className="calendar-nav animate-fade-in-up stagger-1">
        <div className="calendar-nav-left">
          <button className="btn btn-secondary" onClick={goToToday}>
            {t('bookings.today')}
          </button>
          <div className="calendar-nav-arrows">
            <button className="nav-arrow" onClick={() => navigateWeek('prev')} aria-label={t('bookings.previousWeek')}>
              <ChevronLeft size={20} strokeWidth={1.5} aria-hidden="true" />
            </button>
            <button className="nav-arrow" onClick={() => navigateWeek('next')} aria-label={t('bookings.nextWeek')}>
              <ChevronRight size={20} strokeWidth={1.5} aria-hidden="true" />
            </button>
          </div>
          <input
            type="date"
            className="calendar-date-picker form-input"
            aria-label={t('common.date')}
            value={format(currentWeek, 'yyyy-MM-dd')}
            onChange={(e) => e.target.value && setCurrentWeek(new Date(e.target.value))}
            onClick={(e) => e.currentTarget.showPicker?.()}
          />
          <h3 className="calendar-period">
            {format(weekStart, 'MMMM d')} - {format(addDays(weekStart, 6), 'MMMM d, yyyy')}
          </h3>
        </div>
      </div>

      {/* Calendar Grid */}
      <div className="calendar-grid animate-fade-in-up stagger-2">
        {/* Header */}
        <div className="calendar-header">
          {weekDays.map((day) => (
            <div
              key={day.toISOString()}
              className={`calendar-header-cell ${isToday(day) ? 'today' : ''}`}
            >
              <span className="calendar-day-name">{format(day, 'EEE')}</span>
              <span className="calendar-day-number">{format(day, 'd')}</span>
            </div>
          ))}
        </div>

        {/* Body */}
        <div className="calendar-body">
          {weekDays.map((day) => {
            const dateStr = format(day, 'yyyy-MM-dd');
            const dayBookings = enrichedBookingsByDate[dateStr] || [];
            const unavailableBlocks = unavailabilityByDate[dateStr] || [];

            // Separate full-day blocks from partial blocks
            const fullDayBlocks = unavailableBlocks.filter((b) => b.fullDay);
            const partialBlocks = unavailableBlocks.filter((b) => !b.fullDay);

            // Merge partial time-off blocks with bookings, sorted by time
            const allItems = [
              ...partialBlocks.map((b) => ({ ...b, isBlock: true, time: b.start })),
              ...dayBookings.map((b) => ({ ...b, isBlock: false })),
            ].sort((a, b) => a.time.localeCompare(b.time));

            const hasFullDayOff = fullDayBlocks.length > 0;

            return (
              <div
                key={day.toISOString()}
                data-date={format(day, 'EEEE, MMM d')}
                className={`calendar-day ${isToday(day) ? 'today' : ''} ${hasFullDayOff ? 'unavailable' : ''}`}
              >
                {/* Full-day blocks at top */}
                {fullDayBlocks.length > 0 && (
                  <div className="calendar-day-unavailable">
                    {fullDayBlocks.map((block, idx) => (
                      <UnavailabilityBlock key={block.id || idx} block={block} />
                    ))}
                  </div>
                )}

                {/* Bookings and partial time-offs */}
                {!hasFullDayOff && allItems.length > 0 ? (
                  <div className="calendar-day-bookings">
                    {allItems.map((item, idx) =>
                      item.isBlock ? (
                        <UnavailabilityBlock key={item.id || `block-${idx}`} block={item} />
                      ) : (
                        <BookingCard key={item.id} booking={item} onEdit={handleEdit} />
                      )
                    )}
                  </div>
                ) : !hasFullDayOff ? (
                  <div className="calendar-day-empty">
                    <span>{t('bookings.noBookings')}</span>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>

      {/* Legend */}
      <div className="calendar-legend animate-fade-in-up stagger-3">
        <div className="legend-item">
          <span className="legend-dot success"></span>
          <span>{t('bookings.statusConfirmed')}</span>
        </div>
        <div className="legend-item">
          <span className="legend-dot warning"></span>
          <span>{t('bookings.statusPending')}</span>
        </div>
        <div className="legend-item">
          <span className="legend-dot muted"></span>
          <span>{t('bookings.statusCompleted')}</span>
        </div>
        <div className="legend-item">
          <span className="legend-dot error"></span>
          <span>{t('bookings.statusCancelled')}</span>
        </div>
        <div className="legend-item">
          <span className="legend-dot vacation"></span>
          <span>{t('availability.vacation')}</span>
        </div>
        <div className="legend-item">
          <span className="legend-dot time-off"></span>
          <span>{t('availability.timeOff')}</span>
        </div>
        <div className="legend-item">
          <span className="legend-dot day-off"></span>
          <span>{t('availability.dayOff')}</span>
        </div>
      </div>

      {/* Booking Form Modal */}
      <Modal
        isOpen={isFormOpen}
        onClose={() => { setIsFormOpen(false); setEditingBooking(null); }}
        title={editingBooking ? t('bookings.editBooking') : t('bookings.newBooking')}
        size="large"
      >
        <BookingForm
          booking={editingBooking}
          services={barberServices}
          currentBarber={currentBarber}
          existingBookings={barberBookings}
          onSubmit={handleFormSubmit}
          onCancel={() => { setIsFormOpen(false); setEditingBooking(null); }}
        />
      </Modal>

      {statusError && <p className="error-banner" role="alert">{statusError}</p>}

      {/* Booking Details Sidebar */}
      {selectedBooking && (
        <div className="booking-sidebar-overlay" onClick={() => setSelectedBooking(null)}>
          <div className="booking-sidebar animate-slide-in" onClick={(e) => e.stopPropagation()}>
            <BookingDetails
              booking={selectedBooking}
              onClose={() => setSelectedBooking(null)}
              onStatusChange={async (id, status) => {
                setStatusError('');
                if (status === 'cancelled') {
                  setCancellingBooking(selectedBooking); setSelectedBooking(null); return;
                }
                try {
                  await updateBooking(id, { status });
                } catch (error) {
                  setStatusError(t(error.message === 'BOOKING_NO_SHOW_BEFORE_START'
                    ? 'bookings.noShowBeforeStart' : 'common.error'));
                }
                setSelectedBooking(null);
              }}
              services={barberServices}
              barberData={currentBarber}
              existingBookings={barberBookings}
              onModifyServices={async (bookingId, newServiceIds) => {
                const updated = await changeBookingServices(bookingId, newServiceIds);
                if (updated) {
                  const serviceNames = (updated.serviceIds || [])
                    .map(id => barberServices.find(s => s.id === id)?.name)
                    .filter(Boolean)
                    .join(', ');
                  setSelectedBooking({
                    ...updated,
                    serviceName: serviceNames || 'No service',
                  });
                }
              }}
            />
          </div>
        </div>
      )}

      {cancellingBooking && <StaffCancelBookingDialog booking={cancellingBooking}
        onClose={() => setCancellingBooking(null)} onConfirm={(booking, reason) => cancelBooking(booking.id, reason)} />}
    </div>
  );
}
