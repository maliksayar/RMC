import React, { createContext, useContext, useState, useEffect, useRef, useCallback } from 'react';
import {
  User,
  UserRole,
  isUserAdmin,
  InterventionVideo,
  AccessPin,
  Appointment,
  BlogArticle,
  SystemNotification,
  WordMoment
} from '../types';
import {
  INITIAL_MOMENTS,
  DEMO_USERS
} from '../data/initialData';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { dbService } from '../lib/supabaseService';
import { authService, SignUpData } from '../lib/authService';
import { playNotificationChime, triggerBrowserNotification } from '../lib/whatsappUtils';
import { ConfirmDialogOptions } from '../components/ConfirmDialog';

export interface LiveToastAlert {
  id: string;
  title: string;
  message: string;
  kind: 'appointment' | 'notification';
  appointment?: Appointment;
  link?: string;
}

interface AppContextType {
  currentUser: User | null;
  role: UserRole;
  isAdmin: boolean;
  isSupabaseLive: boolean;
  registeredUsers: User[];
  switchRole: (role: UserRole) => void;
  updateUserProfile: (updates: Partial<User>) => Promise<boolean>;
  loginAs: (user: User) => void;
  loginWithSupabase: (email: string, password: string) => Promise<{ success: boolean; message?: string; role?: UserRole }>;
  signUpWithSupabase: (data: SignUpData) => Promise<{ success: boolean; message?: string; role?: UserRole; autoLoggedIn?: boolean }>;
  logout: () => void;

  // Interventions
  interventions: InterventionVideo[];
  unlockedVideoIds: string[];
  addIntervention: (video: Omit<InterventionVideo, 'id'>) => void;
  updateIntervention: (id: string, updates: Partial<InterventionVideo>) => void;
  deleteIntervention: (id: string) => Promise<boolean>;

  // PINs
  pins: AccessPin[];
  activeUnlockedPin: AccessPin | null;
  verifyAndUnlockPin: (code: string) => { success: boolean; message: string; pin?: AccessPin };
  generatePin: (
    patientName: string,
    assignedVideoIds: string[],
    expiryDays?: number,
    notes?: string,
    targetPatientId?: string
  ) => AccessPin;
  revokePin: (pinId: string) => Promise<boolean>;
  deletePin: (pinId: string) => Promise<boolean>;

  // Appointments & Real-time Health
  appointments: Appointment[];
  localBookingIds: string[];
  bookAppointment: (appointmentData: Omit<Appointment, 'id' | 'createdAt' | 'status'>) => Promise<Appointment & { _cloudSynced?: boolean; _syncError?: string }>;
  updateAppointmentStatus: (id: string, status: Appointment['status']) => void;
  deleteAppointment: (id: string) => Promise<boolean>;
  refreshAppointments: () => Promise<void>;
  lastAppointmentsSyncAt: string | null;
  appointmentSyncError: string | null;
  pendingSyncCount: number;
  realtimeStatus: 'connecting' | 'connected' | 'polling';

  // Articles
  articles: BlogArticle[];
  publishArticle: (article: Omit<BlogArticle, 'id' | 'publishedDate'>) => void;
  deleteArticle: (id: string) => Promise<boolean>;

  // Notifications & Alerts
  notifications: SystemNotification[];
  rawNotifications: SystemNotification[];
  isVisibleNotification: (n: SystemNotification) => boolean;
  markNotificationAsRead: (id: string) => void;
  markAllNotificationsAsRead: (ids?: string[]) => void;
  clearNotifications: (ids?: string[]) => void;
  deleteNotificationGlobal: (id: string) => Promise<boolean>;
  broadcastNotification: (title: string, message: string, targetUserId?: string) => void;
  refreshNotifications: () => Promise<void>;
  notificationSyncError: string | null;
  soundAlertsEnabled: boolean;
  setSoundAlertsEnabled: (enabled: boolean) => void;
  liveToast: LiveToastAlert | null;
  dismissLiveToast: () => void;

  // Global Confirm Dialog
  confirmDialog: ConfirmDialogOptions | null;
  requestConfirm: (options: ConfirmDialogOptions) => void;
  closeConfirmDialog: () => void;

  // Global Modals State
  pinModalOpen: boolean;
  setPinModalOpen: (open: boolean) => void;
  bookingModalOpen: boolean;
  setBookingModalOpen: (open: boolean) => void;
  authModalOpen: boolean;
  setAuthModalOpen: (open: boolean) => void;
  authModalMode: 'signin' | 'signup';
  setAuthModalMode: (mode: 'signin' | 'signup') => void;
  openAuthModal: (mode?: 'signin' | 'signup') => void;
  activeVideo: InterventionVideo | null;
  setActiveVideo: (video: InterventionVideo | null) => void;
  activeArticle: BlogArticle | null;
  setActiveArticle: (article: BlogArticle | null) => void;

