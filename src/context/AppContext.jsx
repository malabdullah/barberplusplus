import { withBarberDurations } from '../utils/serviceDurations';
import { isPlatformAdmin } from '../lib/platformRoles';
import { bookedPackageTotals } from '../utils/servicePackages';
import { setTerminologyRole } from '../utils/customerTerminology';
import React, { createContext, useContext, useState, useCallback, useEffect, useMemo, useRef } from 'react';
import {
  authService,
  branchesService,
  barbersService,
  servicesService,
  bookingsService,
  storageService,
  loggingService,
  notificationsService,
  notificationPreferencesService,
} from '../services';
import { supabase } from '../lib/supabase';
import { checkBookingConflicts, checkExtensionConflicts } from '../utils/bookingConflicts';
import { validateUserRole } from '../utils/security';
import logger from '../utils/logger';
import i18n from '../i18n';
import { BARBER_DEFAULT_SCHEDULE } from '../constants/time';
import { resolveTheme } from '../utils/theme';
import { getLogSessionId } from '../utils/sessionLogId';
import CompleteBookingDialog from '../components/BookingPolicy/CompleteBookingDialog';
import { walletTestEnvironment } from '../lib/runtimeConfig';

const AppContext = createContext(null);

export function AppProvider({ children }) {
  const [completionRequest, setCompletionRequest] = useState(null);
  const completionRef = useRef(null);
  const [user, setUser] = useState(null);
  const [userRole, setUserRole] = useState(null);
  const closeCompletion = useCallback(() => {
    completionRef.current?.resolve(null);
    completionRef.current = null;
    setCompletionRequest(null);
  }, []);
  useEffect(() => { closeCompletion(); }, [user?.id, closeCompletion]);
  useEffect(() => { setTerminologyRole(userRole); i18n.emit('languageChanged', i18n.language); }, [userRole]);
  const [branches, setBranches] = useState([]);
  const [barbers, setBarbers] = useState([]);
  const [services, setServices] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [selectedBranchId, setSelectedBranchId] = useState(null);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [adminVerified, setAdminVerified] = useState(false);
  const [staffMfaRequired, setStaffMfaRequired] = useState(false);

  const updateAdminAssurance = useCallback(session => {
    let aal;
    try {
      const claims = session?.access_token.split('.')[1];
      if (claims) aal = JSON.parse(atob(claims.replace(/-/g, '+').replace(/_/g, '/'))).aal;
    } catch {
      // Unreadable claims leave the admin route locked.
    }
    setAdminVerified(aal === 'aal2');
    setStaffMfaRequired(['admin', 'agent'].includes(session?.user?.app_metadata?.role) || Boolean(session?.user?.factors?.some(factor => factor.status === 'verified')));
  }, []);
  const hasStaffAccess = isAuthenticated && (!staffMfaRequired || adminVerified);
  const [loading, setLoading] = useState(true);
  const [barberProfile, setBarberProfile] = useState(null);
  const [barberProfileLoading, setBarberProfileLoading] = useState(false);
  const [barberProfileError, setBarberProfileError] = useState(null);
  const [theme, setThemeState] = useState(() => {
    const saved = localStorage.getItem('barber-theme');
    return resolveTheme(saved);
  });
  const [language, setLanguageState] = useState(() => {
    const saved = localStorage.getItem('barber-language');
    return saved || 'en';
  });

  // Notification state
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notificationsLoading, setNotificationsLoading] = useState(false);
  const [notificationPreferences, setNotificationPreferences] = useState(null);
  const [toastNotification, setToastNotification] = useState(null);

  // SECURITY: Session expiration state for UI feedback
  const [sessionExpired, setSessionExpired] = useState(false);

  // Apply theme to DOM
  const applyTheme = useCallback((newTheme) => {
    document.documentElement.setAttribute('data-theme', resolveTheme(newTheme));
  }, []);

  // Save user settings to database
  const saveUserSettings = useCallback(async (settings) => {
    if (!user?.id) return;
    try {
      const { error } = await supabase
        .from('user_settings')
        .upsert({
          user_id: user.id,
          ...settings,
          updated_at: new Date().toISOString(),
        }, { onConflict: 'user_id' });
      if (error) logger.error('Error saving user settings:', error);
    } catch (err) {
      logger.error('Error saving user settings:', err);
    }
  }, [user?.id]);

  // Set theme with persistence
  const setTheme = useCallback((newTheme) => {
    const mode = resolveTheme(newTheme);
    setThemeState(mode);
    localStorage.setItem('barber-theme', mode);
    applyTheme(mode);
    saveUserSettings({ theme: mode });
  }, [applyTheme, saveUserSettings]);

  // Apply language direction (RTL/LTR)
  const applyLanguage = useCallback((lang) => {
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    document.documentElement.lang = lang;
    i18n.changeLanguage(lang);
  }, []);

  // Set language with persistence
  const setLanguage = useCallback((newLanguage) => {
    setLanguageState(newLanguage);
    localStorage.setItem('barber-language', newLanguage);
    applyLanguage(newLanguage);
    saveUserSettings({ language: newLanguage });
  }, [applyLanguage, saveUserSettings]);

  // Persist a concrete mode, including preferences saved before System was retired.
  useEffect(() => {
    applyTheme(theme);
    localStorage.setItem('barber-theme', theme);
  }, [theme, applyTheme]);

  // Apply language direction on mount
  useEffect(() => {
    applyLanguage(language);
  }, [language, applyLanguage]);

  // Load user settings from database when authenticated
  useEffect(() => {
    const loadUserSettings = async () => {
      if (!user?.id) return;

      try {
        const { data, error } = await supabase
          .from('user_settings')
          .select('theme, language')
          .eq('user_id', user.id)
          .maybeSingle();

        if (error) {
          logger.error('Error loading user settings:', error);
          return;
        }

        if (data) {
          // Apply database settings, update localStorage
          if (data.theme) {
            const mode = resolveTheme(data.theme);
            setThemeState(mode);
            localStorage.setItem('barber-theme', mode);
            applyTheme(mode);
          }
          if (data.language) {
            setLanguageState(data.language);
            localStorage.setItem('barber-language', data.language);
            applyLanguage(data.language);
          }
        }
      } catch (err) {
        logger.error('Error loading user settings:', err);
      }
    };

    loadUserSettings();
  }, [user?.id, applyTheme, applyLanguage]);

  // Initialize auth state on mount and listen for changes
  useEffect(() => {
    let subscription = null;

    const initAuth = async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        updateAdminAssurance(session);
        if (session?.user) {
          // SECURITY: Validate role instead of defaulting to 'manager'
          const roleValidation = validateUserRole(session.user.app_metadata?.role);
          if (roleValidation.valid) {
            setUser(session.user);
            setUserRole(roleValidation.role);
            setIsAuthenticated(true);
          } else if (session.user.app_metadata?.role === 'customer') {
            setUser(null);
            setUserRole(null);
            setIsAuthenticated(false);
          } else {
            // Invalid or missing role - reject authentication
            logger.error('Invalid user role:', roleValidation.error);
            await supabase.auth.signOut();
            setUser(null);
            setUserRole(null);
            setIsAuthenticated(false);
          }
        }
      } catch (error) {
        logger.error('Error getting session:', error);
      }
      setLoading(false);
    };

    initAuth();

    // Safely subscribe to auth changes
    try {
      const { data } = supabase.auth.onAuthStateChange((event, session) => {
        updateAdminAssurance(session);
        // SECURITY: Handle token refresh failure (session expiration)
        if (event === 'TOKEN_REFRESHED' && !session) {
          // Token refresh failed - session expired
          logger.warn('Session expired - token refresh failed');
          setSessionExpired(true);
          setUser(null);
          setUserRole(null);
          setIsAuthenticated(false);
          setToastNotification({
            id: 'session-expired',
            type: 'session_expired',
            title: 'Session Expired',
            message: 'Your session has expired. Please log in again.',
            priority: 'high',
            persistent: true,
          });
          return; // Exit early to prevent further processing
        }

        if (session?.user) {
          // SECURITY: Validate role instead of defaulting to 'manager'
          const roleValidation = validateUserRole(session.user.app_metadata?.role);
          if (roleValidation.valid) {
            setUser(session.user);
            setUserRole(roleValidation.role);
            setIsAuthenticated(true);
            setSessionExpired(false);
          } else if (session.user.app_metadata?.role === 'customer') {
            setUser(null);
            setUserRole(null);
            setIsAuthenticated(false);
          } else {
            // Invalid or missing role - reject authentication
            logger.error('Invalid user role:', roleValidation.error);
            setTimeout(() => { void supabase.auth.signOut({ scope: 'local' }); }, 0);
            setUser(null);
            setUserRole(null);
            setIsAuthenticated(false);
          }
        } else if (event === 'SIGNED_OUT') {
          setUser(null);
          setUserRole(null);
          setIsAuthenticated(false);
          // Only show expiration message if it was an unexpected signout
          if (!sessionExpired && isAuthenticated) {
            setSessionExpired(true);
            setToastNotification({
              id: 'session-expired',
              type: 'session_expired',
              title: 'Session Ended',
              message: 'You have been signed out.',
              priority: 'high',
              persistent: false,
            });
          }
        } else if (!session) {
          setUser(null);
          setUserRole(null);
          setIsAuthenticated(false);
        }
      });
      subscription = data?.subscription;
    } catch (error) {
      logger.error('Error setting up auth listener:', error);
    }

    return () => {
      if (subscription) subscription.unsubscribe();
    };
  }, [updateAdminAssurance]);

  // Get current branch (memoized)
  const selectedBranch = useMemo(() =>
    branches.find(b => b.id === selectedBranchId) || branches[0],
    [branches, selectedBranchId]
  );

  // Filter data by selected branch (memoized to prevent unnecessary re-renders)
  const branchBarbers = useMemo(() =>
    barbers.filter(b => b.branchId === selectedBranchId),
    [barbers, selectedBranchId]
  );
  const branchServices = useMemo(() =>
    services.filter(s => s.branchId === selectedBranchId),
    [services, selectedBranchId]
  );
  const branchBookings = useMemo(() =>
    bookings.filter(b => b.branchId === selectedBranchId),
    [bookings, selectedBranchId]
  );

  // Helper: get today's date in YYYY-MM-DD format
  const getToday = () => new Date().toISOString().split('T')[0];

  // Helper: get week start (Monday) in YYYY-MM-DD format
  const getWeekStart = () => {
    const now = new Date();
    const day = now.getDay();
    const diff = now.getDate() - day + (day === 0 ? -6 : 1);
    return new Date(now.getFullYear(), now.getMonth(), diff).toISOString().split('T')[0];
  };

  // Helper: get week end (Sunday) in YYYY-MM-DD format
  const getWeekEnd = () => {
    const now = new Date();
    const day = now.getDay();
    const diff = now.getDate() - day + (day === 0 ? 0 : 7);
    return new Date(now.getFullYear(), now.getMonth(), diff).toISOString().split('T')[0];
  };

  // Compute dashboard metrics client-side (avoids 4 DB queries on every booking change)
  const metrics = useMemo(() => {
    if (!selectedBranchId) {
      return {
        todayTotal: 0,
        todayCompleted: 0,
        todayUpcoming: 0,
        weekRevenue: 0,
        weekBookings: 0,
        totalBarbers: 0,
        totalServices: 0,
      };
    }

    const today = getToday();
    const weekStart = getWeekStart();
    const weekEnd = getWeekEnd();

    // Filter bookings by branch
    const branchBookingsData = bookings.filter(b => b.branchId === selectedBranchId);

    // Today's bookings
    const todayBookings = branchBookingsData.filter(b => b.date === today);

    // Week's bookings
    const weekBookings = branchBookingsData.filter(b =>
      b.date >= weekStart && b.date <= weekEnd
    );

    // Barber and service counts for this branch
    const branchBarberCount = barbers.filter(b => b.branchId === selectedBranchId).length;
    const branchServiceCount = services.filter(s => s.branchId === selectedBranchId).length;

    return {
      todayTotal: todayBookings.length,
      todayCompleted: todayBookings.filter(b => b.status === 'completed').length,
      todayUpcoming: todayBookings.filter(b => b.status === 'confirmed' || b.status === 'pending').length,
      weekRevenue: weekBookings
        .filter(b => b.status === 'completed')
        .reduce((sum, b) => sum + (b.price || 0), 0),
      weekBookings: weekBookings.length,
      totalBarbers: branchBarberCount,
      totalServices: branchServiceCount,
    };
  }, [bookings, barbers, services, selectedBranchId]);

  // Load initial data
  useEffect(() => {
    const loadData = async () => {
      setLoading(true);
      try {
        // Other roles use branchesService which has RLS policies
        const ownProfile = userRole === 'barber' ? await barbersService.getByUserId(user.id) : null;
        const branchesData = ownProfile
          ? [await branchesService.getById(ownProfile.branchId)].filter(Boolean)
          : await branchesService.getAll();

        const managedIds = ['manager', 'barber'].includes(userRole) ? branchesData.map(branch => branch.id) : null;
        setBranches(branchesData);
        const results = await Promise.allSettled([
          barbersService.getAll(managedIds).then(data => { setBarbers(data); }),
          servicesService.getAll(managedIds).then(data => { setServices(data); }),
          bookingsService.getAll(managedIds ? { branchIds: managedIds } : {}).then(data => { setBookings(data); }),
        ]);
        for (const result of results) if (result.status === 'rejected') logger.error('Workspace data request failed', result.reason);
        if (branchesData.length > 0) {
          setSelectedBranchId(branchesData[0].id);
        }
      } catch (error) {
        logger.error('Error loading data:', error);
      } finally {
        setLoading(false);
      }
    };

    // Wait for both authentication AND role to be determined before loading data
    if (hasStaffAccess && userRole && !isPlatformAdmin(userRole)) {
      loadData();
    }
  }, [hasStaffAccess, userRole]);

  // Load barber profile when user is a barber
  useEffect(() => {
    const loadBarberProfile = async () => {
      if (userRole === 'barber' && user?.id) {
        setBarberProfileLoading(true);
        setBarberProfileError(null);
        try {
          const profile = await barbersService.getByUserId(user.id);
          if (profile) {
            setBarberProfile(profile);
            setSelectedBranchId(profile.branchId);
          } else {
            // Profile not found in database
            setBarberProfileError('PROFILE_NOT_FOUND');
            logger.error('Barber profile not found for authenticated user');
          }
        } catch (error) {
          setBarberProfileError('LOAD_ERROR');
          logger.error('Error loading barber profile', error);
        } finally {
          setBarberProfileLoading(false);
        }
      } else {
        setBarberProfile(null);
        setBarberProfileLoading(false);
        setBarberProfileError(null);
      }
    };
    loadBarberProfile();
  }, [userRole, user]);

  // Set logging context when user/role/branch changes
  useEffect(() => {
    let current = true;
    const updateLoggingContext = async () => {
      if (user && userRole) {
        // SECURITY: Get session ID for audit trail
        let sessionId = null;
        try {
          const { data: { session } } = await supabase.auth.getSession();
          sessionId = getLogSessionId(session?.access_token);
        } catch {
          // Ignore session fetch errors
        }

        if (!current) return;
        loggingService.setContext({
          userId: user.id,
          userRole,
          branchId: selectedBranchId,
          barberId: barberProfile?.id || null,
          sessionId,
        });
      } else {
        loggingService.clearContext();
      }
    };

    updateLoggingContext();
    return () => { current = false; };
  }, [user, userRole, selectedBranchId, barberProfile]);

  const notificationRequest = useRef(0);
  const notificationLimit = useRef(50);
  const [hasMoreNotifications, setHasMoreNotifications] = useState(false);
  const notificationRefresh = useRef(null);
  const notificationSession = useRef(null);
  notificationSession.current = user?.id;

  const reloadNotifications = useCallback(async () => {
    if (!hasStaffAccess || !user?.id) return;
    const request = ++notificationRequest.current;
    const userId = user.id;
    try {
      const prefs = await notificationPreferencesService.get();
      const [notifs, count] = await Promise.all([
        notificationsService.getAll({ limit: notificationLimit.current, preferences: prefs, userId }),
        notificationsService.getUnreadCount(prefs, userId),
      ]);
      if (request !== notificationRequest.current || notificationSession.current !== userId) return;
      setNotifications(notifs);
      setHasMoreNotifications(notifs.length === notificationLimit.current);
      setUnreadCount(count);
      setNotificationPreferences(prefs);
    } catch (error) {
      logger.error('Error loading notifications:', error);
    } finally {
      if (request === notificationRequest.current) setNotificationsLoading(false);
    }
  }, [hasStaffAccess, user?.id]);
  notificationRefresh.current = reloadNotifications;

  const loadMoreNotifications = useCallback(async () => {
    notificationLimit.current += 50;
    await reloadNotifications();
  }, [reloadNotifications]);

  // Reconcile persisted state after every live event, reconnect and tab return.
  // Polling provides catch-up if a socket is interrupted without a status event.
  useEffect(() => {
    notificationLimit.current = 50;
    setNotifications([]);
    setUnreadCount(0);
    setToastNotification(null);
    if (!hasStaffAccess || !user?.id) return;
    let active = true;
    let refreshTimer;
    const refresh = () => {
      clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => active && notificationRefresh.current(), 100);
    };
    setNotificationsLoading(true);
    const seen = new Set();
    const channel = notificationsService.subscribe(
      notification => {
        if (!active || seen.has(notification.id)) return;
        seen.add(notification.id);
        if (!notification.isRead) setToastNotification(notification);
        if (!isPlatformAdmin(userRole) && notification.entityType === 'booking') {
          bookingsService.getById(notification.entityId).then(booking => {
            if (!active) return;
            setBookings(previous => booking
              ? [...previous.filter(item => item.id !== booking.id), booking]
              : previous.filter(item => item.id !== notification.entityId));
          }).catch(error => logger.error('Error reconciling notified booking:', error));
        }
        refresh();
      }, refresh, user.id, refresh
    );
    notificationRefresh.current();
    const visibleRefresh = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    window.addEventListener('focus', visibleRefresh);
    window.addEventListener('online', refresh);
    document.addEventListener('visibilitychange', visibleRefresh);
    const interval = setInterval(visibleRefresh, 30000);
    return () => {
      active = false;
      notificationRequest.current++;
      clearTimeout(refreshTimer);
      clearInterval(interval);
      window.removeEventListener('focus', visibleRefresh);
      window.removeEventListener('online', refresh);
      document.removeEventListener('visibilitychange', visibleRefresh);
      supabase.removeChannel(channel);
    };
  }, [hasStaffAccess, user?.id, userRole]);

  // A transferred shop is no longer visible to its former manager through
  // RLS, so a subscription to that row cannot reliably report the change.
  useEffect(() => {
    const managerId = user?.id;
    if (!isAuthenticated || userRole !== 'manager' || !managerId || loading || !branches.length) return;

    let active = true;
    let checking = false;
    const refreshShopAccess = async () => {
      if (checking || document.visibilityState !== 'visible') return;
      checking = true;
      try {
        const managedIds = new Set(await branchesService.getManagedIds(managerId));
        if (!active) return;
        const lostIds = new Set(branches.filter(branch => !managedIds.has(branch.id)).map(branch => branch.id));
        if (!lostIds.size) return;

        const retained = branches.filter(branch => !lostIds.has(branch.id));
        const keep = item => !lostIds.has(item.branchId);
        setBranches(previous => previous.filter(branch => !lostIds.has(branch.id)));
        setSelectedBranchId(previous => lostIds.has(previous) ? retained[0]?.id ?? null : previous);
        setBookings(previous => previous.filter(keep));
        setServices(previous => previous.filter(keep));
        setBarbers(previous => previous.filter(barber =>
          keep(barber) || (barber.managerChair && barber.userId === managerId)
        ));
        setNotifications(previous => previous.filter(item => !lostIds.has(item.recipientBranchId)));
        setToastNotification(previous => lostIds.has(previous?.recipientBranchId) ? null : previous);
        void reloadNotifications();
      } catch (error) {
        logger.error('Error checking managed shops:', error);
      } finally {
        checking = false;
      }
    };

    window.addEventListener('focus', refreshShopAccess);
    window.addEventListener('online', refreshShopAccess);
    document.addEventListener('visibilitychange', refreshShopAccess);
    const interval = window.setInterval(refreshShopAccess, 10000);
    return () => {
      active = false;
      window.clearInterval(interval);
      window.removeEventListener('focus', refreshShopAccess);
      window.removeEventListener('online', refreshShopAccess);
      document.removeEventListener('visibilitychange', refreshShopAccess);
    };
  }, [branches, isAuthenticated, loading, reloadNotifications, user?.id, userRole]);

  // Setup bookings realtime subscription
  useEffect(() => {
    let bookingsChannel = null;

    const setupBookingsRealtimeSubscription = () => {
      if (!user) return null;

      // Build filters based on role
      const filters = {};
      if (userRole === 'barber' && barberProfile?.id) {
        filters.barberId = barberProfile.id;
      }
      // Manager sees all bookings via RLS - no filter needed

      return bookingsService.subscribe({
        onInsert: (newBooking) => {
          setBookings(prev => {
            // Avoid duplicates (in case of optimistic update)
            if (prev.some(b => b.id === newBooking.id)) return prev;
            return [...prev, newBooking];
          });
        },
        onUpdate: (updatedBooking) => {
          setBookings(prev =>
            prev.map(b => b.id === updatedBooking.id ? updatedBooking : b)
          );
        },
        onDelete: (deletedId) => {
          setBookings(prev => prev.filter(b => b.id !== deletedId));
        },
      }, filters);
    };

    if (isAuthenticated && user && userRole && !isPlatformAdmin(userRole)) {
      bookingsChannel = setupBookingsRealtimeSubscription();
    }

    // Cleanup on unmount or auth change
    return () => {
      if (bookingsChannel) {
        bookingsChannel.unsubscribe();
      }
    };
  }, [isAuthenticated, user, userRole, barberProfile]);

  // Reload all data
  const reloadData = useCallback(async () => {
    if (isPlatformAdmin(userRole)) return;
    try {
      const branchesData = await branchesService.getAll();
      const managedIds = userRole === 'manager' ? branchesData.map(branch => branch.id) : null;
      const [barbersData, servicesData, bookingsData] = await Promise.all([
        barbersService.getAll(managedIds),
        servicesService.getAll(managedIds),
        bookingsService.getAll(managedIds ? { branchIds: managedIds } : {}),
      ]);
      setBranches(branchesData);
      setBarbers(barbersData);
      if (userRole === 'barber') setBarberProfile(barbersData.find(barber => barber.userId === user?.id) || null);
      setServices(servicesData);
      setBookings(bookingsData);
    } catch (error) {
      logger.error('Error reloading data:', error);
    }
  }, [userRole, user?.id]);

  // Reconcile counts from the server; repeated read actions are idempotent.
  const markNotificationRead = useCallback(async (notificationId) => {
    try {
      await notificationsService.markRead(notificationId);
      await reloadNotifications();
    } catch (error) {
      logger.error('Error marking notification as read:', error);
    }
  }, [reloadNotifications]);

  const markAllNotificationsRead = useCallback(async () => {
    try {
      await notificationsService.markAllRead();
      await reloadNotifications();
    } catch (error) {
      logger.error('Error marking notifications as read:', error);
    }
  }, [reloadNotifications]);

  // Branch actions
  const addBranch = useCallback(async (branchData) => {
    try {
      const { imageFile, ...data } = branchData;

      // Create branch first to get the ID
      let newBranch = await branchesService.create({
        ...data,
        managerId: user?.id,
        status: 'active',
      });

      // Upload image if provided
      if (imageFile) {
        try {
          const imageUrl = await storageService.uploadImage(imageFile, 'branches', newBranch.id);
          // Update branch with image URL
          newBranch = await branchesService.update(newBranch.id, { imageUrl });
        } catch (uploadError) {
          logger.error('Error uploading branch image:', uploadError);
          newBranch.imageWarning = true;
          // Keep the successfully created shop even if its image could not be saved.
        }
      }

      setBranches(prev => [...prev, newBranch]);
      setSelectedBranchId(newBranch.id);
      loggingService.logAction('create', 'branch', newBranch.id, `Created branch: ${branchData.name}`);
      return newBranch;
    } catch (error) {
      logger.error('Error creating branch:', error);
      loggingService.logError(error, { entityType: 'branch', action: 'create' });
      throw error;
    }
  }, [user]);

  const updateBranch = useCallback(async (branchId, updates) => {
    try {
      const { imageFile, ...data } = updates;

      // Get old image URL for cleanup
      const oldBranch = branches.find(b => b.id === branchId);
      const oldImageUrl = oldBranch?.imageUrl;

      // Upload new image if provided
      if (imageFile) {
        try {
          const imageUrl = await storageService.uploadImage(imageFile, 'branches', branchId);
          data.imageUrl = imageUrl;
        } catch (uploadError) {
          logger.error('Error uploading branch image:', uploadError);
          throw uploadError;
        }
      }

      let updated;
      try {
        updated = await branchesService.update(branchId, data);
      } catch (error) {
        if (imageFile && data.imageUrl) await storageService.deleteImage(data.imageUrl, 'branches', branchId);
        throw error;
      }
      if (imageFile && oldImageUrl) await storageService.deleteImage(oldImageUrl, 'branches', branchId);
      setBranches(prev =>
        prev.map(b => b.id === branchId ? updated : b)
      );
      loggingService.logAction('update', 'branch', branchId, `Updated branch: ${updated.name}`);
      return updated;
    } catch (error) {
      logger.error('Error updating branch:', error);
      loggingService.logError(error, { entityType: 'branch', action: 'update', entityId: branchId });
      throw error;
    }
  }, [branches]);

  const deleteBranch = useCallback(async (branchId) => {
    try {
      const branchName = branches.find(b => b.id === branchId)?.name || 'Unknown';
      await branchesService.delete(branchId);
      setBranches(prev => prev.filter(b => b.id !== branchId));
      if (selectedBranchId === branchId && branches.length > 1) {
        setSelectedBranchId(branches.find(b => b.id !== branchId)?.id || null);
      }
      loggingService.logAction('delete', 'branch', branchId, `Deleted branch: ${branchName}`);
    } catch (error) {
      logger.error('Error deleting branch:', error);
      loggingService.logError(error, { entityType: 'branch', action: 'delete', entityId: branchId });
      throw error;
    }
  }, [selectedBranchId, branches]);

  // Barber actions
  useEffect(() => {
    const update = event => {
      setBarbers(previous => previous.map(barber => barber.id === event.detail.id ? { ...barber, serviceDurations: event.detail.serviceDurations } : barber));
      setBarberProfile(previous => previous?.id === event.detail.id ? { ...previous, serviceDurations: event.detail.serviceDurations } : previous);
    };
    window.addEventListener('barber-duration-changed', update);
    return () => window.removeEventListener('barber-duration-changed', update);
  }, []);

  const updateBarber = useCallback(async (barberId, updates) => {
    try {
      const { profilePictureFile, ...data } = updates;

      // Get old image URL for cleanup
      const oldBarber = barbers.find(b => b.id === barberId);
      const oldAvatarUrl = oldBarber?.avatarUrl || oldBarber?.profilePicture;

      // Upload new profile picture if provided
      if (profilePictureFile) {
        try {
          const avatarUrl = await storageService.uploadImage(profilePictureFile, 'barbers', barberId);
          data.avatarUrl = avatarUrl;
          data.profilePicture = avatarUrl;
        } catch (uploadError) {
          logger.error('Error uploading barber profile picture:', uploadError);
          throw uploadError;
        }
      }

      let updated;
      try {
        updated = await barbersService.update(barberId, data);
      } catch (error) {
        if (profilePictureFile && data.avatarUrl) await storageService.deleteImage(data.avatarUrl, 'barbers', barberId);
        throw error;
      }
      if (profilePictureFile && oldAvatarUrl) await storageService.deleteImage(oldAvatarUrl, 'barbers', barberId);
      setBarbers(prev =>
        prev.map(b => b.id === barberId ? updated : b)
      );
      // Also update barberProfile if this is the current barber
      if (barberProfile?.id === barberId) {
        setBarberProfile(updated);
      }
      loggingService.logAction('update', 'barber', barberId, `Updated barber: ${updated.name}`);

      return updated;
    } catch (error) {
      logger.error('Error updating barber:', error);
      loggingService.logError(error, { entityType: 'barber', action: 'update', entityId: barberId });
      throw error;
    }
  }, [barbers, barberProfile]);

  const deleteBarber = useCallback(async (barberId) => {
    try {
      const barberName = barbers.find(b => b.id === barberId)?.name || 'Unknown';
      await barbersService.delete(barberId);
      setBarbers(prev => prev.filter(b => b.id !== barberId));
      loggingService.logAction('delete', 'barber', barberId, `Deleted barber: ${barberName}`);
    } catch (error) {
      logger.error('Error deleting barber:', error);
      loggingService.logError(error, { entityType: 'barber', action: 'delete', entityId: barberId });
      throw error;
    }
  }, [barbers]);

  // Service actions
  const addService = useCallback(async (serviceData) => {
    try {
      if (!selectedBranchId || !branches.some(branch => branch.id === selectedBranchId)) throw new Error('SHOP_REQUIRED');
      const newService = await servicesService.create({
        ...serviceData,
        branchId: selectedBranchId,
        status: 'active',
      });
      setServices(prev => [...prev, newService]);
      loggingService.logAction('create', 'service', newService.id, `Added service: ${serviceData.name}`);
      return newService;
    } catch (error) {
      logger.error('Error creating service:', error);
      loggingService.logError(error, { entityType: 'service', action: 'create' });
      throw error;
    }
  }, [selectedBranchId, branches]);

  const updateService = useCallback(async (serviceId, updates) => {
    try {
      const updated = await servicesService.update(serviceId, updates);
      setServices(prev =>
        prev.map(s => s.id === serviceId ? updated : s)
      );
      loggingService.logAction('update', 'service', serviceId, `Updated service: ${updated.name}`);
      return updated;
    } catch (error) {
      logger.error('Error updating service:', error);
      loggingService.logError(error, { entityType: 'service', action: 'update', entityId: serviceId });
      throw error;
    }
  }, []);

  const deleteService = useCallback(async (serviceId) => {
    try {
      const serviceName = services.find(s => s.id === serviceId)?.name || 'Unknown';
      const archived = await servicesService.delete(serviceId);
      setServices(prev => prev.map(service => service.id === serviceId ? archived : service));
      loggingService.logAction('delete', 'service', serviceId, `Deleted service: ${serviceName}`);
    } catch (error) {
      logger.error('Error deleting service:', error);
      loggingService.logError(error, { entityType: 'service', action: 'delete', entityId: serviceId });
      throw error;
    }
  }, [services]);

  // Booking actions
  const addBooking = useCallback(async (bookingData) => {
    try {
      // Support both single serviceId and multiple serviceIds
      const serviceIds = bookingData.serviceIds || (bookingData.serviceId ? [bookingData.serviceId] : []);
      const selectedServices = withBarberDurations(services.filter(s => serviceIds.includes(s.id)), barbers.find(item => item.id === bookingData.barberId));
      const totalDuration = selectedServices.reduce((sum, s) => sum + s.duration, 0);
      const totalPrice = selectedServices.reduce((sum, s) => sum + s.price, 0);

      // Safety check: verify no conflicts before creating
      const barberBookings = bookings.filter(b =>
        b.barberId === bookingData.barberId &&
        !['cancelled', 'no-show'].includes(b.status)
      );
      const barber = barbers.find(b => b.id === bookingData.barberId);

      const conflict = checkBookingConflicts({
        barberId: bookingData.barberId,
        date: bookingData.date,
        time: bookingData.time,
        duration: totalDuration || 30,
        existingBookings: barberBookings,
        barberData: barber,
      });

      if (conflict.hasConflict) {
        throw new Error(conflict.reason);
      }

      const newBooking = await bookingsService.create({
        ...bookingData,
        branchId: selectedBranchId,
        serviceIds: serviceIds,
        duration: totalDuration || 30,
        price: totalPrice || 0,
        status: 'confirmed',
        addedByType: userRole,
        addedByUserId: user?.id,
      });
      setBookings(prev => [...prev, newBooking]);
      loggingService.logAction('create', 'booking', newBooking.id, `Created booking for ${bookingData.customerName}`);

      return newBooking;
    } catch (error) {
      logger.error('Error creating booking', error);
      loggingService.logError(error, { entityType: 'booking', action: 'create' });
      throw error;
    }
  }, [selectedBranchId, services, bookings, barbers, user, userRole]);

  const updateBooking = useCallback(async (bookingId, updates) => {
    if (updates.status === 'completed') {
      if (completionRef.current) {
        if (completionRef.current.id === bookingId) return completionRef.current.promise;
        throw new Error('COMPLETION_BUSY');
      }
      let resolve;
      const promise = new Promise(done => { resolve = done; });
      completionRef.current = { id: bookingId, promise, resolve };
      setCompletionRequest(bookingId);
      return promise;
    }
    try {
      // The atomic confirmation path belongs to the Test payment pilot; Live keeps its released path.
      const statusOnlyConfirmation = walletTestEnvironment && updates.status === 'confirmed' && Object.keys(updates).length === 1;
      const branch = statusOnlyConfirmation ? {} : { branchId: updates.branchId || bookings.find(booking => booking.id === bookingId)?.branchId };
      const updated = await (updates.customerName !== undefined ? bookingsService.saveAppointment : bookingsService.update)(bookingId, {
        ...branch,
        ...updates,
        modifiedByType: userRole,
        modifiedByUserId: user?.id,
      });
      setBookings(prev =>
        prev.map(b => b.id === bookingId ? updated : b)
      );
      loggingService.logAction('update', 'booking', bookingId, `Updated booking status to ${updated.status}`);

      return updated;
    } catch (error) {
      logger.error('Error updating booking:', error);
      loggingService.logError(error, { entityType: 'booking', action: 'update', entityId: bookingId });
      throw error;
    }
  }, [bookings, barbers, user, userRole]);

  const cancelBooking = useCallback(async (bookingId, reason) => {
    const oldBooking = bookings.find(b => b.id === bookingId);
    if (!oldBooking) return;

    // Optimistic update - immediately show cancelled status
    const optimisticCancelled = { ...oldBooking, status: 'cancelled' };
    setBookings(prev =>
      prev.map(b => b.id === bookingId ? optimisticCancelled : b)
    );

    try {
      const cancelled = await bookingsService.cancel(bookingId, {
        reason,
        modifiedByType: userRole,
        modifiedByUserId: user?.id,
      });
      // Update with actual server response
      setBookings(prev =>
        prev.map(b => b.id === bookingId ? cancelled : b)
      );
      loggingService.logAction('update', 'booking', bookingId, 'Cancelled booking');

      return cancelled;
    } catch (error) {
      // Revert optimistic update on error
      setBookings(prev =>
        prev.map(b => b.id === bookingId ? oldBooking : b)
      );
      logger.error('Error cancelling booking:', error);
      loggingService.logError(error, { entityType: 'booking', action: 'cancel', entityId: bookingId });
      throw error;
    }
  }, [bookings, barbers, user, userRole]);

  const extendBooking = useCallback(async (bookingId, additionalServiceId) => {
    try {
      const booking = bookings.find(b => b.id === bookingId);
      if (!booking) {
        throw new Error('Booking not found');
      }

      // Check if booking status allows extension
      if (['completed', 'cancelled', 'no-show'].includes(booking.status)) {
        throw new Error('Cannot extend a completed or cancelled booking');
      }

      // Find the additional service
      const additionalService = services.find(s => s.id === additionalServiceId);
      if (!additionalService) {
        throw new Error('Service not found');
      }

      // Get barber data for conflict checking
      const barber = barbers.find(b => b.id === booking.barberId);

      // Calculate new values FIRST (before conflict check)
      if (booking.packageSnapshot && booking.serviceIds.includes(additionalServiceId)) throw new Error('INVALID_PACKAGE_SELECTION');
      const newServiceIds = [...(booking.serviceIds || []), additionalServiceId];
      const allSelectedServices = withBarberDurations(newServiceIds.map(id => services.find(service => service.id === id)).filter(Boolean), barbers.find(item => item.id === booking.barberId));
      const newTotalDuration = booking.packageSnapshot ? bookedPackageTotals(booking, newServiceIds, withBarberDurations(services, barbers.find(item => item.id === booking.barberId))).duration : allSelectedServices.reduce((sum, s) => sum + s.duration, 0);
      const newPrice = booking.packageSnapshot ? bookedPackageTotals(booking, newServiceIds, services).price : allSelectedServices.reduce((sum, s) => sum + s.price, 0);

      // Check if extension is possible using the FULL new duration
      const conflictResult = checkExtensionConflicts({
        booking,
        newTotalDuration,
        existingBookings: bookings,
        barberData: barber,
      });

      if (!conflictResult.canExtend) {
        throw new Error(conflictResult.reason);
      }

      // Update booking
      const updated = await bookingsService.update(bookingId, {
        serviceIds: newServiceIds,
        duration: newTotalDuration,
        price: newPrice,
        modifiedByType: userRole,
        modifiedByUserId: user?.id,
      });

      // Ensure the returned object has our computed values (DB may return stale data)
      const confirmedUpdate = {
        ...updated,
        duration: newTotalDuration,
        price: newPrice,
        serviceIds: newServiceIds,
      };

      setBookings(prev => prev.map(b => b.id === bookingId ? confirmedUpdate : b));
      loggingService.logAction('update', 'booking', bookingId,
        `Extended booking with service ${additionalService.name} (+${additionalService.duration} min)`);

      return confirmedUpdate;
    } catch (error) {
      logger.error('Error extending booking:', error);
      loggingService.logError(error, { entityType: 'booking', action: 'extend', entityId: bookingId });
      throw error;
    }
  }, [bookings, services, barbers, user, userRole]);

  const changeBookingServices = useCallback(async (bookingId, newServiceIds) => {
    try {
      const booking = bookings.find(b => b.id === bookingId);
      if (!booking) {
        throw new Error('Booking not found');
      }

      // Check if booking status allows changes
      if (['completed', 'cancelled', 'no-show'].includes(booking.status)) {
        throw new Error('Cannot change services for a completed or cancelled booking');
      }

      // Validate at least one service
      if (!newServiceIds || newServiceIds.length === 0) {
        throw new Error('At least one service is required');
      }

      // Get barber data for conflict checking
      const barber = barbers.find(b => b.id === booking.barberId);

      // Calculate new totals - iterate over newServiceIds to count duplicates
      const newTotalDuration = booking.packageSnapshot ? bookedPackageTotals(booking, newServiceIds, withBarberDurations(services, barber)).duration : newServiceIds.reduce((sum, id) => {
        const service = services.find(s => s.id === id);
        return sum + (barber?.serviceDurations?.[id] ?? service?.duration ?? 0);
      }, 0);
      const newPrice = booking.packageSnapshot ? bookedPackageTotals(booking, newServiceIds, services).price : newServiceIds.reduce((sum, id) => {
        const service = services.find(s => s.id === id);
        return sum + (service?.price || 0);
      }, 0);

      // Check if new duration fits in available time slot
      const conflictResult = checkExtensionConflicts({
        booking,
        newTotalDuration,
        existingBookings: bookings,
        barberData: barber,
      });

      if (!conflictResult.canExtend) {
        throw new Error(conflictResult.reason);
      }

      // Update booking
      const updated = await bookingsService.update(bookingId, {
        serviceIds: newServiceIds,
        duration: newTotalDuration,
        price: newPrice,
        modifiedByType: userRole,
        modifiedByUserId: user?.id,
      });

      // Ensure the returned object has our computed values
      const confirmedUpdate = {
        ...updated,
        duration: newTotalDuration,
        price: newPrice,
        serviceIds: newServiceIds,
      };

      setBookings(prev => prev.map(b => b.id === bookingId ? confirmedUpdate : b));

      // Determine what changed for logging
      const oldServiceNames = (booking.serviceIds || [])
        .map(id => services.find(s => s.id === id)?.name)
        .filter(Boolean);
      const newServiceNames = newServiceIds
        .map(id => services.find(s => s.id === id)?.name)
        .filter(Boolean);

      loggingService.logAction('update', 'booking', bookingId,
        `Changed services from [${oldServiceNames.join(', ')}] to [${newServiceNames.join(', ')}] (${newTotalDuration} min, ${newPrice} KWD)`);

      return confirmedUpdate;
    } catch (error) {
      logger.error('Error changing booking services:', error);
      loggingService.logError(error, { entityType: 'booking', action: 'changeServices', entityId: bookingId });
      throw error;
    }
  }, [bookings, services, barbers, user, userRole]);

  // Auth actions
  const login = useCallback(async (email, password) => {
    try {
      const result = await authService.login(email, password);
      if (result) {
        setUser(result.user);
        setUserRole(result.role);
        setIsAuthenticated(true);
        if (!isPlatformAdmin(result.role)) loggingService.logAuth('login', result.user.id, result.role, true);
        // Branch will be set by the barberProfile loading effect
        return result.role; // Return role for redirect logic
      }
      return null;
    } catch (error) {
      logger.error('Login error:', error);
      const errorMessage = error?.message || error?.originalError?.message || 'Login failed';
      loggingService.logAuth('login', null, null, false, errorMessage);
      // Re-throw error so Login page can handle it properly
      throw error;
    }
  }, []);

  const signup = useCallback(async (userData) => {
    try {
      const result = await authService.signup(userData);
      // Registration can return an unconfirmed or obfuscated user without a
      // session. Only the actual Auth session listener may grant work access.
      return result;
    } catch (error) {
      logger.error('Signup error:', error);
      const errorMessage = error?.message || 'Signup failed';
      loggingService.logAuth('signup', null, null, false, errorMessage);
      // Return error in result format for Signup page to handle
      return { success: false, error: errorMessage };
    }
  }, []);

  const logout = useCallback(async () => {
    const currentUserId = user?.id;
    const currentRole = userRole;
    try {
      // Log logout event BEFORE signing out (while still authenticated)
      loggingService.logAuth('logout', currentUserId, currentRole, true);
      // Flush logs immediately to ensure they're sent while still authenticated
      await loggingService.flush();
      await authService.logout();
    } catch (error) {
      logger.error('Logout error:', error);
    } finally {
      loggingService.clearContext();
      // Clear the queue to prevent orphaned logs from trying to send
      loggingService.clearQueue();
      setUser(null);
      setUserRole(null);
      setIsAuthenticated(false);
      setBarberProfile(null);
      setBranches([]);
      setBarbers([]);
      setServices([]);
      setBookings([]);
      setSelectedBranchId(null);
      // Clear notifications
      setNotifications([]);
      setUnreadCount(0);
    }
  }, [user, userRole]);

  // Manager alias for backwards compatibility
  const manager = userRole === 'manager' ? user : null;

  // Admin check
  const isAdmin = useMemo(() => isPlatformAdmin(userRole), [userRole]);


  // Barber-specific data - use fetched profile (not raw auth user)
  const managerChair = userRole === 'manager'
    ? barbers.find(barber => barber.managerChair && barber.userId === user?.id) ?? null
    : null;
  const createManagerChair = useCallback(async (branchId, name) => {
    const chair = await barbersService.createManagerChair({ userId: user?.id, branchId, name });
    setBarbers(previous => [...previous.filter(barber => barber.id !== chair.id), chair]);
    return chair;
  }, [user?.id]);
  const currentBarber = userRole === 'barber' ? barberProfile : managerChair;
  const barberBookings = useMemo(() => {
    if (!currentBarber) return [];
    return bookings.filter(b => b.barberId === currentBarber.id);
  }, [currentBarber, bookings]);

  // Compute barber metrics client-side (avoids 2 DB queries on every booking change)
  const barberMetrics = useMemo(() => {
    if (!currentBarber) return null;

    const today = getToday();
    const weekStart = getWeekStart();
    const weekEnd = getWeekEnd();

    // Filter bookings for this barber
    const barberBookingsData = bookings.filter(b => b.barberId === currentBarber.id);

    // Today's bookings
    const todayBookings = barberBookingsData.filter(b => b.date === today);

    // Week's bookings
    const weekBookings = barberBookingsData.filter(b =>
      b.date >= weekStart && b.date <= weekEnd
    );

    const completedThisWeek = weekBookings.filter(b => b.status === 'completed').length;

    return {
      todayTotal: todayBookings.length,
      todayCompleted: todayBookings.filter(b => b.status === 'completed').length,
      todayUpcoming: todayBookings.filter(b => b.status === 'confirmed' || b.status === 'pending').length,
      weekTotal: weekBookings.length,
      weekEarnings: weekBookings
        .filter(b => b.status === 'completed')
        .reduce((sum, b) => sum + (b.price || 0), 0),
      completionRate: weekBookings.length > 0 ? Math.round((completedThisWeek / weekBookings.length) * 100) : 0,
    };
  }, [currentBarber, bookings]);

  const barberServices = useMemo(() => {
    if (!currentBarber) return [];
    return services.filter(s => s.branchId === currentBarber.branchId);
  }, [currentBarber, services]);

  const barberBranch = useMemo(() => {
    if (!currentBarber) return null;
    return branches.find(b => b.id === currentBarber.branchId);
  }, [currentBarber, branches]);

  // PERFORMANCE: Extract inline callbacks to prevent re-renders
  const hideNotificationToast = useCallback(() => setToastNotification(null), []);
  const clearSessionExpired = useCallback(() => setSessionExpired(false), []);

  const saveWorkProfile = useCallback(async (profile, avatarUrl = null) => {
    const { data, error } = await supabase.rpc('save_work_profile', {
      p_name: profile.name.trim(), p_country_code: profile.countryCode, p_phone: profile.phone,
      p_avatar_url: avatarUrl,
    });
    if (error) throw error;
    await supabase.auth.refreshSession();
    setUser(previous => ({ ...previous, user_metadata: data }));
    return data;
  }, []);

  // PERFORMANCE: Memoize context value to prevent unnecessary re-renders
  const value = useMemo(() => ({
    // State
    saveWorkProfile,
    user,
    userRole,
    isAdmin,
    manager,
    branches,
    barbers,
    services,
    bookings,
    selectedBranchId,
    selectedBranch,
    branchBarbers,
    branchServices,
    branchBookings,
    metrics,
    isAuthenticated,
    adminVerified,
    staffMfaRequired,
    loading,
    theme,
    language,

    // Barber-specific state
    managerChair,
    createManagerChair,
    currentBarber,
    barberBookings,
    barberMetrics,
    barberMetricsLoading: false, // Metrics computed client-side, always ready
    barberServices,
    barberBranch,
    barberProfileLoading,
    barberProfileError,

    // Notifications
    notifications,
    unreadCount,
    notificationsLoading,
    notificationPreferences,
    setNotificationPreferences,
    markNotificationRead,
    markAllNotificationsRead,
    reloadNotifications,
    loadMoreNotifications,
    hasMoreNotifications,
    toastNotification,
    hideNotificationToast,
    sessionExpired,
    clearSessionExpired,

    // Actions
    setTheme,
    setLanguage,
    setSelectedBranchId,
    reloadData,
    addBranch,
    updateBranch,
    deleteBranch,
    updateBarber,
    deleteBarber,
    addService,
    updateService,
    deleteService,
    addBooking,
    updateBooking,
    cancelBooking,
    extendBooking,
    changeBookingServices,
    login,
    signup,
    logout,
  }), [
    // State dependencies
    user, userRole, isAdmin, manager,
    branches, barbers, services, bookings,
    saveWorkProfile, selectedBranchId, selectedBranch, branchBarbers, branchServices, branchBookings,
    metrics, isAuthenticated, adminVerified, staffMfaRequired, loading, theme, language,
    // Barber state
    managerChair, createManagerChair,
    currentBarber, barberBookings, barberMetrics, barberServices, barberBranch,
    barberProfileLoading, barberProfileError,
    // Notifications
    notifications, unreadCount, notificationsLoading, notificationPreferences,
    setNotificationPreferences, markNotificationRead, markAllNotificationsRead,
    reloadNotifications,
    loadMoreNotifications,
    hasMoreNotifications,
    toastNotification, hideNotificationToast,
    sessionExpired, clearSessionExpired,
    // Actions (useCallback wrapped, stable references)
    setTheme, setLanguage, setSelectedBranchId, reloadData,
    addBranch, updateBranch, deleteBranch,
    updateBarber, deleteBarber,
    addService, updateService, deleteService,
    addBooking, updateBooking, cancelBooking, extendBooking, changeBookingServices,
    login, signup, logout,
  ]);

  return (
    <AppContext.Provider value={value}>
      {children}
      {completionRequest && <CompleteBookingDialog key={completionRequest} bookingId={completionRequest} onClose={closeCompletion}
        onConfirm={async (method, expectedDue) => {
          const pending = completionRef.current;
          const updated = await bookingsService.complete(completionRequest, method, expectedDue);
          if (completionRef.current !== pending) return;
          setBookings(previous => previous.map(booking => booking.id === updated.id ? updated : booking));
          completionRef.current = null;
          setCompletionRequest(null);
          pending.resolve(updated);
        }} />}
    </AppContext.Provider>
  );
}

export function useApp() {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
}
