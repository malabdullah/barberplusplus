/**
 * Constants for booking actor types (who added/modified a booking)
 */

export const ADDED_BY_TYPES = {
  MANAGER: 'manager',
  BARBER: 'barber',
  // Legacy stored value that database routines record for ordinary Admin accounts.
  STORED_ADMIN: 'whatsapp_agent',
  ADMIN: 'admin',
  SYSTEM: 'system',
  CUSTOMER: 'customer',
};

/**
 * Configuration for each actor type including i18n keys and icons
 */
export const ADDED_BY_CONFIG = {
  manager: {
    labelKey: 'bookings.addedBy.manager',
    icon: 'UserCog',
  },
  barber: {
    labelKey: 'bookings.addedBy.barber',
    icon: 'Scissors',
  },
  whatsapp_agent: {
    labelKey: 'bookings.addedBy.admin',
    icon: 'UserCog',
  },
  admin: {
    labelKey: 'bookings.addedBy.admin',
    icon: 'Shield',
  },
  customer: { labelKey: 'bookings.addedBy.customer', icon: 'User' },
  system: {
    labelKey: 'bookings.addedBy.system',
    icon: 'Bot',
  },
};

/**
 * Get config for an actor type, with fallback to system
 * @param {string} type - The actor type
 * @returns {object} Configuration object with labelKey and icon
 */
export const getAddedByConfig = (type) =>
  ADDED_BY_CONFIG[type] || ADDED_BY_CONFIG.system;