  // Words & Moments Gallery
  moments: WordMoment[];
  addMoment: (moment: Omit<WordMoment, 'id' | 'createdAt'>) => Promise<WordMoment>;
  deleteMoment: (id: string) => Promise<boolean>;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

// Dummy/static IDs to permanently purge so all appointments, videos, and articles are dynamic doctor uploads
const DUMMY_APPOINTMENT_IDS = new Set(['APT-1082', 'APT-1083', 'APT-1084']);
const DUMMY_VIDEO_IDS = new Set([
  'diaphragmatic-breathing',
  'grounding-54321',
  'progressive-muscle-relaxation',
  'cognitive-restructuring',
  'erp-ocd',
  'self-hypnosis-induction',
  'edu-what-is-anxiety',
  'edu-what-is-panic',
  'edu-what-is-psychotherapy',
  'edu-what-is-cbt',
  'edu-what-is-hypnotherapy',
  'edu-what-is-dissociation',
  'edu-when-to-consider-help',
  'video-1793893390377',
  'cbt-insomnia-sleep-hygiene',
  'video-1793893414922',
  'systematic-desensitization',
  'thought-defusion-worry',
  'mindfulness-meditation',
  'behavioural-activation',
  'cbt-basics',
  'video-1793893208409',
  'guided-imagery'
]);
const DUMMY_ARTICLE_IDS = new Set([
  'art-1',
  'art-2',
  'understanding-overthinking-cbt',
  'science-of-clinical-hypnotherapy',
  'restoring-sleep-cbt-insomnia'
]);
const DUMMY_PIN_IDS = new Set(['pin-1', 'pin-2', 'pin-3', 'pin-demo-1']);
const DUMMY_NOTIF_IDS = new Set(['notif-1', 'notif-2']);

const PENDING_APT_KEY = 'rmc_pending_apt_ids';
const PENDING_NOTIF_KEY = 'rmc_pending_notif_ids';
const PENDING_VIDEO_KEY = 'rmc_pending_video_ids';
const PENDING_MOMENT_KEY = 'rmc_pending_moment_ids';
const PENDING_PIN_KEY = 'rmc_pending_pin_ids';
const APT_RESCUE_DONE_KEY = 'rmc_apt_rescue_v1';
const MY_BOOKINGS_KEY = 'rmc_my_booking_ids';
const NOTIFS_KEY = 'rmc_notifications';
const READ_NOTIFS_KEY_PREFIX = 'rmc_read_notif_ids_';
const DISMISSED_NOTIFS_KEY_PREFIX = 'rmc_dismissed_notif_ids_';
const SOUND_ALERTS_KEY = 'rmc_sound_alerts';
const DEVICE_ID_KEY = 'rmc_client_device_id';

const getClientDeviceId = (): string => {
  try {
    let devId = localStorage.getItem(DEVICE_ID_KEY);
    if (!devId) {
      devId = `dev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
      localStorage.setItem(DEVICE_ID_KEY, devId);
    }
    return devId;
  } catch {
    return 'dev-local';
  }
};

const getViewerKey = (user: User | null): string => {
  if (user?.id) return `user_${user.id}`;
  if (user?.email) return `user_${user.email.toLowerCase().trim()}`;
  return `guest_${getClientDeviceId()}`;
};

const readIdList = (key: string): string[] => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
};

const addIdToList = (key: string, id: string) => {
  const next = Array.from(new Set([...readIdList(key), id]));
  localStorage.setItem(key, JSON.stringify(next));
};

const removeIdFromList = (key: string, id: string) => {
  const next = readIdList(key).filter((x) => x !== id);
  localStorage.setItem(key, JSON.stringify(next));
};

const getPendingAptIds = (): string[] => readIdList(PENDING_APT_KEY);
const addPendingAptId = (id: string) => addIdToList(PENDING_APT_KEY, id);
const removePendingAptId = (id: string) => removeIdFromList(PENDING_APT_KEY, id);

const getPendingNotifIds = (): string[] => readIdList(PENDING_NOTIF_KEY);
const addPendingNotifId = (id: string) => addIdToList(PENDING_NOTIF_KEY, id);
const removePendingNotifId = (id: string) => removeIdFromList(PENDING_NOTIF_KEY, id);

const getPendingVideoIds = (): string[] => readIdList(PENDING_VIDEO_KEY);
const addPendingVideoId = (id: string) => addIdToList(PENDING_VIDEO_KEY, id);
const removePendingVideoId = (id: string) => removeIdFromList(PENDING_VIDEO_KEY, id);

const getPendingMomentIds = (): string[] => readIdList(PENDING_MOMENT_KEY);
const addPendingMomentId = (id: string) => addIdToList(PENDING_MOMENT_KEY, id);
const removePendingMomentId = (id: string) => removeIdFromList(PENDING_MOMENT_KEY, id);

const getPendingPinIds = (): string[] => readIdList(PENDING_PIN_KEY);
const addPendingPinId = (id: string) => addIdToList(PENDING_PIN_KEY, id);
const removePendingPinId = (id: string) => removeIdFromList(PENDING_PIN_KEY, id);

const isCleanNotification = (n: SystemNotification): boolean => {
  if (!n || !n.id) return false;
  if (DUMMY_NOTIF_IDS.has(n.id)) return false;
  if (n.userId === 'patient-demo-1') return false;
  return true;
};

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // Current user & role (defaults to null if unauthenticated)
  const [currentUser, setCurrentUser] = useState<User | null>(() => {
    const saved = localStorage.getItem('rmc_current_user');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (
          parsed?.id === 'patient-demo-1' ||
          parsed?.email === 'patient@realitymindclinic.com' ||
          parsed?.name?.includes('Aamir Mir')
        ) {
          localStorage.removeItem('rmc_current_user');
          return null;
        }
        return parsed;
      } catch {
        return null;
      }
    }
    return null;
  });

  const isAdmin = isUserAdmin(currentUser);
  const role: UserRole = isAdmin ? 'admin' : (currentUser?.role || 'patient');
  const isSupabaseLive = isSupabaseConfigured;

  // Interventions library (Dynamic doctor uploads - reset cleanly for fresh doctor management)
  const [interventions, setInterventions] = useState<InterventionVideo[]>(() => {
    // One-time client purge of old cached videos across all devices
    if (!localStorage.getItem('rmc_interventions_reset_v3')) {
      localStorage.removeItem('rmc_interventions');
      localStorage.removeItem('rmc_unlocked_videos');
      localStorage.setItem('rmc_interventions_reset_v3', 'true');
      return [];
    }

    const saved = localStorage.getItem('rmc_interventions');
    if (saved) {
      try {
        const parsed: InterventionVideo[] = JSON.parse(saved);
        return parsed.filter((v) => !DUMMY_VIDEO_IDS.has(v.id));
      } catch (e) {
        return [];
      }
    }
    return [];
  });

  // PINs (Dynamic doctor keys)
  const [pins, setPins] = useState<AccessPin[]>(() => {
    const saved = localStorage.getItem('rmc_pins');
    if (saved) {
      try {
        const parsed: AccessPin[] = JSON.parse(saved);
        return parsed.filter((p) => !DUMMY_PIN_IDS.has(p.id));
      } catch (e) {
        return [];
      }
    }
    return [];
  });

  // Active unlocked PIN
  const [activeUnlockedPin, setActiveUnlockedPin] = useState<AccessPin | null>(() => {
    const saved = localStorage.getItem('rmc_active_pin');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (parsed && !DUMMY_PIN_IDS.has(parsed.id)) return parsed;
      } catch (e) {}
    }
    return null;
  });

  // Unlocked video IDs
  const [unlockedVideoIds, setUnlockedVideoIds] = useState<string[]>(() => {
    const saved = localStorage.getItem('rmc_unlocked_videos');
    if (saved) {
      try {
        const parsed: string[] = JSON.parse(saved);
        return parsed.filter((id) => !DUMMY_VIDEO_IDS.has(id));
      } catch (e) {
        return [];
      }
    }
    return [];
  });

  // Appointments (Dynamic patient bookings & doctor roster)
  const [appointments, setAppointments] = useState<Appointment[]>(() => {
    const saved = localStorage.getItem('rmc_appointments');
    if (saved) {
      try {
        const parsed: Appointment[] = JSON.parse(saved);
        return parsed.filter((apt) => !DUMMY_APPOINTMENT_IDS.has(apt.id));
      } catch (e) {
        return [];
      }
    }
    return [];
  });

  // Articles (Dynamic doctor psychoeducation)
  const [articles, setArticles] = useState<BlogArticle[]>(() => {
    const saved = localStorage.getItem('rmc_articles');
    if (saved) {
      try {
        const parsed: BlogArticle[] = JSON.parse(saved);
        return parsed.filter((a) => !DUMMY_ARTICLE_IDS.has(a.id));
      } catch (e) {
        return [];
      }
    }
    return [];
  });

  // Words & Moments Gallery
  const [moments, setMoments] = useState<WordMoment[]>(() => {
    const saved = localStorage.getItem('rmc_moments');
    if (saved) {
      try {
        const parsed: WordMoment[] = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      } catch (e) {
        return INITIAL_MOMENTS;
      }
    }
    return INITIAL_MOMENTS;
  });

  // Local booking IDs created on this browser (matches appointments & notifications even before login)
  const [localBookingIds, setLocalBookingIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(MY_BOOKINGS_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  // Notifications (Persistent + Cloud-synced; per-viewer read/dismissed tracking prevents shared broadcast collisions)
  const [rawNotifications, setRawNotifications] = useState<SystemNotification[]>(() => {
    try {
      const saved = localStorage.getItem(NOTIFS_KEY);
      if (saved) {
        const parsed: SystemNotification[] = JSON.parse(saved);
        return parsed.filter(isCleanNotification);
      }
    } catch {}
    return [];
  });

  const viewerStorageKey = getViewerKey(currentUser);
  const [readNotifIds, setReadNotifIds] = useState<string[]>(() =>
    readIdList(`${READ_NOTIFS_KEY_PREFIX}${getViewerKey(currentUser)}`)
  );
  const [dismissedNotifIds, setDismissedNotifIds] = useState<string[]>(() =>
    readIdList(`${DISMISSED_NOTIFS_KEY_PREFIX}${getViewerKey(currentUser)}`)
  );

  // Registered patient & clinic users directory (for individual Doctor targeting)
  const [registeredUsers, setRegisteredUsers] = useState<User[]>([]);

  // Global delete confirmation dialog state
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogOptions | null>(null);
  const requestConfirm = useCallback((options: ConfirmDialogOptions) => {
    setConfirmDialog(options);
  }, []);
  const closeConfirmDialog = useCallback(() => {
    setConfirmDialog(null);
  }, []);

  // Real-time & sync health telemetry
  const [lastAppointmentsSyncAt, setLastAppointmentsSyncAt] = useState<string | null>(null);
  const [appointmentSyncError, setAppointmentSyncError] = useState<string | null>(null);
  const [notificationSyncError, setNotificationSyncError] = useState<string | null>(null);
  const [pendingSyncCount, setPendingSyncCount] = useState<number>(() => getPendingAptIds().length);
  const [realtimeStatus, setRealtimeStatus] = useState<'connecting' | 'connected' | 'polling'>('connecting');
  const [liveToast, setLiveToast] = useState<LiveToastAlert | null>(null);
  const [soundAlertsEnabled, setSoundAlertsEnabled] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(SOUND_ALERTS_KEY);
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });

  // Refs to prevent stale closures inside Realtime & background sync callbacks
  const isAdminRef = useRef(isAdmin);
  isAdminRef.current = isAdmin;
  const currentUserRef = useRef(currentUser);
  currentUserRef.current = currentUser;
  const soundAlertsRef = useRef(soundAlertsEnabled);
  soundAlertsRef.current = soundAlertsEnabled;
  const appointmentsRef = useRef(appointments);
  appointmentsRef.current = appointments;
  const localBookingIdsRef = useRef(localBookingIds);
  localBookingIdsRef.current = localBookingIds;
  const readNotifSetRef = useRef<Set<string>>(new Set(readNotifIds));
  readNotifSetRef.current = new Set(readNotifIds);
  const dismissedNotifSetRef = useRef<Set<string>>(new Set(dismissedNotifIds));
  dismissedNotifSetRef.current = new Set(dismissedNotifIds);
  const deletedAptIdsRef = useRef<Set<string>>(new Set());
  const deletedNotifIdsRef = useRef<Set<string>>(new Set());
  const deletedVideoIdsRef = useRef<Set<string>>(new Set());
  const deletedMomentIdsRef = useRef<Set<string>>(new Set());
  const deletedPinIdsRef = useRef<Set<string>>(new Set());
  const realtimeChannelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const isSyncingAptsRef = useRef(false);
  const isSyncingNotifsRef = useRef(false);
  const initialAptsSyncedRef = useRef(false);
  const initialNotifsSyncedRef = useRef(false);
  const seenAptIdsRef = useRef<Set<string>>(new Set(appointments.map((a) => a.id)));
  const seenNotifIdsRef = useRef<Set<string>>(new Set(rawNotifications.map((n) => n.id)));
  const toastTimerRef = useRef<number | null>(null);

  const dismissLiveToast = useCallback(() => {
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setLiveToast(null);
  }, []);

  const showLiveToast = useCallback((alert: LiveToastAlert) => {
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    setLiveToast(alert);
    toastTimerRef.current = window.setTimeout(() => {
      setLiveToast(null);
    }, 9000);
  }, []);

  const broadcastLiveEvent = useCallback((event: string, payload: Record<string, any>) => {
    if (!isSupabaseConfigured || !realtimeChannelRef.current) return;
    try {
      realtimeChannelRef.current.send({
        type: 'broadcast',
        event,
        payload
      }).catch(() => {});
    } catch {
      // ignore broadcast fallback errors
    }
  }, []);

  // Modal states
  const [pinModalOpen, setPinModalOpen] = useState(false);
  const [bookingModalOpen, setBookingModalOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<'signin' | 'signup'>('signin');
  const [activeVideo, setActiveVideo] = useState<InterventionVideo | null>(null);
  const [activeArticle, setActiveArticle] = useState<BlogArticle | null>(null);

  const openAuthModal = (mode: 'signin' | 'signup' = 'signin') => {
    setAuthModalMode(mode);
    setAuthModalOpen(true);
  };

  // Switch per-user read/dismissed lists cleanly whenever user logs in/out or changes account
  useEffect(() => {
    setReadNotifIds(readIdList(`${READ_NOTIFS_KEY_PREFIX}${viewerStorageKey}`));
    setDismissedNotifIds(readIdList(`${DISMISSED_NOTIFS_KEY_PREFIX}${viewerStorageKey}`));
  }, [viewerStorageKey]);

  // Sync to localStorage
  useEffect(() => {
    if (currentUser) {
      localStorage.setItem('rmc_current_user', JSON.stringify(currentUser));
    }
  }, [currentUser]);

  useEffect(() => {
    localStorage.setItem('rmc_interventions', JSON.stringify(interventions));
  }, [interventions]);

  useEffect(() => {
    localStorage.setItem('rmc_pins', JSON.stringify(pins));
  }, [pins]);

  useEffect(() => {
    localStorage.setItem('rmc_active_pin', JSON.stringify(activeUnlockedPin));
  }, [activeUnlockedPin]);

  useEffect(() => {
    localStorage.setItem('rmc_unlocked_videos', JSON.stringify(unlockedVideoIds));
  }, [unlockedVideoIds]);

  useEffect(() => {
    localStorage.setItem('rmc_appointments', JSON.stringify(appointments));
  }, [appointments]);

  useEffect(() => {
    localStorage.setItem('rmc_articles', JSON.stringify(articles));
  }, [articles]);

  useEffect(() => {
    localStorage.setItem('rmc_moments', JSON.stringify(moments));
  }, [moments]);

  useEffect(() => {
    localStorage.setItem(NOTIFS_KEY, JSON.stringify(rawNotifications));
  }, [rawNotifications]);

  useEffect(() => {
    localStorage.setItem(`${READ_NOTIFS_KEY_PREFIX}${viewerStorageKey}`, JSON.stringify(readNotifIds));
  }, [readNotifIds, viewerStorageKey]);

  useEffect(() => {
    localStorage.setItem(`${DISMISSED_NOTIFS_KEY_PREFIX}${viewerStorageKey}`, JSON.stringify(dismissedNotifIds));
  }, [dismissedNotifIds, viewerStorageKey]);

  useEffect(() => {
    localStorage.setItem(MY_BOOKINGS_KEY, JSON.stringify(localBookingIds));
  }, [localBookingIds]);

  useEffect(() => {
    localStorage.setItem(SOUND_ALERTS_KEY, String(soundAlertsEnabled));
  }, [soundAlertsEnabled]);

  const isPatientScopedNotif = useCallback(
    (n: SystemNotification): boolean => {
      // Strictly exclude Doctor-only alerts and leaked shared legacy guest rows
      if (
        n.title === 'New Patient Booking' ||
        n.userId === '32d5ebbd-476a-4199-b9fe-4c2410ffa230' ||
        n.userId === 'admin' ||
        n.userId === 'doctor' ||
        n.userId === 'guest'
      ) {
        return false;
      }

      const user = currentUserRef.current;
      const targetLower = (n.userId || '').toLowerCase().trim();
      const devId = getClientDeviceId();

      // Clinic-wide broadcasts go to patients/visitors (but never PIN codes)
      if (n.userId === 'all') {
        return n.type !== 'pin';
      }

      if (user) {
        // Logged-in patient strictly sees ONLY notifications belonging to their exact account or bookings
        const userEmail = (user.email || '').toLowerCase().trim();
        const userPhoneTail = (user.phone || '').replace(/\D/g, '').slice(-10);

        if (user.id && n.userId === user.id) return true;
        if (userEmail && targetLower === userEmail) return true;

        const matchedApt = appointmentsRef.current.some((apt) => {
          const sameUserApt =
            (user.id && apt.patientId === user.id) ||
            (userEmail &&
              apt.patientEmail &&
              apt.patientEmail.toLowerCase().trim() === userEmail &&
              apt.patientEmail.toLowerCase().trim() !== 'patient@realitymindclinic.com' &&
              apt.patientEmail.toLowerCase().trim() !== 'patient@realitymind.com') ||
            (userPhoneTail.length >= 10 && apt.patientPhone?.replace(/\D/g, '').slice(-10) === userPhoneTail);
          if (!sameUserApt) return false;
          return (
            n.userId === apt.patientId ||
            n.userId === apt.id ||
            (apt.patientEmail && targetLower === apt.patientEmail.toLowerCase().trim()) ||
            n.message.includes(`[${apt.id}]`)
          );
        });
        return matchedApt;
      }

      // Unauthenticated visitor sees ONLY notifications targeted to this specific browser device or its guest bookings
      if (n.userId === devId) return true;
      if (localBookingIdsRef.current.includes(n.userId) || localBookingIdsRef.current.includes(n.id)) {
        return true;
      }
      return false;
    },
    []
  );

  const isVisibleNotification = useCallback(
    (n: SystemNotification): boolean => {
      if (dismissedNotifSetRef.current.has(n.id) || deletedNotifIdsRef.current.has(n.id)) return false;
      if (isAdminRef.current) {
        // Doctor ONLY sees Doctor-addressed alerts (never another patient's personal notifications or patient broadcasts)
        const docId = currentUserRef.current?.id;
        return (
          n.title === 'New Patient Booking' ||
          n.userId === '32d5ebbd-476a-4199-b9fe-4c2410ffa230' ||
          n.userId === 'admin' ||
          n.userId === 'doctor' ||
          (Boolean(docId) && n.userId === docId)
        );
      }
      return isPatientScopedNotif(n);
    },
    [isPatientScopedNotif]
  );

  const syncAppointmentsFromCloud = useCallback(async () => {
    if (!isSupabaseConfigured || isSyncingAptsRef.current) return;
    isSyncingAptsRef.current = true;
    try {
      const { data: dbAppointments, error: fetchError } = await dbService.getAppointmentsWithStatus();
      if (dbAppointments === null) {
        if (fetchError) setAppointmentSyncError(fetchError);
        return;
      }

      setAppointmentSyncError(null);
      setLastAppointmentsSyncAt(new Date().toISOString());

      const cleanServer = dbAppointments.filter(
        (a) => !DUMMY_APPOINTMENT_IDS.has(a.id) && !deletedAptIdsRef.current.has(a.id)
      );
      const serverIdSet = new Set(cleanServer.map((a) => a.id));

      // Rescue & sync any locally-stored bookings not yet uploaded to Supabase
      const rescueDone = localStorage.getItem(APT_RESCUE_DONE_KEY) === 'true';
      const pendingSet = new Set(getPendingAptIds());

      let localAppointments: Appointment[] = [];
      try {
        const raw = localStorage.getItem('rmc_appointments');
        if (raw) localAppointments = JSON.parse(raw);
      } catch {}

      const toSync = localAppointments.filter(
        (a) =>
          !serverIdSet.has(a.id) &&
          !DUMMY_APPOINTMENT_IDS.has(a.id) &&
          !deletedAptIdsRef.current.has(a.id) &&
          Boolean(a.patientName && a.date) &&
          (pendingSet.has(a.id) || !rescueDone)
      );

      const syncedNow: Appointment[] = [];
      const stillPending: Appointment[] = [];

      await Promise.all(
        toSync.map(async (apt) => {
          const res = await dbService.createAppointmentDetailed(apt);
          if (res.success) {
            removePendingAptId(apt.id);
            syncedNow.push(apt);
          } else {
            addPendingAptId(apt.id);
            stillPending.push(apt);
            if (res.error) setAppointmentSyncError(res.error);
          }
        })
      );

      if (!rescueDone) {
        localStorage.setItem(APT_RESCUE_DONE_KEY, 'true');
      }

      cleanServer.forEach((a) => {
        if (pendingSet.has(a.id)) removePendingAptId(a.id);
      });
      setPendingSyncCount(getPendingAptIds().length);

      const byId = new Map<string, Appointment>();
      for (const a of [...syncedNow, ...stillPending, ...cleanServer]) {
        byId.set(a.id, a);
      }
      const merged = Array.from(byId.values()).sort(
        (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
      );

      // Trigger real-time Doctor alert when a genuinely new appointment arrives from the cloud
      if (initialAptsSyncedRef.current && isAdminRef.current) {
        const newlyArrived = merged.find((a) => !seenAptIdsRef.current.has(a.id));
        if (newlyArrived) {
          showLiveToast({
            id: newlyArrived.id,
            title: 'New Patient Appointment Booked!',
            message: `${newlyArrived.patientName} (${newlyArrived.patientPhone}) · ${newlyArrived.date} at ${newlyArrived.timeSlot}`,
            kind: 'appointment',
            appointment: newlyArrived,
            link: '/admin?tab=appointments'
          });
          if (soundAlertsRef.current) playNotificationChime();
          triggerBrowserNotification(
            'New Appointment — Reality Mind Clinic',
            `${newlyArrived.patientName} booked for ${newlyArrived.date} at ${newlyArrived.timeSlot}`
          );
        }
      }

      merged.forEach((a) => seenAptIdsRef.current.add(a.id));
      initialAptsSyncedRef.current = true;
      setAppointments(merged);
    } catch (e: any) {
      console.warn('Failed syncing appointments from Supabase:', e);
      setAppointmentSyncError(e?.message || 'Appointment sync failed');
    } finally {
      isSyncingAptsRef.current = false;
    }
  }, [showLiveToast]);

  const syncNotificationsFromCloud = useCallback(async () => {
    if (!isSupabaseConfigured || isSyncingNotifsRef.current) return;
    isSyncingNotifsRef.current = true;
    try {
      const { data: dbNotifs, error: fetchError } = await dbService.getNotificationsWithStatus();
      if (dbNotifs === null) {
        if (fetchError) setNotificationSyncError(fetchError);
        return;
      }

      setNotificationSyncError(null);

      const cleanServer = dbNotifs.filter(
        (n) => isCleanNotification(n) && !deletedNotifIdsRef.current.has(n.id)
      );
      const serverIds = new Set(cleanServer.map((n) => n.id));
      const pendingSet = new Set(getPendingNotifIds());

      // Retry only genuinely pending local notifications created on this browser
      let savedLocal: SystemNotification[] = [];
      try {
        const raw = localStorage.getItem(NOTIFS_KEY);
        if (raw) savedLocal = JSON.parse(raw);
      } catch {}

      const toSync = savedLocal.filter(
        (n) =>
          !serverIds.has(n.id) &&
          pendingSet.has(n.id) &&
          !deletedNotifIdsRef.current.has(n.id) &&
          isCleanNotification(n)
      );

      const syncedNow: SystemNotification[] = [];
      const stillPending: SystemNotification[] = [];

      await Promise.all(
        toSync.map(async (n) => {
          const res = await dbService.createNotificationDetailed(n);
          if (res.success) {
            removePendingNotifId(n.id);
            syncedNow.push(n);
          } else {
            stillPending.push(n);
            if (res.error) setNotificationSyncError(res.error);
          }
        })
      );

      cleanServer.forEach((n) => {
        if (pendingSet.has(n.id)) removePendingNotifId(n.id);
      });

      const byId = new Map<string, SystemNotification>();
      for (const n of [...syncedNow, ...stillPending, ...cleanServer]) {
        byId.set(n.id, n);
      }
      const combined = Array.from(byId.values());

      if (initialNotifsSyncedRef.current) {
        const freshForViewer = combined.find((n) => {
          if (
            seenNotifIdsRef.current.has(n.id) ||
            n.read ||
            readNotifSetRef.current.has(n.id)
          ) {
            return false;
          }
          return isVisibleNotification(n);
        });

        if (freshForViewer && (!isAdminRef.current || freshForViewer.title !== 'New Patient Booking')) {
          showLiveToast({
            id: freshForViewer.id,
            title: freshForViewer.title,
            message: freshForViewer.message,
            kind: 'notification',
            link: isAdminRef.current ? '/admin?tab=broadcast' : '/patient-portal?tab=notifications'
          });
          if (soundAlertsRef.current) playNotificationChime();
          triggerBrowserNotification(freshForViewer.title, freshForViewer.message);
        }
      }

      combined.forEach((n) => seenNotifIdsRef.current.add(n.id));
      initialNotifsSyncedRef.current = true;
      setRawNotifications(combined);
    } catch (e: any) {
      console.warn('Failed syncing notifications from Supabase:', e);
      setNotificationSyncError(e?.message || 'Notification sync failed');
    } finally {
      isSyncingNotifsRef.current = false;
    }
  }, [isVisibleNotification, showLiveToast]);

  // ==========================================
  // INITIALIZE SUPABASE SESSION & DATABASE SYNC
  // ==========================================
  useEffect(() => {
    if (!isSupabaseConfigured) return;

    // 1. Initial auth listener & session restore
    const restoreSession = async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (session?.user) {
          const profile = await dbService.getProfile(session.user.id);
          const emailLower = (session.user.email || '').toLowerCase().trim();
          const fallbackRole: UserRole =
            (session.user.user_metadata?.role as UserRole) ||
            (emailLower === 'realitymindclinic@gmail.com' || emailLower === 'doctor@realitymindclinic.com'
              ? 'admin'
              : 'patient');
          const resolvedRole: UserRole = profile?.role || fallbackRole;

          const activeUser: User = {
            id: session.user.id,
            email: session.user.email || '',
            name:
              profile?.name ||
              session.user.user_metadata?.name ||
              (session.user.email ? session.user.email.split('@')[0] : 'User'),
            phone: profile?.phone || session.user.user_metadata?.phone || '',
            role: resolvedRole,
            avatar: profile?.avatar,
            createdAt: profile?.createdAt || session.user.created_at || new Date().toISOString(),
            unlockedVideoIds: profile?.unlockedVideoIds || []
          };

          currentUserRef.current = activeUser;
          isAdminRef.current = isUserAdmin(activeUser);
          setCurrentUser(activeUser);
          localStorage.setItem('rmc_current_user', JSON.stringify(activeUser));

          if (activeUser.role === 'admin' || activeUser.role === 'psychologist') {
            setUnlockedVideoIds(interventions.map((v) => v.id));
          } else if (activeUser.unlockedVideoIds && activeUser.unlockedVideoIds.length > 0) {
            setUnlockedVideoIds(activeUser.unlockedVideoIds);
          }
        } else {
          // If Supabase has no active session, restore whatever authenticated user is cached in localStorage
          const saved = localStorage.getItem('rmc_current_user');
          if (saved) {
            try {
              const parsed: User = JSON.parse(saved);
              if (parsed && parsed.email) {
                currentUserRef.current = parsed;
                isAdminRef.current = isUserAdmin(parsed);
                setCurrentUser(parsed);
                if (isUserAdmin(parsed)) {
                  setUnlockedVideoIds(interventions.map((v) => v.id));
                } else if (parsed.unlockedVideoIds && parsed.unlockedVideoIds.length > 0) {
                  setUnlockedVideoIds(parsed.unlockedVideoIds);
                }
              }
            } catch (e) {
              console.warn('Could not restore cached session:', e);
            }
          }
        }
      } catch (err) {
        console.warn('Supabase session load error:', err);
      }
    };

    restoreSession();

    const { data: authListener } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (session?.user) {
        const profile = await dbService.getProfile(session.user.id);
        const emailLower = (session.user.email || '').toLowerCase().trim();
        const fallbackRole: UserRole =
          (session.user.user_metadata?.role as UserRole) ||
          (emailLower === 'realitymindclinic@gmail.com' || emailLower === 'doctor@realitymindclinic.com'
            ? 'admin'
            : 'patient');
        const resolvedRole: UserRole = profile?.role || fallbackRole;

        const activeUser: User = {
          id: session.user.id,
          email: session.user.email || '',
          name:
            profile?.name ||
            session.user.user_metadata?.name ||
            (session.user.email ? session.user.email.split('@')[0] : 'User'),
          phone: profile?.phone || session.user.user_metadata?.phone || '',
          role: resolvedRole,
          avatar: profile?.avatar,
          createdAt: profile?.createdAt || session.user.created_at || new Date().toISOString(),
          unlockedVideoIds: profile?.unlockedVideoIds || []
        };

        currentUserRef.current = activeUser;
        isAdminRef.current = isUserAdmin(activeUser);
        initialNotifsSyncedRef.current = false;
        seenNotifIdsRef.current.clear();
        setLiveToast(null);
        setCurrentUser(activeUser);
        localStorage.setItem('rmc_current_user', JSON.stringify(activeUser));

        if (isUserAdmin(activeUser)) {
          setUnlockedVideoIds(interventions.map((v) => v.id));
          dbService.getProfiles().then((p) => p && setRegisteredUsers(p)).catch(() => {});
        } else {
          setUnlockedVideoIds(activeUser.unlockedVideoIds || []);
        }

        // Refresh protected/user-scoped records immediately upon sign-in
        syncAppointmentsFromCloud();
        syncNotificationsFromCloud();
      } else if (event === 'SIGNED_OUT') {
        // If explicit sign out event, check if current user is an active direct/offline admin
        const saved = localStorage.getItem('rmc_current_user');
        if (saved) {
          try {
            const parsed = JSON.parse(saved);
            const emailLower = (parsed?.email || '').toLowerCase().trim();
            if (emailLower === 'realitymindclinic@gmail.com' || emailLower === 'doctor@realitymindclinic.com') {
              return;
            }
          } catch {}
        }
        currentUserRef.current = null;
        isAdminRef.current = false;
        initialNotifsSyncedRef.current = false;
        seenNotifIdsRef.current.clear();
        setLiveToast(null);
        setCurrentUser(null);
        localStorage.removeItem('rmc_current_user');
        localStorage.removeItem('rmc_active_pin');
        localStorage.removeItem(MY_BOOKINGS_KEY);
        setLocalBookingIds([]);
        setUnlockedVideoIds([]);
        setActiveUnlockedPin(null);
      }
    });

    // 2. Fetch data from Supabase DB
    const loadSupabaseData = async () => {
      try {
        const [dbInterventions, , dbPins, dbArticles, , dbMoments, dbProfiles] = await Promise.all([
          dbService.getInterventions(),
          syncAppointmentsFromCloud(),
          dbService.getPins(),
          dbService.getArticles(),
          syncNotificationsFromCloud(),
          dbService.getMoments(),
          dbService.getProfiles()
        ]);

        if (dbProfiles) {
          setRegisteredUsers(dbProfiles);
        }

        if (dbInterventions !== null) {
          const cleanInterventions = dbInterventions.filter(
            (v) => !DUMMY_VIDEO_IDS.has(v.id) && !deletedVideoIdsRef.current.has(v.id)
          );
          const serverIdSet = new Set(cleanInterventions.map((v) => v.id));
          const pendingVideoSet = new Set(getPendingVideoIds());

          const savedLocal = localStorage.getItem('rmc_interventions');
          let localVideos: InterventionVideo[] = [];
          if (savedLocal) {
            try {
              localVideos = JSON.parse(savedLocal);
            } catch {}
          }

          // Push ONLY pending videos created on this browser, never already-deleted videos from cache
          const pendingLocal = localVideos.filter(
            (v) =>
              !serverIdSet.has(v.id) &&
              pendingVideoSet.has(v.id) &&
              !deletedVideoIdsRef.current.has(v.id) &&
              !DUMMY_VIDEO_IDS.has(v.id) &&
              v.title
          );

          if (pendingLocal.length > 0) {
            pendingLocal.forEach((v) => {
              dbService.createIntervention(v).then((ok) => {
                if (ok) removePendingVideoId(v.id);
              }).catch(console.warn);
            });
          }

          cleanInterventions.forEach((v) => {
            if (pendingVideoSet.has(v.id)) removePendingVideoId(v.id);
          });

          setInterventions([...cleanInterventions, ...pendingLocal]);
        }

        if (dbPins !== null) {
          const cleanPins = dbPins.filter(
            (p) => !DUMMY_PIN_IDS.has(p.id) && !deletedPinIdsRef.current.has(p.id)
          );
          const serverPinIds = new Set(cleanPins.map((p) => p.id));
          const pendingPinSet = new Set(getPendingPinIds());

          let localPins: AccessPin[] = [];
          try {
            const raw = localStorage.getItem('rmc_pins');
            if (raw) localPins = JSON.parse(raw);
          } catch {}

          const pendingLocalPins = localPins.filter(
            (p) => !serverPinIds.has(p.id) && pendingPinSet.has(p.id) && !deletedPinIdsRef.current.has(p.id)
          );
          if (pendingLocalPins.length > 0) {
            pendingLocalPins.forEach((p) => {
              dbService.createPin(p).then((ok) => {
                if (ok) removePendingPinId(p.id);
              }).catch(console.warn);
            });
          }
          cleanPins.forEach((p) => {
            if (pendingPinSet.has(p.id)) removePendingPinId(p.id);
          });

          setPins([...cleanPins, ...pendingLocalPins]);
        }

        if (dbArticles !== null) {
          const cleanArticles = dbArticles.filter((a) => !DUMMY_ARTICLE_IDS.has(a.id));
          setArticles(cleanArticles);
        }

        if (dbMoments !== null) {
          const serverMoments = dbMoments.filter((m) => !deletedMomentIdsRef.current.has(m.id));
          const serverIdSet = new Set(serverMoments.map((m) => m.id));
          const pendingMomentSet = new Set(getPendingMomentIds());

          const savedLocal = localStorage.getItem('rmc_moments');
          let localMoments: WordMoment[] = [];
          if (savedLocal) {
            try {
              localMoments = JSON.parse(savedLocal);
            } catch {}
          }

          const pendingLocal = localMoments.filter(
            (m) =>
              !serverIdSet.has(m.id) &&
              pendingMomentSet.has(m.id) &&
              !deletedMomentIdsRef.current.has(m.id) &&
              m.imageUrl &&
              m.caption
          );

          if (pendingLocal.length > 0) {
            pendingLocal.forEach((m) => {
              dbService.createMoment(m).then((ok) => {
                if (ok) removePendingMomentId(m.id);
              }).catch(console.warn);
            });
          }

          serverMoments.forEach((m) => {
            if (pendingMomentSet.has(m.id)) removePendingMomentId(m.id);
          });

          const mergedMoments = [...serverMoments, ...pendingLocal];
          const momentsSeeded = localStorage.getItem('rmc_moments_seeded') === 'true';
          if (mergedMoments.length > 0) {
            localStorage.setItem('rmc_moments_seeded', 'true');
            setMoments(mergedMoments);
          } else if (!momentsSeeded && deletedMomentIdsRef.current.size === 0) {
            localStorage.setItem('rmc_moments_seeded', 'true');
            setMoments(INITIAL_MOMENTS);
            INITIAL_MOMENTS.forEach((m) => dbService.createMoment(m).catch(console.warn));
          } else {
            setMoments([]);
          }
        }
      } catch (e) {
        console.warn('Failed loading data from Supabase tables:', e);
      }
    };

    loadSupabaseData();

    // 3. Realtime CDC subscription: sync videos dynamically across all devices
    const channel = supabase
      .channel('public:interventions')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'interventions' },
        async () => {
          const fresh = await dbService.getInterventions();
          if (fresh) {
            setInterventions(
              fresh.filter((v) => !DUMMY_VIDEO_IDS.has(v.id) && !deletedVideoIdsRef.current.has(v.id))
            );
          }
        }
      )
      .subscribe();

    // 4. Realtime CDC subscription: sync appointments, notifications & pins
    const appointmentsChannel = supabase
      .channel('public:appointments_sync')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'appointments' },
        async () => {
          await syncAppointmentsFromCloud();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'notifications' },
        async () => {
          await syncNotificationsFromCloud();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'access_pins' },
        async () => {
          const freshPins = await dbService.getPins();
          if (freshPins) {
            setPins(freshPins.filter((p) => !DUMMY_PIN_IDS.has(p.id) && !deletedPinIdsRef.current.has(p.id)));
          }
        }
      )
      .subscribe();

    // 5. Realtime Broadcast PubSub (instant cross-device updates even without Postgres Replication toggled on)
    const liveBroadcastChannel = supabase
      .channel('rmc-live-events', {
        config: { broadcast: { self: false } }
      })
      .on('broadcast', { event: 'appointment_created' }, async ({ payload }) => {
        const incoming = payload?.appointment as Appointment | undefined;
        if (incoming?.id && !deletedAptIdsRef.current.has(incoming.id)) {
          setAppointments((prev) => {
            if (prev.some((a) => a.id === incoming.id)) return prev;
            return [incoming, ...prev];
          });
          if (!seenAptIdsRef.current.has(incoming.id) && isAdminRef.current) {
            seenAptIdsRef.current.add(incoming.id);
            showLiveToast({
              id: incoming.id,
              title: 'New Patient Appointment Booked!',
              message: `${incoming.patientName} (${incoming.patientPhone}) · ${incoming.date} at ${incoming.timeSlot}`,
              kind: 'appointment',
              appointment: incoming,
              link: '/admin?tab=appointments'
            });
            if (soundAlertsRef.current) playNotificationChime();
            triggerBrowserNotification(
              'New Appointment — Reality Mind Clinic',
              `${incoming.patientName} booked for ${incoming.date} at ${incoming.timeSlot}`
            );
          }
        }
        await syncAppointmentsFromCloud();
      })
      .on('broadcast', { event: 'appointment_updated' }, async ({ payload }) => {
        if (payload?.id && payload?.status) {
          setAppointments((prev) =>
            prev.map((apt) => (apt.id === payload.id ? { ...apt, status: payload.status } : apt))
          );
        }
        await syncAppointmentsFromCloud();
      })
      .on('broadcast', { event: 'appointment_deleted' }, ({ payload }) => {
        if (payload?.id) {
          deletedAptIdsRef.current.add(payload.id);
          removePendingAptId(payload.id);
          setAppointments((prev) => prev.filter((apt) => apt.id !== payload.id));
        }
      })
      .on('broadcast', { event: 'intervention_deleted' }, ({ payload }) => {
        if (payload?.id) {
          deletedVideoIdsRef.current.add(payload.id);
          removePendingVideoId(payload.id);
          setInterventions((prev) => prev.filter((v) => v.id !== payload.id));
        }
      })
      .on('broadcast', { event: 'pin_deleted' }, ({ payload }) => {
        if (payload?.id) {
          deletedPinIdsRef.current.add(payload.id);
          removePendingPinId(payload.id);
          setPins((prev) => prev.filter((p) => p.id !== payload.id));
        }
      })
      .on('broadcast', { event: 'article_deleted' }, ({ payload }) => {
        if (payload?.id) {
          setArticles((prev) => prev.filter((a) => a.id !== payload.id));
        }
      })
      .on('broadcast', { event: 'moment_deleted' }, ({ payload }) => {
        if (payload?.id) {
          deletedMomentIdsRef.current.add(payload.id);
          removePendingMomentId(payload.id);
          setMoments((prev) => prev.filter((m) => m.id !== payload.id));
        }
      })
      .on('broadcast', { event: 'notification_created' }, async ({ payload }) => {
        const incomingNotif = payload?.notification as SystemNotification | undefined;
        if (incomingNotif?.id && isCleanNotification(incomingNotif) && !deletedNotifIdsRef.current.has(incomingNotif.id)) {
          setRawNotifications((prev) => {
            if (prev.some((n) => n.id === incomingNotif.id)) return prev;
            return [incomingNotif, ...prev];
          });

          if (
            isVisibleNotification(incomingNotif) &&
            !seenNotifIdsRef.current.has(incomingNotif.id)
          ) {
            seenNotifIdsRef.current.add(incomingNotif.id);
            showLiveToast({
              id: incomingNotif.id,
              title: incomingNotif.title,
              message: incomingNotif.message,
              kind: 'notification',
              link: isAdminRef.current
                ? incomingNotif.type === 'appointment'
                  ? '/admin?tab=appointments'
                  : '/admin?tab=broadcast'
                : '/patient-portal?tab=notifications'
            });
            if (soundAlertsRef.current) playNotificationChime();
            triggerBrowserNotification(incomingNotif.title, incomingNotif.message);
          }
        }
        await syncNotificationsFromCloud();
      })
      .on('broadcast', { event: 'notification_deleted' }, ({ payload }) => {
        if (payload?.id) {
          deletedNotifIdsRef.current.add(payload.id);
          removePendingNotifId(payload.id);
          setRawNotifications((prev) => prev.filter((n) => n.id !== payload.id));
        }
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          setRealtimeStatus('connected');
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          setRealtimeStatus('polling');
        }
      });

    realtimeChannelRef.current = liveBroadcastChannel;

    // 6. Realtime subscription: sync words & moments dynamically across all devices
    const syncMomentsFromCloud = async () => {
      const freshMoments = await dbService.getMoments();
      if (freshMoments !== null) {
        const pendingIds = new Set(getPendingMomentIds());
        setMoments((prev) => {
          const clean = freshMoments.filter((m) => !deletedMomentIdsRef.current.has(m.id));
          const serverIds = new Set(clean.map((m) => m.id));
          const unsynced = prev.filter((m) => pendingIds.has(m.id) && !serverIds.has(m.id) && !deletedMomentIdsRef.current.has(m.id));
          return [...unsynced, ...clean];
        });
      }
    };

    const momentsChannel = supabase
      .channel('public:moments_sync')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'moments' },
        syncMomentsFromCloud
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'articles' },
        syncMomentsFromCloud
      )
      .subscribe();

    // 7. Focus, visibility, online recovery & fast adaptive poll so appointments + notifications always stay fresh
    const handleSyncOnActive = () => {
      if (document.visibilityState === 'visible') {
        syncAppointmentsFromCloud();
        syncNotificationsFromCloud();
      }
    };
    window.addEventListener('focus', handleSyncOnActive);
    window.addEventListener('online', handleSyncOnActive);
    document.addEventListener('visibilitychange', handleSyncOnActive);

    const pollInterval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        syncAppointmentsFromCloud();
        syncNotificationsFromCloud();
      }
    }, 5000);

    return () => {
      authListener?.subscription?.unsubscribe();
      supabase.removeChannel(channel);
      supabase.removeChannel(appointmentsChannel);
      supabase.removeChannel(liveBroadcastChannel);
      realtimeChannelRef.current = null;
      supabase.removeChannel(momentsChannel);
      window.removeEventListener('focus', handleSyncOnActive);
      window.removeEventListener('online', handleSyncOnActive);
      document.removeEventListener('visibilitychange', handleSyncOnActive);
      window.clearInterval(pollInterval);
    };
  }, [isVisibleNotification, showLiveToast, syncAppointmentsFromCloud, syncNotificationsFromCloud]);

  const applyAuthenticatedUser = useCallback(
    (resolvedUser: User, refreshCloud: boolean = true) => {
      currentUserRef.current = resolvedUser;
      isAdminRef.current = isUserAdmin(resolvedUser);
      initialNotifsSyncedRef.current = false;
      seenNotifIdsRef.current.clear();
      setLiveToast(null);

      setCurrentUser(resolvedUser);
      localStorage.setItem('rmc_current_user', JSON.stringify(resolvedUser));

      if (isUserAdmin(resolvedUser)) {
        setUnlockedVideoIds(interventions.map((v) => v.id));
        if (isSupabaseConfigured) {
          dbService.getProfiles().then((p) => p && setRegisteredUsers(p)).catch(() => {});
        }
      } else {
        setUnlockedVideoIds(resolvedUser.unlockedVideoIds || []);
      }

      if (refreshCloud) {
        syncAppointmentsFromCloud();
        syncNotificationsFromCloud();
      }
    },
    [interventions, syncAppointmentsFromCloud, syncNotificationsFromCloud]
  );

  const switchRole = (newRole: UserRole) => {
    if (currentUser) {
      const updated: User = {
        ...currentUser,
        role: newRole
      };
      applyAuthenticatedUser(updated, false);
    } else if (newRole === 'admin' || newRole === 'psychologist') {
      applyAuthenticatedUser(DEMO_USERS[0], false);
    }
  };

  const updateUserProfile = async (updates: Partial<User>): Promise<boolean> => {
    if (!currentUser) return false;
    const updated: User = {
      ...currentUser,
      ...updates
    };
    currentUserRef.current = updated;
    isAdminRef.current = isUserAdmin(updated);
    setCurrentUser(updated);
    localStorage.setItem('rmc_current_user', JSON.stringify(updated));

    if (isSupabaseConfigured && currentUser.id) {
      try {
        await dbService.updateProfile(currentUser.id, updates);
      } catch (e) {
        console.warn('Could not sync profile update to Supabase:', e);
      }
    }
    return true;
  };

  const loginAs = (user: User) => {
    applyAuthenticatedUser(user, true);
  };

  const loginWithSupabase = async (
    email: string,
    pass: string
  ): Promise<{ success: boolean; message?: string; role?: UserRole; user?: User }> => {
    if (!isSupabaseConfigured) {
      return { success: false, message: 'Supabase credentials are not configured in .env yet.' };
    }
    try {
      const res = await authService.signIn(email, pass);
      if (res?.user) {
        const profile = await dbService.getProfile(res.user.id);
        const emailLower = (res.user.email || email).toLowerCase().trim();
        const fallbackRole: UserRole =
          (res.user.user_metadata?.role as UserRole) ||
          (emailLower === 'realitymindclinic@gmail.com' || emailLower === 'doctor@realitymindclinic.com'
            ? 'admin'
            : 'patient');
        const resolvedRole: UserRole = profile?.role || fallbackRole;

        const resolvedUser: User = {
          id: res.user.id,
          email: res.user.email || email,
          name:
            profile?.name ||
            res.user.user_metadata?.name ||
            (res.user.email ? res.user.email.split('@')[0] : 'User'),
          phone: profile?.phone || res.user.user_metadata?.phone || '',
          role: resolvedRole,
          avatar: profile?.avatar,
          createdAt: profile?.createdAt || res.user.created_at || new Date().toISOString(),
          unlockedVideoIds: profile?.unlockedVideoIds || []
        };

        applyAuthenticatedUser(resolvedUser, true);

        return { success: true, role: resolvedUser.role, user: resolvedUser };
      }
      return { success: false, message: 'Could not log in with given credentials.' };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Login error occurred.' };
    }
  };

  const signUpWithSupabase = async (
    data: SignUpData
  ): Promise<{ success: boolean; message?: string; role?: UserRole; autoLoggedIn?: boolean; user?: User }> => {
    if (!isSupabaseConfigured) {
      return { success: false, message: 'Supabase credentials are not configured in .env yet.' };
    }
    try {
      const emailLower = data.email.toLowerCase().trim();
      const isDoc =
        emailLower === 'realitymindclinic@gmail.com' ||
        emailLower === 'doctor@realitymindclinic.com';
      const finalRole: UserRole = isDoc ? 'admin' : 'patient';

      const res = await authService.signUp({
        ...data,
        role: finalRole
      });

      if (res?.user) {
        const newUser: User = {
          id: res.user.id,
          email: data.email,
          name: data.name,
          phone: data.phone || '',
          role: finalRole,
          createdAt: res.user.created_at || new Date().toISOString(),
          unlockedVideoIds: []
        };

        if (res.session) {
          applyAuthenticatedUser(newUser, true);
          return {
            success: true,
            autoLoggedIn: true,
            role: finalRole,
            user: newUser,
            message: `Account created successfully as ${finalRole === 'admin' ? 'Doctor / Admin' : 'Patient'}!`
          };
        }

        return {
          success: true,
          autoLoggedIn: false,
          role: finalRole,
          message: 'Account registered! Please check your email to verify your address, then sign in.'
        };
      }
      return { success: false, message: 'Could not complete registration.' };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Registration error occurred.' };
    }
  };

  const logout = async () => {
    if (isSupabaseConfigured) {
      try {
        await authService.signOut();
      } catch (e) {
        console.warn('Sign out error:', e);
      }
    }
    currentUserRef.current = null;
    isAdminRef.current = false;
    initialNotifsSyncedRef.current = false;
    seenNotifIdsRef.current.clear();
    setLiveToast(null);
    setCurrentUser(null);
    localStorage.removeItem('rmc_current_user');
    localStorage.removeItem('rmc_active_pin');
    localStorage.removeItem(MY_BOOKINGS_KEY);
    setLocalBookingIds([]);
    setUnlockedVideoIds([]);
    setActiveUnlockedPin(null);
    syncNotificationsFromCloud();
  };

  const persistNotification = useCallback(
    async (notif: SystemNotification) => {
      seenNotifIdsRef.current.add(notif.id);
      addPendingNotifId(notif.id);
      setRawNotifications((prev) => [notif, ...prev.filter((n) => n.id !== notif.id)]);

      if (isSupabaseConfigured) {
        const res = await dbService.createNotificationDetailed(notif);
        if (res.success) {
          removePendingNotifId(notif.id);
          setNotificationSyncError(null);
        } else if (res.error) {
          setNotificationSyncError(res.error);
        }
        broadcastLiveEvent('notification_created', { notification: notif });
      }
    },
    [broadcastLiveEvent]
  );

  // Verify PIN logic
  const verifyAndUnlockPin = (
    code: string
  ): { success: boolean; message: string; pin?: AccessPin } => {
    const cleanCode = code.trim().toUpperCase();
    const pin = pins.find((p) => p.code.toUpperCase() === cleanCode);

    if (!pin) {
      return { success: false, message: 'Invalid PIN code. Please verify with your Psychologist.' };
    }

    if (pin.status === 'revoked') {
      return { success: false, message: 'This access PIN has been revoked by the Psychologist.' };
    }

    const expiryDate = new Date(pin.expiresAt);
    if (expiryDate < new Date()) {
      return { success: false, message: 'This PIN has expired. Please contact the clinic for a refreshed code.' };
    }

    // Success! Unlock videos
    setActiveUnlockedPin(pin);
    const updatedUnlocked = Array.from(new Set([...unlockedVideoIds, ...pin.assignedVideoIds]));
    setUnlockedVideoIds(updatedUnlocked);

    // If user is logged in, sync unlocked IDs to their profile in Supabase DB
    if (currentUser?.id && isSupabaseConfigured) {
      dbService.updateProfile(currentUser.id, {
        unlockedVideoIds: updatedUnlocked
      }).catch(console.warn);
    }

    const targetNotifUser = currentUser?.id || currentUser?.email || getClientDeviceId();

    // Add private unlock alert strictly for the patient who entered this PIN
    const newNotif: SystemNotification = {
      id: `notif-pinunlock-${Date.now()}`,
      userId: targetNotifUser,
      title: 'Intervention Library Unlocked',
      message: `Access granted for ${pin.assignedVideoIds.length} private clinical videos under PIN ${pin.code}.`,
      date: 'Just now',
      read: false,
      type: 'pin'
    };
    persistNotification(newNotif);

    return {
      success: true,
      message: `PIN accepted! ${pin.assignedVideoIds.length} prescribed intervention sessions unlocked.`,
      pin
    };
  };

  const performCloudDelete = useCallback(
    async (
      id: string,
      cloudDeleteFn: (rowId: string) => Promise<{ success: boolean; error?: string }>,
      broadcastEventName: string
    ): Promise<boolean> => {
      if (!isSupabaseConfigured) return true;
      const res = await cloudDeleteFn(id);
      if (!res.success) {
        console.warn(`Supabase delete failed for ${id}:`, res.error);
        return false;
      }
      broadcastLiveEvent(broadcastEventName, { id });
      return true;
    },
    [broadcastLiveEvent]
  );

  // Generate PIN (Psychologist function)
  const generatePin = (
    patientName: string,
    assignedVideoIds: string[],
    expiryDays: number = 30,
    notes?: string,
    targetPatientId?: string
  ): AccessPin => {
    const randomSuffix = Math.floor(1000 + Math.random() * 9000);
    const code = `RMC-${randomSuffix}`;
    const now = new Date();
    const expiry = new Date();
    expiry.setDate(now.getDate() + expiryDays);

    const cleanTargetId = targetPatientId?.trim();
    const newPin: AccessPin = {
      id: `pin-${Date.now()}`,
      code,
      patientId: cleanTargetId || `pat-${Date.now()}`,
      patientName,
      assignedVideoIds,
      createdAt: now.toISOString(),
      expiresAt: expiry.toISOString(),
      status: 'active',
      issuedBy: currentUser?.name || 'Yehya Hassan (Clinical Lead)',
      notes: notes || 'Assigned tailored clinical guidance'
    };

    addPendingPinId(newPin.id);
    setPins((prev) => [newPin, ...prev]);

    // STRICT PRIVACY: Only send a confidential private notification if targeted at an individual patient
    if (cleanTargetId && cleanTargetId !== 'all') {
      const pinNotif: SystemNotification = {
        id: `notif-pin-${Date.now()}`,
        userId: cleanTargetId,
        title: 'Private Prescription PIN Issued',
        message: `Your confidential access PIN ${newPin.code} has been issued (${assignedVideoIds.length} clinical video sessions assigned). Do not share this code.`,
        date: 'Just now',
        read: false,
        type: 'pin'
      };
      persistNotification(pinNotif);
    }

    if (isSupabaseConfigured) {
      dbService
        .createPin(newPin)
        .then((res) => {
          if (res) removePendingPinId(newPin.id);
        })
        .catch(console.warn);
    }

    return newPin;
  };

  const revokePin = async (pinId: string): Promise<boolean> => {
    if (isSupabaseConfigured) {
      const updated = await dbService.updatePinStatus(pinId, 'revoked');
      if (!updated) return false;
    }

    setPins((prev) =>
      prev.map((p) => (p.id === pinId ? { ...p, status: 'revoked' as const } : p))
    );
    return true;
  };

  const deletePin = async (pinId: string): Promise<boolean> => {
    const deleted = await performCloudDelete(pinId, dbService.deletePinDetailed, 'pin_deleted');
    if (!deleted) return false;
    deletedPinIdsRef.current.add(pinId);
    removePendingPinId(pinId);
    setPins((prev) => prev.filter((p) => p.id !== pinId));
    return true;
  };

  // Book appointment
  const bookAppointment = async (
    appointmentData: Omit<Appointment, 'id' | 'createdAt' | 'status'>
  ): Promise<Appointment & { _cloudSynced?: boolean; _syncError?: string }> => {
    const uniqueDigits = `${Date.now().toString().slice(-4)}${Math.floor(10 + Math.random() * 89)}`;
    const newApt: Appointment = {
      ...appointmentData,
      id: `APT-${uniqueDigits}`,
      createdAt: new Date().toISOString(),
      status: 'confirmed'
    };

    seenAptIdsRef.current.add(newApt.id);
    addPendingAptId(newApt.id);
    setPendingSyncCount(getPendingAptIds().length);
    setAppointments((prev) => [newApt, ...prev.filter((a) => a.id !== newApt.id)]);

    // Remember guest booking ONLY on this specific unauthenticated browser
    if (!currentUserRef.current) {
      setLocalBookingIds((prev) => Array.from(new Set([newApt.id, ...prev].filter(Boolean))));
    }

    // Send private notification strictly to that patient (never generic 'guest') & to Doctor
    const patientNotifTarget =
      newApt.patientId && newApt.patientId !== 'guest'
        ? newApt.patientId
        : newApt.id;

    const notif: SystemNotification = {
      id: `notif-pat-${Date.now()}`,
      userId: patientNotifTarget,
      title: 'Appointment Confirmed',
      message: `Your ${newApt.service} (${newApt.type === 'offline' ? 'In-Clinic at Tak Mohalla Road' : 'Online Call'}) on ${newApt.date} at ${newApt.timeSlot} is confirmed with Yehya Hassan [${newApt.id}].`,
      date: 'Just now',
      read: false,
      type: 'appointment'
    };

    const adminNotif: SystemNotification = {
      id: `notif-doc-${Date.now()}`,
      userId: '32d5ebbd-476a-4199-b9fe-4c2410ffa230',
      title: 'New Patient Booking',
      message: `${newApt.patientName} (${newApt.patientPhone}) booked ${newApt.type === 'offline' ? 'In-Clinic' : 'Online'} slot on ${newApt.date} at ${newApt.timeSlot} [${newApt.id}].`,
      date: 'Just now',
      read: false,
      type: 'appointment'
    };

    seenNotifIdsRef.current.add(notif.id);
    seenNotifIdsRef.current.add(adminNotif.id);
    addPendingNotifId(notif.id);
    addPendingNotifId(adminNotif.id);
    setRawNotifications((prev) => [adminNotif, notif, ...prev]);

    // Persist synchronously to Supabase DB and broadcast live to Doctor/Admin immediately
    let cloudSynced = false;
    let syncError: string | undefined;

    if (isSupabaseConfigured) {
      const [aptResult, patNotifRes, docNotifRes] = await Promise.all([
        dbService.createAppointmentDetailed(newApt),
        dbService.createNotificationDetailed(notif),
        dbService.createNotificationDetailed(adminNotif)
      ]);

      cloudSynced = aptResult.success;
      syncError = aptResult.error;

      if (aptResult.success) {
        removePendingAptId(newApt.id);
        setPendingSyncCount(getPendingAptIds().length);
        setAppointmentSyncError(null);
      } else if (aptResult.error) {
        setAppointmentSyncError(aptResult.error);
      }

      if (patNotifRes.success) removePendingNotifId(notif.id);
      if (docNotifRes.success) removePendingNotifId(adminNotif.id);
      if (!docNotifRes.success && docNotifRes.error) {
        setNotificationSyncError(docNotifRes.error);
      }

      broadcastLiveEvent('appointment_created', { appointment: newApt });
      broadcastLiveEvent('notification_created', { notification: adminNotif });
      broadcastLiveEvent('notification_created', { notification: notif });
    }

    return {
      ...newApt,
      _cloudSynced: cloudSynced,
      _syncError: syncError
    };
  };

  const updateAppointmentStatus = (id: string, status: Appointment['status']) => {
    const targetApt = appointmentsRef.current.find((a) => a.id === id);

    setAppointments((prev) =>
      prev.map((apt) => (apt.id === id ? { ...apt, status } : apt))
    );

    if (isSupabaseConfigured) {
      dbService.updateAppointmentStatus(id, status).catch(console.warn);
      broadcastLiveEvent('appointment_updated', { id, status });
    }

    // Notify patient when Doctor confirms, completes, or cancels an appointment
    if (targetApt) {
      const statusLabel =
        status === 'confirmed'
          ? 'Confirmed'
          : status === 'completed'
          ? 'Completed'
          : status === 'cancelled'
          ? 'Cancelled / Needs Reschedule'
          : 'Updated';

      const statusNotif: SystemNotification = {
        id: `notif-status-${Date.now()}`,
        userId:
          targetApt.patientId && targetApt.patientId !== 'guest'
            ? targetApt.patientId
            : targetApt.patientEmail || targetApt.id,
        title: `Appointment ${statusLabel}`,
        message: `Yehya Hassan marked your ${targetApt.service} consultation on ${targetApt.date} (${targetApt.timeSlot}) [${targetApt.id}] as ${status.toUpperCase()}.`,
        date: 'Just now',
        read: false,
        type: 'appointment'
      };

      persistNotification(statusNotif);
    }
  };

  const deleteAppointment = async (id: string): Promise<boolean> => {
    const deleted = await performCloudDelete(id, dbService.deleteAppointmentDetailed, 'appointment_deleted');
    if (!deleted) return false;

    deletedAptIdsRef.current.add(id);
    removePendingAptId(id);
    setPendingSyncCount(getPendingAptIds().length);
    setAppointments((prev) => prev.filter((apt) => apt.id !== id));
    return true;
  };

  // Interventions library management
  const addIntervention = async (videoData: Omit<InterventionVideo, 'id'>) => {
    const newVideo: InterventionVideo = {
      ...videoData,
      id: `video-${Date.now()}`
    };
    addPendingVideoId(newVideo.id);
    setInterventions((prev) => [newVideo, ...prev.filter((v) => v.id !== newVideo.id)]);

    if (isSupabaseConfigured) {
      const saved = await dbService.createIntervention(newVideo);
      if (saved) removePendingVideoId(newVideo.id);
    }
  };

  const updateIntervention = async (id: string, updates: Partial<InterventionVideo>) => {
    setInterventions((prev) =>
      prev.map((v) => (v.id === id ? { ...v, ...updates } : v))
    );

    if (isSupabaseConfigured) {
      await dbService.updateIntervention(id, updates);
    }
  };

  const deleteIntervention = async (id: string): Promise<boolean> => {
    const deleted = await performCloudDelete(id, dbService.deleteInterventionDetailed, 'intervention_deleted');
    if (!deleted) return false;

    deletedVideoIdsRef.current.add(id);
    removePendingVideoId(id);
    setInterventions((prev) => prev.filter((v) => v.id !== id));
    return true;
  };

  // Articles
  const publishArticle = (articleData: Omit<BlogArticle, 'id' | 'publishedDate'>) => {
    const newArticle: BlogArticle = {
      ...articleData,
      id: `art-${Date.now()}`,
      publishedDate: new Date().toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric'
      })
    };
    setArticles((prev) => [newArticle, ...prev]);

    if (isSupabaseConfigured) {
      dbService.createArticle(newArticle).catch(console.warn);
    }
  };

  const deleteArticle = async (id: string): Promise<boolean> => {
    const deleted = await performCloudDelete(id, dbService.deleteArticleDetailed, 'article_deleted');
    if (!deleted) return false;

    setArticles((prev) => prev.filter((art) => art.id !== id));
    return true;
  };

  // Notifications (per-viewer read/dismissed overlay so shared broadcasts stay intact for everyone else)
  const readSet = new Set(readNotifIds);
  const dismissedSet = new Set(dismissedNotifIds);
  const notifications: SystemNotification[] = rawNotifications
    .filter((n) => !dismissedSet.has(n.id))
    .map((n) => (readSet.has(n.id) && !n.read ? { ...n, read: true } : n));

  const markNotificationAsRead = (id: string) => {
    const target = rawNotifications.find((n) => n.id === id);
    setReadNotifIds((prev) => (prev.includes(id) ? prev : [...prev, id]));

    if (target && target.userId !== 'all') {
      setRawNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, read: true } : n))
      );
      if (isSupabaseConfigured) {
        dbService.markNotificationRead(id).catch(console.warn);
      }
    }
  };

  const markAllNotificationsAsRead = (ids?: string[]) => {
    const targetIds = ids && ids.length > 0 ? ids : notifications.map((n) => n.id);
    if (targetIds.length === 0) return;

    const targetSet = new Set(targetIds);
    setReadNotifIds((prev) => Array.from(new Set([...prev, ...targetIds])));

    const personalIdsToSync: string[] = [];
    setRawNotifications((prev) =>
      prev.map((n) => {
        if (targetSet.has(n.id) && n.userId !== 'all' && !n.read) {
          personalIdsToSync.push(n.id);
          return { ...n, read: true };
        }
        return n;
      })
    );

    if (isSupabaseConfigured && personalIdsToSync.length > 0) {
      dbService.markAllNotificationsRead(personalIdsToSync).catch(console.warn);
    }
  };

  const clearNotifications = (ids?: string[]) => {
    const toClear = ids && ids.length > 0 ? ids : notifications.map((n) => n.id);
    if (toClear.length === 0) return;

    const clearSet = new Set(toClear);
    setDismissedNotifIds((prev) => Array.from(new Set([...prev, ...toClear])));

    const personalIdsToDelete = rawNotifications
      .filter((n) => clearSet.has(n.id) && n.userId !== 'all')
      .map((n) => n.id);

    if (personalIdsToDelete.length > 0) {
      const delSet = new Set(personalIdsToDelete);
      setRawNotifications((prev) => prev.filter((n) => !delSet.has(n.id)));
      if (isSupabaseConfigured) {
        dbService.deleteNotifications(personalIdsToDelete).catch(console.warn);
      }
    }
  };

  const deleteNotificationGlobal = async (id: string): Promise<boolean> => {
    const deleted = await performCloudDelete(
      id,
      (rowId) => dbService.deleteNotificationsDetailed([rowId]),
      'notification_deleted'
    );
    if (!deleted) return false;

    deletedNotifIdsRef.current.add(id);
    removePendingNotifId(id);
    setRawNotifications((prev) => prev.filter((n) => n.id !== id));
    return true;
  };

  const broadcastNotification = (title: string, message: string, targetUserId: string = 'all') => {
    const notif: SystemNotification = {
      id: `notif-${Date.now()}`,
      userId: targetUserId,
      title,
      message,
      date: 'Just now',
      read: false,
      type: 'system'
    };
    persistNotification(notif);
  };

  // Words & Moments Gallery
  const addMoment = async (momentData: Omit<WordMoment, 'id' | 'createdAt'>): Promise<WordMoment> => {
    const newMoment: WordMoment = {
      ...momentData,
      id: `moment-${Date.now()}`,
      createdAt: new Date().toISOString()
    };
    addPendingMomentId(newMoment.id);
    setMoments((prev) => [newMoment, ...prev]);

    if (isSupabaseConfigured) {
      try {
        const saved = await dbService.createMoment(newMoment);
        if (saved) removePendingMomentId(newMoment.id);
      } catch (err) {
        console.warn('Failed to save moment to Supabase:', err);
      }
    }

    return newMoment;
  };

  const deleteMoment = async (id: string): Promise<boolean> => {
    const deleted = await performCloudDelete(id, dbService.deleteMomentDetailed, 'moment_deleted');
    if (!deleted) return false;

    deletedMomentIdsRef.current.add(id);
    removePendingMomentId(id);
    setMoments((prev) => prev.filter((m) => m.id !== id));
    return true;
  };

  return (
    <AppContext.Provider
      value={{
        currentUser,
        registeredUsers,
        role,
        isAdmin,
        isSupabaseLive,
        switchRole,
        updateUserProfile,
        loginAs,
        loginWithSupabase,
        signUpWithSupabase,
        logout,
        interventions,
        unlockedVideoIds,
        addIntervention,
        updateIntervention,
        deleteIntervention,
        pins,
        activeUnlockedPin,
        verifyAndUnlockPin,
        generatePin,
        revokePin,
        deletePin,
        appointments,
        localBookingIds,
        bookAppointment,
        updateAppointmentStatus,
        deleteAppointment,
        refreshAppointments: syncAppointmentsFromCloud,
        lastAppointmentsSyncAt,
        appointmentSyncError,
        pendingSyncCount,
        realtimeStatus,
        articles,
        publishArticle,
        deleteArticle,
        moments,
        addMoment,
        deleteMoment,
        notifications,
        rawNotifications,
        isVisibleNotification,
        markNotificationAsRead,
        markAllNotificationsAsRead,
        clearNotifications,
        deleteNotificationGlobal,
        broadcastNotification,
        refreshNotifications: syncNotificationsFromCloud,
        notificationSyncError,
        soundAlertsEnabled,
        setSoundAlertsEnabled,
        liveToast,
        dismissLiveToast,
        confirmDialog,
        requestConfirm,
        closeConfirmDialog,
        pinModalOpen,
        setPinModalOpen,
        bookingModalOpen,
        setBookingModalOpen,
        authModalOpen,
        setAuthModalOpen,
        authModalMode,
        setAuthModalMode,
        openAuthModal,
        activeVideo,
        setActiveVideo,
        activeArticle,
        setActiveArticle
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
};
