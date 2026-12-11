import React, { useState, useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ShieldCheck,
  Users,
  Calendar,
  KeyRound,
  Video,
  FileText,
  Plus,
  Trash2,
  CheckCircle2,
  XCircle,
  Clock,
  Copy,
  Check,
  Sparkles,
  ExternalLink,
  ChevronRight,
  Upload,
  AlertCircle,
  Phone,
  MessageCircle,
  Search,
  Filter,
  Bell,
  Eye,
  Lock,
  Unlock,
  Activity,
  Layers,
  Send,
  Play,
  Film,
  Loader2,
  Cloud,
  UploadCloud,
  X,
  RefreshCw,
  User as UserIcon,
  Volume2,
  VolumeX,
  Image as ImageIcon
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Appointment, AccessPin, InterventionVideo, BlogArticle, ClinicService, TreatmentArea } from '../types';
import { cloudinaryService, isCloudinaryConfigured } from '../lib/cloudinaryService';
import { parseVideoSource, isValidVideoUrl, DEFAULT_VIDEO_THUMBNAIL } from '../lib/videoUtils';
import { VideoSourceSelector, ThumbnailSelector } from '../components/VideoSourceSelector';
import {
  buildDoctorToPatientWhatsAppUrl,
  buildDoctorBookingWhatsAppUrl,
  buildDoctorPinWhatsAppUrl,
  buildClinicBroadcastWhatsAppUrl
} from '../lib/whatsappUtils';

type AdminTab =
  | 'overview'
  | 'appointments'
  | 'pins'
  | 'videos'
  | 'articles'
  | 'moments'
  | 'broadcast'
  | 'profile';

const VALID_ADMIN_TABS = new Set<AdminTab>([
  'overview',
  'appointments',
  'pins',
  'videos',
  'articles',
  'moments',
  'broadcast',
  'profile'
]);

const SUPABASE_APPOINTMENT_FIX_SQL = `-- Run in Supabase Dashboard -> SQL Editor -> New Query -> Run
CREATE TABLE IF NOT EXISTS public.appointments (
  id TEXT PRIMARY KEY,
  patient_id TEXT,
  patient_name TEXT NOT NULL,
  patient_phone TEXT NOT NULL,
  patient_email TEXT NOT NULL,
  service TEXT NOT NULL DEFAULT 'Psychotherapy',
  treatment_area TEXT DEFAULT 'General Consultation',
  type TEXT NOT NULL CHECK (type IN ('online', 'offline')),
  date TEXT NOT NULL,
  time_slot TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed', 'pending', 'completed', 'cancelled')),
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.appointments ADD COLUMN IF NOT EXISTS service TEXT DEFAULT 'Psychotherapy';
ALTER TABLE public.appointments ADD COLUMN IF NOT EXISTS treatment_area TEXT DEFAULT 'General Consultation';
ALTER TABLE public.appointments ADD COLUMN IF NOT EXISTS notes TEXT;
ALTER TABLE public.appointments ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();

ALTER TABLE public.appointments ENABLE ROW LEVEL SECURITY;

-- Drop existing policies first so column/type migrations never fail on policy references
DO $$
DECLARE p RECORD;
BEGIN
  FOR p IN (SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = 'appointments') LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.appointments', p.policyname);
  END LOOP;
END $$;

DO $$
DECLARE r RECORD;
BEGIN
  FOR r IN (SELECT conname FROM pg_constraint WHERE conrelid = 'public.appointments'::regclass AND contype = 'f') LOOP
    EXECUTE format('ALTER TABLE public.appointments DROP CONSTRAINT IF EXISTS %I', r.conname);
  END LOOP;
  ALTER TABLE public.appointments ALTER COLUMN patient_id TYPE TEXT USING patient_id::text;
  ALTER TABLE public.appointments ALTER COLUMN patient_id DROP NOT NULL;
  ALTER TABLE public.appointments ALTER COLUMN treatment_area DROP NOT NULL;
  ALTER TABLE public.appointments ALTER COLUMN treatment_area SET DEFAULT 'General Consultation';
  ALTER TABLE public.appointments ALTER COLUMN service SET DEFAULT 'Psychotherapy';
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

CREATE POLICY "Anyone can book an appointment" ON public.appointments FOR INSERT WITH CHECK (true);
CREATE POLICY "Appointments are viewable by everyone" ON public.appointments FOR SELECT USING (true);
CREATE POLICY "Allow appointment status updates" ON public.appointments FOR UPDATE USING (true) WITH CHECK (true);
CREATE POLICY "Allow deleting appointments" ON public.appointments FOR DELETE USING (true);

CREATE TABLE IF NOT EXISTS public.notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  date TEXT NOT NULL,
  read BOOLEAN DEFAULT false,
  type TEXT DEFAULT 'system',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS type TEXT DEFAULT 'system';
ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS read BOOLEAN DEFAULT false;
ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE p RECORD;
BEGIN
  FOR p IN (SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = 'notifications') LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.notifications', p.policyname);
  END LOOP;
END $$;

DO $$
DECLARE r RECORD;
BEGIN
  FOR r IN (SELECT conname FROM pg_constraint WHERE conrelid = 'public.notifications'::regclass AND contype = 'f') LOOP
    EXECUTE format('ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS %I', r.conname);
  END LOOP;
  ALTER TABLE public.notifications ALTER COLUMN user_id TYPE TEXT USING user_id::text;
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

CREATE POLICY "Notifications are viewable by everyone" ON public.notifications FOR SELECT USING (true);
CREATE POLICY "Allow managing notifications" ON public.notifications FOR ALL USING (true) WITH CHECK (true);

CREATE TABLE IF NOT EXISTS public.access_pins (
  id TEXT PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,
  patient_id TEXT,
  patient_name TEXT NOT NULL,
  assigned_video_ids TEXT[] DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  issued_by TEXT,
  notes TEXT
);

ALTER TABLE public.access_pins ADD COLUMN IF NOT EXISTS assigned_video_ids TEXT[] DEFAULT '{}';
ALTER TABLE public.access_pins ADD COLUMN IF NOT EXISTS issued_by TEXT;
ALTER TABLE public.access_pins ADD COLUMN IF NOT EXISTS notes TEXT;
ALTER TABLE public.access_pins ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE p RECORD;
BEGIN
  FOR p IN (SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = 'access_pins') LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.access_pins', p.policyname);
  END LOOP;
END $$;

DO $$
DECLARE r RECORD;
BEGIN
  FOR r IN (SELECT conname FROM pg_constraint WHERE conrelid = 'public.access_pins'::regclass AND contype = 'f') LOOP
    EXECUTE format('ALTER TABLE public.access_pins DROP CONSTRAINT IF EXISTS %I', r.conname);
  END LOOP;
  ALTER TABLE public.access_pins ALTER COLUMN patient_id TYPE TEXT USING patient_id::text;
  ALTER TABLE public.access_pins ALTER COLUMN patient_id DROP NOT NULL;
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

CREATE POLICY "Access pins are viewable by anyone" ON public.access_pins FOR SELECT USING (true);
CREATE POLICY "Psychologist or authenticated users can manage pins" ON public.access_pins FOR ALL USING (true) WITH CHECK (true);

ALTER TABLE public.interventions ADD COLUMN IF NOT EXISTS is_restricted BOOLEAN DEFAULT true;
ALTER TABLE public.interventions ENABLE ROW LEVEL SECURITY;
DO $$
DECLARE p RECORD;
BEGIN
  FOR p IN (SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = 'interventions') LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.interventions', p.policyname);
  END LOOP;
END $$;
CREATE POLICY "Interventions are viewable by everyone" ON public.interventions FOR SELECT USING (true);
CREATE POLICY "Allow managing interventions" ON public.interventions FOR ALL USING (true) WITH CHECK (true);

ALTER TABLE public.appointments REPLICA IDENTITY FULL;
ALTER TABLE public.notifications REPLICA IDENTITY FULL;
ALTER TABLE public.access_pins REPLICA IDENTITY FULL;
ALTER TABLE public.interventions REPLICA IDENTITY FULL;

DO $$
DECLARE
  is_all BOOLEAN := false;
  tbl TEXT;
BEGIN
  SELECT puballtables INTO is_all FROM pg_publication WHERE pubname = 'supabase_realtime';
  IF FOUND AND NOT is_all THEN
    FOREACH tbl IN ARRAY ARRAY['appointments', 'notifications', 'access_pins', 'interventions', 'articles', 'moments'] LOOP
      IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = tbl
      ) THEN
        BEGIN
          EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', tbl);
        EXCEPTION WHEN OTHERS THEN NULL;
        END;
      END IF;
    END LOOP;
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';`;

export const AdminDashboard: React.FC = () => {
  const {
    currentUser,
    registeredUsers,
    appointments,
    updateAppointmentStatus,
    bookAppointment,
    deleteAppointment,
    refreshAppointments,
    lastAppointmentsSyncAt,
    appointmentSyncError,
    pendingSyncCount,
    realtimeStatus,
    pins,
    generatePin,
    pinSyncError,
    revokePin,
    deletePin,
    interventions,
    isVideoRestricted,
    addIntervention,
    deleteIntervention,
    updateIntervention,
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
    refreshNotifications,
    notificationSyncError,
    soundAlertsEnabled,
    setSoundAlertsEnabled,
    broadcastNotification,
    isSupabaseLive,
    setActiveVideo,
    updateUserProfile,
    requestConfirm
  } = useApp();

  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get('tab') as AdminTab | null;

  const [activeTab, setActiveTabState] = useState<AdminTab>(() =>
    tabParam && VALID_ADMIN_TABS.has(tabParam) ? tabParam : 'overview'
  );

  useEffect(() => {
    if (tabParam && VALID_ADMIN_TABS.has(tabParam) && tabParam !== activeTab) {
      setActiveTabState(tabParam);
    }
  }, [tabParam, activeTab]);

  const setActiveTab = (tab: AdminTab) => {
    setActiveTabState(tab);
    setSearchParams({ tab }, { replace: true });
  };

  // Doctor & Clinic Profile State
  const [docName, setDocName] = useState(currentUser?.name || 'Yehya Hassan');
  const [docPhone, setDocPhone] = useState(currentUser?.phone || '+91 6005754205');
  const [docEmail, setDocEmail] = useState(currentUser?.email || 'realitymindclinic@gmail.com');
  const [clinicAddress, setClinicAddress] = useState('Tak Mohalla Road, Bijbehara, Anantnag, J&K — 192124');
  const [clinicHours, setClinicHours] = useState('Mon - Sat: 10:00 AM - 6:00 PM');
  const [docProfileSaved, setDocProfileSaved] = useState(false);

  useEffect(() => {
    if (currentUser) {
      setDocName(currentUser.name || 'Yehya Hassan');
      setDocPhone(currentUser.phone || '+91 6005754205');
      setDocEmail(currentUser.email || 'realitymindclinic@gmail.com');
    }
  }, [currentUser]);

  const handleSaveDocProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    await updateUserProfile({
      name: docName.trim(),
      phone: docPhone.trim(),
      email: docEmail.trim()
    });
    setDocProfileSaved(true);
    setTimeout(() => setDocProfileSaved(false), 3000);
  };

  // Search & Filter States
  const [aptFilter, setAptFilter] = useState<'all' | 'confirmed' | 'pending' | 'completed' | 'cancelled'>('all');
  const [aptSearch, setAptSearch] = useState('');
  const [isSyncingApts, setIsSyncingApts] = useState(false);
  const [sqlCopied, setSqlCopied] = useState(false);
  const [notifHistoryFilter, setNotifHistoryFilter] = useState<'all' | 'bookings' | 'broadcasts'>('all');
  const [broadcastTarget, setBroadcastTarget] = useState<string>('all');
  const [videoFilter, setVideoFilter] = useState<string>('all');
  const [videoSearch, setVideoSearch] = useState('');

  const handleRefreshAppointments = async () => {
    setIsSyncingApts(true);
    try {
      await Promise.all([refreshAppointments(), refreshNotifications()]);
    } finally {
      setIsSyncingApts(false);
    }
  };

  const handleToggleSoundAndBrowserAlerts = async () => {
    const next = !soundAlertsEnabled;
    setSoundAlertsEnabled(next);
    if (next && typeof Notification !== 'undefined' && Notification.permission === 'default') {
      try {
        await Notification.requestPermission();
      } catch { }
    }
  };

  const handleCopyRepairSql = () => {
    navigator.clipboard.writeText(SUPABASE_APPOINTMENT_FIX_SQL);
    setSqlCopied(true);
    setTimeout(() => setSqlCopied(false), 2500);
  };

  useEffect(() => {
    if (activeTab === 'overview' || activeTab === 'appointments' || activeTab === 'broadcast') {
      refreshAppointments();
      refreshNotifications();
    }
  }, [activeTab]);

  // PIN Generation state (Strict Single-PIN · Single-Video · Single-Patient)
  const [pinTargetPatientId, setPinTargetPatientId] = useState('');
  const [newPatientName, setNewPatientName] = useState('');
  const [pinPatientPhone, setPinPatientPhone] = useState('');
  const [selectedVideoId, setSelectedVideoId] = useState<string>('');
  const [expiryDays, setExpiryDays] = useState(30);
  const [pinNotes, setPinNotes] = useState('');
  const [isGeneratingPin, setIsGeneratingPin] = useState(false);
  const [pinFormError, setPinFormError] = useState('');
  const [generatedPinNotice, setGeneratedPinNotice] = useState<
    (AccessPin & { patientPhone?: string; videoTitle?: string; _cloudSynced?: boolean; _syncError?: string }) | null
  >(null);
  const [copiedPin, setCopiedPin] = useState(false);

  // New Video State
  const [showAddVideoModal, setShowAddVideoModal] = useState(false);
  const [newVideoTitle, setNewVideoTitle] = useState('');
  const [newVideoDuration, setNewVideoDuration] = useState('15 mins');
  const [newVideoDesc, setNewVideoDesc] = useState('');
  const [newVideoIsRestricted, setNewVideoIsRestricted] = useState(true);
  const [newVideoInteractiveType] = useState<string>('breathing');

  // Video Source State (Cloudinary Upload or External Video Link)
  const [isUploadingVideo, setIsUploadingVideo] = useState<boolean>(false);
  const [selectedVideoUrl, setSelectedVideoUrl] = useState<string>('');
  const [selectedVideoThumbnail, setSelectedVideoThumbnail] = useState<string>('');
  const [videoUploadError, setVideoUploadError] = useState<string>('');

  // Quick-Edit Thumbnail State for Existing Videos
  const [editingThumbVideo, setEditingThumbVideo] = useState<InterventionVideo | null>(null);
  const [editingThumbValue, setEditingThumbValue] = useState<string>('');
  const [isUpdatingThumb, setIsUpdatingThumb] = useState<boolean>(false);

  // New Article State
  const [showAddArticleModal, setShowAddArticleModal] = useState(false);
  const [newArticleTitle, setNewArticleTitle] = useState('');
  const [newArticleCategory, setNewArticleCategory] = useState('Anxiety');
  const [newArticleSummary, setNewArticleSummary] = useState('');
  const [newArticleBody, setNewArticleBody] = useState('');

  // New Moment (Words & Moments Gallery) State
  const [showAddMomentModal, setShowAddMomentModal] = useState(false);
  const [momentFile, setMomentFile] = useState<File | null>(null);
  const [momentUploadProgress, setMomentUploadProgress] = useState<number>(0);
  const [isUploadingMoment, setIsUploadingMoment] = useState<boolean>(false);
  const [uploadedMomentImageUrl, setUploadedMomentImageUrl] = useState<string>('');
  const [momentUploadError, setMomentUploadError] = useState<string>('');
  const [manualMomentImageUrl, setManualMomentImageUrl] = useState<string>('');
  const [showManualMomentUrlInput, setShowManualMomentUrlInput] = useState<boolean>(false);
  const [newMomentCaption, setNewMomentCaption] = useState<string>('');
  const [newMomentDate, setNewMomentDate] = useState<string>(() => {
    return new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  });
  const [newMomentTitle, setNewMomentTitle] = useState<string>('');

  // Doctor Quick Appointment State
  const [showAddAptModal, setShowAddAptModal] = useState(false);
  const [newAptName, setNewAptName] = useState('');
  const [newAptPhone, setNewAptPhone] = useState('');
  const [newAptEmail, setNewAptEmail] = useState('');
  const [newAptService, setNewAptService] = useState<ClinicService>('Psychotherapy');
  const [newAptTreatmentArea, setNewAptTreatmentArea] = useState<TreatmentArea>('Anxiety');
  const [newAptType, setNewAptType] = useState<'offline' | 'online'>('offline');
  const [newAptDate, setNewAptDate] = useState('2026-10-20');
  const [newAptTimeSlot, setNewAptTimeSlot] = useState('10:00 AM');
  const [newAptNotes, setNewAptNotes] = useState('');

  // Broadcast Alert State
  const [broadcastTitle, setBroadcastTitle] = useState('');
  const [broadcastMsg, setBroadcastMsg] = useState('');
  const [broadcastSent, setBroadcastSent] = useState(false);
  const [lastBroadcast, setLastBroadcast] = useState<{ title: string; message: string } | null>(null);

  // Handlers (Single PIN -> Single Video -> Single Patient)
  const handleCreatePin = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinFormError('');
    if (!newPatientName.trim()) {
      setPinFormError('Please select a patient or enter the individual patient full name.');
      return;
    }
    if (!selectedVideoId) {
      setPinFormError('Please select 1 individual video for this PIN.');
      return;
    }

    const selectedVideoObj = interventions.find((v) => v.id === selectedVideoId);
    if (!selectedVideoObj) {
      setPinFormError('Selected video was not found. Please pick a video again.');
      return;
    }

    // Automatically match known account/appointment by phone tail if manual name entered with phone
    let resolvedTargetId = pinTargetPatientId || undefined;
    if (!resolvedTargetId && pinPatientPhone.trim()) {
      const phoneTail = pinPatientPhone.replace(/\D/g, '').slice(-10);
      if (phoneTail.length >= 10) {
        const matched = patientRecipientOptions.find(
          (p) => p.phone?.replace(/\D/g, '').slice(-10) === phoneTail
        );
        if (matched) resolvedTargetId = matched.id;
      }
    }

    setIsGeneratingPin(true);
    try {
      const created = await generatePin(
        newPatientName.trim(),
        [selectedVideoId],
        expiryDays,
        pinNotes,
        resolvedTargetId
      );
      setGeneratedPinNotice({
        ...created,
        patientPhone: pinPatientPhone.trim() || undefined,
        videoTitle: selectedVideoObj.title
      });
      setPinTargetPatientId('');
      setNewPatientName('');
      setPinPatientPhone('');
      setSelectedVideoId('');
      setPinNotes('');
    } finally {
      setIsGeneratingPin(false);
    }
  };

  const handleCopyPin = (code: string) => {
    navigator.clipboard.writeText(code);
    setCopiedPin(true);
    setTimeout(() => setCopiedPin(false), 2000);
  };

  const resetVideoForm = () => {
    setShowAddVideoModal(false);
    setNewVideoTitle('');
    setNewVideoDesc('');
    setNewVideoDuration('15 mins');
    setIsUploadingVideo(false);
    setSelectedVideoUrl('');
    setSelectedVideoThumbnail('');
    setVideoUploadError('');
  };

  const handleAddVideo = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newVideoTitle.trim()) return;

    if (!isValidVideoUrl(selectedVideoUrl)) {
      setVideoUploadError('Please upload a video file or paste a valid video link.');
      return;
    }

    const parsedSource = parseVideoSource(selectedVideoUrl);
    const finalThumbnail =
      selectedVideoThumbnail ||
      parsedSource.thumbnailUrl ||
      DEFAULT_VIDEO_THUMBNAIL;

    addIntervention({
      title: newVideoTitle.trim(),
      duration: newVideoDuration || '15 mins',
      isRestricted: newVideoIsRestricted,
      description: newVideoDesc || 'Tailored clinical guidance video recorded at Reality Mind Clinic.',
      category: 'Clinical Guidance',
      tags: ['Clinical Guidance', 'Bijbehara', parsedSource.label],
      type: 'video',
      videoUrl: selectedVideoUrl,
      interactiveType: newVideoInteractiveType as any,
      thumbnailUrl: finalThumbnail,
      keySteps: [
        'Watch and practice in a calm, quiet environment',
        'Follow therapist pacing and rhythmic instruction',
        'Record homework observations in thought record'
      ]
    });

    resetVideoForm();
  };

  const handleAddArticle = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newArticleTitle) return;

    publishArticle({
      title: newArticleTitle,
      subtitle: 'Clinical psychoeducational insights from Reality Mind Clinic.',
      category: newArticleCategory,
      readTime: '5 min read',
      author: 'Yehya Hassan (Lead Psychologist)',
      coverImage: 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=900&q=80',
      summary: newArticleSummary || 'Evidence-based insights into mental health and nervous system regulation.',
      sections: [
        {
          heading: 'Clinical Overview',
          body: newArticleBody || 'Structured guidance on symptom recognition and therapeutic interventions.'
        }
      ],
      keyTakeaways: [
        'Consistency in practice leads to neuroplastic stabilization.',
        'Somatic calming practices should be scheduled rather than reactive.',
        'Regular clinical follow-up ensures sustained therapeutic progress.'
      ]
    });

    setShowAddArticleModal(false);
    setNewArticleTitle('');
    setNewArticleSummary('');
    setNewArticleBody('');
  };

  const resetMomentForm = () => {
    setShowAddMomentModal(false);
    setMomentFile(null);
    setMomentUploadProgress(0);
    setIsUploadingMoment(false);
    setUploadedMomentImageUrl('');
    setMomentUploadError('');
    setManualMomentImageUrl('');
    setShowManualMomentUrlInput(false);
    setNewMomentCaption('');
    setNewMomentTitle('');
    setNewMomentDate(new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }));
  };

  const handleMomentFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setMomentUploadError('Please select a valid image file (JPG, PNG, WebP).');
      return;
    }

    setMomentFile(file);
    setMomentUploadError('');
    setIsUploadingMoment(true);
    setMomentUploadProgress(15);

    try {
      const url = await cloudinaryService.uploadImage(file, (percent) => {
        setMomentUploadProgress(percent);
      });
      setUploadedMomentImageUrl(url);
      setMomentUploadProgress(100);
    } catch (err: any) {
      console.error('Cloudinary image upload error:', err);
      setMomentUploadError(err?.message || 'Failed to upload photo. You can paste a direct image URL instead.');
    } finally {
      setIsUploadingMoment(false);
    }
  };

  const handleAddMoment = async (e: React.FormEvent) => {
    e.preventDefault();
    const finalImageUrl = (uploadedMomentImageUrl || manualMomentImageUrl).trim();
    if (!finalImageUrl) {
      alert('Please choose a photo to upload or paste an image URL.');
      return;
    }
    if (!newMomentCaption.trim()) {
      alert('Please enter a caption for the moment.');
      return;
    }

    await addMoment({
      imageUrl: finalImageUrl,
      caption: newMomentCaption.trim(),
      date: newMomentDate.trim() || new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }),
      title: newMomentTitle.trim() || undefined
    });

    resetMomentForm();
  };

  const handleAddAppointment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAptName || !newAptPhone) {
      alert('Please provide patient name and contact phone.');
      return;
    }

    await bookAppointment({
      patientId: `pat-${Date.now()}`,
      patientName: newAptName,
      patientPhone: newAptPhone,
      patientEmail: newAptEmail || 'patient@realitymindclinic.com',
      service: newAptService,
      treatmentArea: newAptTreatmentArea,
      type: newAptType,
      date: newAptDate,
      timeSlot: newAptTimeSlot,
      notes: newAptNotes || 'Directly scheduled by doctor at clinic.'
    });

    setShowAddAptModal(false);
    setNewAptName('');
    setNewAptPhone('');
    setNewAptEmail('');
    setNewAptNotes('');
  };

  const handleBroadcast = (e: React.FormEvent) => {
    e.preventDefault();
    if (!broadcastTitle || !broadcastMsg) return;
    broadcastNotification(broadcastTitle, broadcastMsg, broadcastTarget || 'all');
    setLastBroadcast({ title: broadcastTitle.trim(), message: broadcastMsg.trim() });
    setBroadcastSent(true);
    setBroadcastTitle('');
    setBroadcastMsg('');
    setTimeout(() => {
      setBroadcastSent(false);
    }, 8000);
  };

  // Combined deduplicated list of registered patients & booked patients for private targeting
  const patientRecipientOptions = Array.from(
    new Map(
      [
        ...registeredUsers
          .filter((u) => u.role !== 'admin' && u.role !== 'psychologist' && (u.id || u.email))
          .map((u) => ({
            id: u.id || u.email,
            name: u.name,
            phone: u.phone || '',
            subtitle: u.phone || u.email || 'Registered Account'
          })),
        ...appointments
          .filter((a) => a.patientName)
          .map((a) => ({
            id: a.patientId && a.patientId !== 'guest' ? a.patientId : (a.patientEmail || a.id),
            name: a.patientName,
            phone: a.patientPhone || '',
            subtitle: a.patientPhone || a.patientEmail || a.date
          }))
      ].map((entry) => [entry.id, entry])
    ).values()
  );

  // Filtered Notifications for Admin Center
  const doctorInboxNotifications = notifications.filter(isVisibleNotification);
  const adminUnreadCount = doctorInboxNotifications.filter((n) => !n.read).length;
  const filteredAdminNotifications = rawNotifications
    .filter((n) => !(n.type === 'pin' && n.userId === 'all'))
    .filter((n) => {
      if (notifHistoryFilter === 'bookings') {
        return n.title === 'New Patient Booking';
      }
      if (notifHistoryFilter === 'broadcasts') {
        return n.userId === 'all' || n.type === 'system';
      }
      return (
        isVisibleNotification(n) ||
        n.userId === 'all' ||
        n.type === 'system' ||
        (n.type === 'pin' && n.title.includes('Private'))
      );
    });

  // Filtered Appointments
  const filteredAppointments = appointments.filter((apt) => {
    const matchesFilter = aptFilter === 'all' || apt.status === aptFilter;
    const q = aptSearch.toLowerCase();
    const matchesSearch =
      aptSearch === '' ||
      (apt.patientName || '').toLowerCase().includes(q) ||
      (apt.patientPhone || '').includes(aptSearch) ||
      (apt.patientEmail || '').toLowerCase().includes(q) ||
      (apt.service || '').toLowerCase().includes(q) ||
      (apt.treatmentArea || '').toLowerCase().includes(q);
    return matchesFilter && matchesSearch;
  });

  // Filtered Interventions
  const filteredInterventions = interventions.filter((item) => {
    const matchesFilter = videoFilter === 'all' || item.category === videoFilter;
    const matchesSearch =
      videoSearch === '' ||
      item.title.toLowerCase().includes(videoSearch.toLowerCase()) ||
      item.description.toLowerCase().includes(videoSearch.toLowerCase());
    return matchesFilter && matchesSearch;
  });

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6 sm:space-y-8">
      {/* Top Professional Admin Banner */}
      <div className="bg-[#121212] text-white p-4 sm:p-8 rounded-2xl shadow-md border border-neutral-800 flex flex-col md:flex-row items-start md:items-center justify-between gap-5 sm:gap-6">
        <div className="flex items-start sm:items-center gap-3.5 sm:gap-4 min-w-0 w-full">
          <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl bg-white/10 border border-white/20 text-white flex items-center justify-center shrink-0">
            <ShieldCheck className="w-6 h-6 sm:w-8 sm:h-8 text-white" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[10px] font-mono uppercase bg-white text-black px-2 py-0.5 rounded font-bold">
                Doctor Admin Panel
              </span>
              <span className="text-[10px] text-neutral-400 wrap-break-word">
                Reality Mind Clinic · Tak Mohalla Road, Bijbehara
              </span>
              {isSupabaseLive ? (
                <span className="text-[10px] text-emerald-400 font-mono bg-emerald-950/80 border border-emerald-800 px-2 py-0.5 rounded-full inline-flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  {realtimeStatus === 'connected' ? 'Live Real-Time Sync On' : 'Auto-Sync Active (5s)'}
                </span>
              ) : (
                <span className="text-[10px] text-amber-300 font-mono bg-amber-950/80 border border-amber-800 px-2 py-0.5 rounded-full">
                  ● Local Persistence Mode
                </span>
              )}
              {lastAppointmentsSyncAt && (
                <span className="text-[10px] text-neutral-400 font-mono">
                  Synced {new Date(lastAppointmentsSyncAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                </span>
              )}
            </div>
            <h1 className="text-2xl sm:text-3xl font-serif font-bold text-white mt-1">
              Clinical Administration & Patient Management
            </h1>
            <p className="text-xs text-neutral-400 mt-0.5">
              Logged in as <strong>{currentUser?.name || 'Yehya Hassan'}</strong> · Real-time patient bookings, WhatsApp alerts, PINs & clinical videos.
            </p>
          </div>
        </div>

        {/* Quick Top Actions */}
        <div className="flex flex-wrap items-center gap-2.5 w-full md:w-auto">
          <button
            type="button"
            onClick={handleToggleSoundAndBrowserAlerts}
            title="Toggle real-time chime and desktop alerts for new bookings"
            className={`px-3 py-2 text-xs font-semibold rounded-lg border transition-colors flex items-center gap-1.5 whitespace-nowrap ${soundAlertsEnabled
              ? 'bg-emerald-950/70 border-emerald-700 text-emerald-300 hover:bg-emerald-900/80'
              : 'bg-neutral-900 border-neutral-700 text-neutral-400 hover:text-white'
              }`}
          >
            {soundAlertsEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
            <span>{soundAlertsEnabled ? 'Alerts On' : 'Muted'}</span>
          </button>

          {adminUnreadCount > 0 && (
            <button
              type="button"
              onClick={() => setActiveTab('broadcast')}
              className="px-3 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap"
            >
              <Bell className="w-3.5 h-3.5" />
              <span>{adminUnreadCount} Alert{adminUnreadCount > 1 ? 's' : ''}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setActiveTab('pins');
              window.scrollTo({ top: 350, behavior: 'smooth' });
            }}
            className="flex-1 sm:flex-none justify-center px-3.5 py-2 bg-white text-black text-xs font-semibold uppercase tracking-wider rounded-lg hover:bg-neutral-200 transition-colors flex items-center gap-1.5 shadow-xs whitespace-nowrap"
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span>Prescribe PIN</span>
          </button>

          <button
            type="button"
            onClick={() => setShowAddAptModal(true)}
            className="flex-1 sm:flex-none justify-center px-3.5 py-2 bg-neutral-800 border border-neutral-700 text-white text-xs font-semibold uppercase tracking-wider rounded-lg hover:bg-neutral-700 transition-colors flex items-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Appointment</span>
          </button>
        </div>
      </div>

      {/* Diagnostic Warning Banner (only visible if Supabase rejects read/write or bookings await cloud push) */}
      {(appointmentSyncError || notificationSyncError || pinSyncError || pendingSyncCount > 0) && (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs">
          <div className="flex items-start gap-2.5 min-w-0">
            <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <div className="space-y-0.5 min-w-0">
              <div className="font-bold">
                {appointmentSyncError || notificationSyncError || pinSyncError
                  ? 'Supabase Database Sync Issue Detected'
                  : `${pendingSyncCount} local appointment(s) pending cloud push`}
              </div>
              {appointmentSyncError && (
                <p className="text-[11px] font-mono text-amber-900 wrap-break-word">
                  Appointments: {appointmentSyncError}
                </p>
              )}
              {notificationSyncError && (
                <p className="text-[11px] font-mono text-amber-900 wrap-break-word">
                  Notifications: {notificationSyncError}
                </p>
              )}
              {pinSyncError && (
                <p className="text-[11px] font-mono text-amber-900 wrap-break-word">
                  Prescription PINs: {pinSyncError}
                </p>
              )}
              <p className="text-[11px] text-amber-800">
                If appointments, PINs, or notifications from other devices are blocked by old database rules, copy and run the updated SQL in your Supabase SQL Editor.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0 w-full sm:w-auto">
            <button
              type="button"
              onClick={handleRefreshAppointments}
              disabled={isSyncingApts}
              className="px-3 py-1.5 bg-white border border-amber-300 hover:border-amber-600 rounded-lg font-semibold flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isSyncingApts ? 'animate-spin' : ''}`} />
              <span>Retry Sync</span>
            </button>
            <button
              type="button"
              onClick={handleCopyRepairSql}
              className="px-3 py-1.5 bg-amber-900 text-white hover:bg-amber-950 rounded-lg font-semibold flex items-center gap-1.5"
            >
              {sqlCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{sqlCopied ? 'SQL Copied!' : 'Copy Fix SQL'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar -mx-4 px-4 sm:mx-0 sm:px-0 border-b border-neutral-200 pb-2">
        {[
          { id: 'overview', label: 'Overview', icon: Activity, count: null },
          { id: 'appointments', label: 'Appointments', icon: Calendar, count: appointments.length },
          { id: 'pins', label: 'Prescription PINs', icon: KeyRound, count: pins.length },
          { id: 'videos', label: 'Interventions Library', icon: Video, count: interventions.length },
          { id: 'articles', label: 'Articles & Guides', icon: FileText, count: articles.length },
          { id: 'moments', label: 'Words & Moments', icon: Sparkles, count: moments.length },
          { id: 'broadcast', label: 'Notification Center', icon: Bell, count: doctorInboxNotifications.length },
          { id: 'profile', label: 'Doctor Profile', icon: UserIcon, count: null }
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id as any)}
              className={`shrink-0 px-3 sm:px-4 py-2 sm:py-2.5 rounded-lg text-xs font-semibold flex items-center gap-2 whitespace-nowrap transition-all ${active
                ? 'bg-neutral-950 text-white shadow-xs'
                : 'bg-white text-neutral-600 hover:text-black hover:bg-neutral-100 border border-neutral-200'
                }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
              {tab.count !== null && (
                <span
                  className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono ${active ? 'bg-neutral-800 text-white' : 'bg-neutral-200 text-neutral-700'
                    }`}
                >
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* ========================================================================= */}
      {/* TAB 1: OVERVIEW & CLINIC METRICS */}
      {/* ========================================================================= */}
      {activeTab === 'overview' && (
        <div className="space-y-8">
          {/* Quick Metrics Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white p-5 rounded-xl border border-neutral-200 shadow-xs space-y-2">
              <div className="flex items-center justify-between text-neutral-500 text-xs font-semibold uppercase">
                <span>Total Consultations</span>
                <Calendar className="w-4 h-4 text-neutral-400" />
              </div>
              <div className="text-3xl font-serif font-bold text-neutral-950">
                {appointments.length}
              </div>
              <p className="text-[11px] text-neutral-500">
                {appointments.filter((a) => a.status === 'confirmed').length} confirmed / upcoming
              </p>
            </div>

            <div className="bg-white p-5 rounded-xl border border-neutral-200 shadow-xs space-y-2">
              <div className="flex items-center justify-between text-neutral-500 text-xs font-semibold uppercase">
                <span>Active Prescriptions</span>
                <KeyRound className="w-4 h-4 text-neutral-400" />
              </div>
              <div className="text-3xl font-serif font-bold text-neutral-950">
                {pins.filter((p) => p.status === 'active').length}
              </div>
              <p className="text-[11px] text-neutral-500">
                Tailored patient access PINs currently unlocked
              </p>
            </div>

            <div className="bg-white p-5 rounded-xl border border-neutral-200 shadow-xs space-y-2">
              <div className="flex items-center justify-between text-neutral-500 text-xs font-semibold uppercase">
                <span>Clinical Interventions</span>
                <Video className="w-4 h-4 text-neutral-400" />
              </div>
              <div className="text-3xl font-serif font-bold text-neutral-950">
                {interventions.length}
              </div>
              <p className="text-[11px] text-neutral-500">
                {interventions.filter((v) => v.isRestricted).length} PIN-restricted / {interventions.filter((v) => !v.isRestricted).length} public
              </p>
            </div>

            <div className="bg-white p-5 rounded-xl border border-neutral-200 shadow-xs space-y-2">
              <div className="flex items-center justify-between text-neutral-500 text-xs font-semibold uppercase">
                <span>Psychoeducation Guides</span>
                <FileText className="w-4 h-4 text-neutral-400" />
              </div>
              <div className="text-3xl font-serif font-bold text-neutral-950">
                {articles.length}
              </div>
              <p className="text-[11px] text-neutral-500">
                Evidence-based clinical articles published
              </p>
            </div>
          </div>

          {/* Quick Doctor Actions & Recent Appointments Split */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left: Quick Actions */}
            <div className="lg:col-span-5 space-y-4">
              <div className="bg-white p-6 rounded-xl border border-neutral-200 shadow-xs space-y-4">
                <h3 className="font-serif text-lg font-bold text-neutral-900 flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-neutral-700" />
                  <span>Doctor Quick Actions</span>
                </h3>

                <div className="grid grid-cols-1 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setActiveTab('pins')}
                    className="p-3 rounded-lg border border-neutral-200 hover:border-black text-left flex items-center justify-between transition-colors group"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-lg bg-neutral-100 flex items-center justify-center text-neutral-800">
                        <KeyRound className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="text-xs font-bold text-neutral-900">Issue Patient Access PIN</div>
                        <div className="text-[11px] text-neutral-500">Assign therapeutic videos to client</div>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-neutral-400 group-hover:translate-x-1 transition-transform" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowAddAptModal(true)}
                    className="p-3 rounded-lg border border-neutral-200 hover:border-black text-left flex items-center justify-between transition-colors group"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-lg bg-neutral-100 flex items-center justify-center text-neutral-800">
                        <Calendar className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="text-xs font-bold text-neutral-900">Book In-Clinic Consultation</div>
                        <div className="text-[11px] text-neutral-500">Manual booking for walk-in patient</div>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-neutral-400 group-hover:translate-x-1 transition-transform" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowAddVideoModal(true)}
                    className="p-3 rounded-lg border border-neutral-200 hover:border-black text-left flex items-center justify-between transition-colors group"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-lg bg-neutral-100 flex items-center justify-center text-neutral-800">
                        <Video className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="text-xs font-bold text-neutral-900">Add Clinical Intervention Video</div>
                        <div className="text-[11px] text-neutral-500">Upload new somatic or CBT guidance</div>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-neutral-400 group-hover:translate-x-1 transition-transform" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowAddArticleModal(true)}
                    className="p-3 rounded-lg border border-neutral-200 hover:border-black text-left flex items-center justify-between transition-colors group"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-lg bg-neutral-100 flex items-center justify-center text-neutral-800">
                        <FileText className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="text-xs font-bold text-neutral-900">Publish Psychoeducational Article</div>
                        <div className="text-[11px] text-neutral-500">Post clinical insights for patients</div>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-neutral-400 group-hover:translate-x-1 transition-transform" />
                  </button>
                </div>
              </div>

              {/* Clinic Helplines Summary */}
              <div className="p-4 bg-neutral-100 rounded-xl text-xs space-y-2 border border-neutral-200">
                <span className="font-bold text-neutral-800 uppercase text-[10px] tracking-wider block">
                  Clinic Location & Helpline
                </span>
                <p className="text-neutral-600">
                  <strong>Address:</strong> Tak Mohalla Road, Bijbehara, Anantnag, J&K — 192124
                </p>
                <p className="text-neutral-600">
                  <strong>Consultation Phone:</strong> +91 6005754205 (WhatsApp Enabled)
                </p>
              </div>
            </div>

            {/* Right: Upcoming Consultations */}
            <div className="lg:col-span-7 bg-white p-6 rounded-xl border border-neutral-200 shadow-xs space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-serif text-lg font-bold text-neutral-900">
                    Latest Scheduled Consultations
                  </h3>
                  <p className="text-xs text-neutral-500">
                    Showing latest consultations booked via web & clinic
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('appointments')}
                  className="text-xs font-semibold text-neutral-900 underline hover:text-neutral-600"
                >
                  View All ({appointments.length})
                </button>
              </div>

              <div className="space-y-3">
                {appointments.length === 0 ? (
                  <div className="p-8 text-center text-xs text-neutral-400 border border-dashed border-neutral-200 rounded-lg">
                    No patient bookings yet. Bookings made by patients online or in-clinic will appear here automatically.
                  </div>
                ) : (
                  appointments.slice(0, 4).map((apt) => (
                    <div
                      key={apt.id}
                      className="p-3.5 rounded-lg border border-neutral-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 hover:border-neutral-400 transition-colors"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-neutral-900 text-xs">{apt.patientName}</span>
                          <span
                            className={`text-[9px] font-mono uppercase px-1.5 py-0.5 rounded font-bold ${apt.status === 'confirmed'
                              ? 'bg-emerald-100 text-emerald-800'
                              : apt.status === 'completed'
                                ? 'bg-blue-100 text-blue-800'
                                : apt.status === 'cancelled'
                                  ? 'bg-red-100 text-red-800'
                                  : 'bg-amber-100 text-amber-800'
                              }`}
                          >
                            {apt.status}
                          </span>
                          <span className="text-[10px] text-neutral-400 font-mono">
                            {apt.type === 'offline' ? 'In-Clinic (Bijbehara)' : 'Online Call'}
                          </span>
                        </div>
                        <p className="text-[11px] text-neutral-500 mt-0.5">
                          {apt.service ? `${apt.service} · ` : ''}<strong>{apt.date}</strong> at <strong>{apt.timeSlot}</strong>
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <a
                          href={buildDoctorToPatientWhatsAppUrl(apt)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="p-1.5 rounded-md border border-emerald-300 text-emerald-700 hover:bg-emerald-50 transition-colors"
                          title="Send Status Update to Patient on WhatsApp"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                        </a>
                        <a
                          href={`tel:${apt.patientPhone || ''}`}
                          className="p-1.5 rounded-md border border-neutral-300 text-neutral-700 hover:bg-neutral-100 transition-colors"
                          title="Call Patient"
                        >
                          <Phone className="w-3.5 h-3.5" />
                        </a>
                        <button
                          type="button"
                          onClick={() => updateAppointmentStatus(apt.id, 'completed')}
                          className="px-2 py-1 bg-neutral-900 text-white rounded text-[10px] font-semibold hover:bg-neutral-800"
                        >
                          Mark Done
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 2: APPOINTMENTS FULL MANAGEMENT */}
      {/* ========================================================================= */}
      {activeTab === 'appointments' && (
        <div className="space-y-6">
          <div className="bg-white p-4 sm:p-6 rounded-xl border border-neutral-200 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-serif text-xl font-bold text-neutral-950">
                    Consultation Appointments Roster
                  </h2>
                  <span className="inline-flex items-center gap-1 text-[10px] font-mono bg-emerald-50 text-emerald-800 border border-emerald-200 px-2 py-0.5 rounded-full font-semibold">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                    {realtimeStatus === 'connected' ? 'Real-Time Live' : 'Auto-Syncing'}
                  </span>
                </div>
                <p className="text-xs text-neutral-500 mt-0.5">
                  Manage patient bookings, confirm slots, notify patients & clinic WhatsApp, or contact clients directly.
                  {lastAppointmentsSyncAt && (
                    <span className="font-mono text-[10px] text-neutral-400 ml-1">
                      · Updated {new Date(lastAppointmentsSyncAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                    </span>
                  )}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={handleRefreshAppointments}
                  disabled={isSyncingApts}
                  className="px-3.5 py-2 border border-neutral-300 text-neutral-800 bg-white hover:border-black text-xs font-semibold uppercase tracking-wider rounded-lg flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60 flex-1 sm:flex-none whitespace-nowrap"
                  title="Sync latest patient bookings from cloud"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isSyncingApts ? 'animate-spin' : ''}`} />
                  <span>{isSyncingApts ? 'Syncing...' : 'Refresh'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowAddAptModal(true)}
                  className="px-4 py-2 bg-neutral-950 text-white text-xs font-semibold uppercase tracking-wider rounded-lg hover:bg-neutral-800 flex items-center justify-center gap-1.5 shadow-xs flex-1 sm:flex-none whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add In-Clinic Booking</span>
                </button>
              </div>
            </div>

            {/* Filter and Search Bar */}
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2">
              <div className="flex items-center gap-1 bg-neutral-100 p-1 rounded-lg w-full sm:w-auto overflow-x-auto no-scrollbar">
                {(['all', 'confirmed', 'pending', 'completed', 'cancelled'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setAptFilter(st)}
                    className={`px-3 py-1.5 sm:py-1 text-[11px] font-semibold rounded-md capitalize transition-colors whitespace-nowrap shrink-0 ${aptFilter === st ? 'bg-white text-black shadow-xs' : 'text-neutral-600 hover:text-black'
                      }`}
                  >
                    {st}
                  </button>
                ))}
              </div>

              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-neutral-400" />
                <input
                  type="text"
                  value={aptSearch}
                  onChange={(e) => setAptSearch(e.target.value)}
                  placeholder="Search patient, phone, service..."
                  className="w-full pl-8 pr-3 py-1.5 border border-neutral-300 rounded-lg text-xs focus:outline-hidden focus:border-black"
                />
              </div>
            </div>
          </div>

          {/* Appointments Table / List */}
          <div className="bg-white rounded-xl border border-neutral-200 shadow-xs overflow-hidden">
            {filteredAppointments.length === 0 ? (
              <div className="p-8 sm:p-12 text-center text-neutral-400 text-xs">
                No appointments found matching current filter or search criteria.
              </div>
            ) : (
              <div className="divide-y divide-neutral-200">
                {filteredAppointments.map((apt) => (
                  <div
                    key={apt.id}
                    className="p-4 sm:p-5 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4 hover:bg-neutral-50 transition-colors"
                  >
                    <div className="space-y-1 max-w-xl">
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <span className="font-serif text-base font-bold text-neutral-900">
                          {apt.patientName}
                        </span>
                        <span
                          className={`text-[10px] font-mono uppercase px-2 py-0.5 rounded font-bold ${apt.status === 'confirmed'
                            ? 'bg-emerald-100 text-emerald-800'
                            : apt.status === 'completed'
                              ? 'bg-blue-100 text-blue-800'
                              : apt.status === 'cancelled'
                                ? 'bg-red-100 text-red-800'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                        >
                          {apt.status}
                        </span>
                        <span className="text-[10px] font-mono bg-neutral-100 text-neutral-600 px-2 py-0.5 rounded">
                          ID: {apt.id}
                        </span>
                        <span className="text-xs font-semibold text-neutral-800">
                          {apt.type === 'offline' ? '📍 In-Clinic (Tak Mohalla Road)' : '💻 Online Consultation'}
                        </span>
                      </div>

                      <div className="text-xs text-neutral-600 flex items-center gap-4 flex-wrap">
                        <span><strong>Service:</strong> {apt.service}</span>
                        <span><strong>Slot:</strong> {apt.date} at {apt.timeSlot}</span>
                      </div>

                      <div className="text-xs text-neutral-500 flex items-center gap-3">
                        <span>Phone: <strong className="font-mono text-neutral-700">{apt.patientPhone}</strong></span>
                        {apt.patientEmail && <span>Email: {apt.patientEmail}</span>}
                      </div>

                      {apt.notes && (
                        <p className="text-[11px] text-neutral-500 italic bg-neutral-50 p-2 rounded border border-neutral-200 mt-1">
                          Note: "{apt.notes}"
                        </p>
                      )}
                    </div>

                    {/* Actions */}
                    <div className="flex items-center gap-2 flex-wrap shrink-0">
                      <a
                        href={buildDoctorToPatientWhatsAppUrl(apt)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-3 py-1.5 rounded-lg border border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 text-xs font-semibold flex items-center gap-1.5 transition-colors"
                        title="Send appointment confirmation or status update to patient via WhatsApp"
                      >
                        <MessageCircle className="w-3.5 h-3.5 text-emerald-600" />
                        <span>WhatsApp Patient</span>
                      </a>

                      <a
                        href={buildDoctorBookingWhatsAppUrl(apt)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2.5 py-1.5 rounded-lg border border-neutral-300 text-neutral-700 hover:bg-neutral-100 text-xs font-semibold flex items-center gap-1 transition-colors"
                        title="Forward booking summary to Clinic WhatsApp (+91 6005754205)"
                      >
                        <Send className="w-3 h-3" />
                        <span>Doctor WhatsApp</span>
                      </a>

                      <a
                        href={`tel:${apt.patientPhone}`}
                        className="px-3 py-1.5 rounded-lg border border-neutral-300 text-neutral-700 hover:bg-neutral-100 text-xs font-semibold flex items-center gap-1.5 transition-colors"
                      >
                        <Phone className="w-3.5 h-3.5" />
                        <span>Call</span>
                      </a>

                      {apt.status !== 'confirmed' && (
                        <button
                          type="button"
                          onClick={() => updateAppointmentStatus(apt.id, 'confirmed')}
                          className="px-3 py-1.5 bg-emerald-700 text-white rounded-lg text-xs font-semibold hover:bg-emerald-800"
                        >
                          Confirm
                        </button>
                      )}

                      {apt.status !== 'completed' && (
                        <button
                          type="button"
                          onClick={() => updateAppointmentStatus(apt.id, 'completed')}
                          className="px-3 py-1.5 bg-neutral-900 text-white rounded-lg text-xs font-semibold hover:bg-neutral-800"
                        >
                          Mark Completed
                        </button>
                      )}

                      {apt.status !== 'cancelled' && (
                        <button
                          type="button"
                          onClick={() => updateAppointmentStatus(apt.id, 'cancelled')}
                          className="px-3 py-1.5 border border-red-300 text-red-700 rounded-lg text-xs font-semibold hover:bg-red-50"
                        >
                          Cancel
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() =>
                          requestConfirm({
                            title: 'Delete Appointment?',
                            message: `Are you sure you want to permanently delete the appointment for ${apt.patientName} (${apt.date} at ${apt.timeSlot})?`,
                            confirmLabel: 'Yes, Delete',
                            onConfirm: () => deleteAppointment(apt.id)
                          })
                        }
                        className="p-1.5 border border-neutral-300 text-neutral-400 hover:text-red-600 hover:border-red-300 rounded-lg transition-colors"
                        title="Delete Appointment"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 3: PRESCRIPTIONS & PIN ENGINE */}
      {/* ========================================================================= */}
      {activeTab === 'pins' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          {/* Left: PIN Generator */}
          <div className="lg:col-span-5 bg-white p-6 rounded-xl border border-neutral-200 shadow-xs space-y-5">
            <div>
              <h2 className="font-serif text-xl font-bold text-neutral-900 flex items-center gap-2">
                <KeyRound className="w-5 h-5 text-neutral-800" />
                <span>Issue Single-Video Patient PIN</span>
              </h2>
              <p className="text-xs text-neutral-500 mt-1">
                Single PIN · Single Video · Single Patient. Every generated PIN strictly unlocks 1 chosen video for 1 individual patient only.
              </p>
            </div>

            {pinFormError && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-red-600" />
                <span>{pinFormError}</span>
              </div>
            )}

            {generatedPinNotice && (
              <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl space-y-2 animate-in fade-in">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-mono uppercase font-bold text-emerald-800">
                    PIN Successfully Issued!
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopyPin(generatedPinNotice.code)}
                    className="text-xs text-emerald-900 font-bold underline flex items-center gap-1"
                  >
                    {copiedPin ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedPin ? 'Copied!' : 'Copy Code'}</span>
                  </button>
                </div>
                <div className="text-2xl font-mono font-bold text-neutral-950 tracking-wider">
                  {generatedPinNotice.code}
                </div>
                <div className="text-xs text-emerald-950 space-y-0.5">
                  <p>
                    Patient: <strong>{generatedPinNotice.patientName}</strong>
                  </p>
                  <p>
                    Video Unlocked: <strong>{generatedPinNotice.videoTitle || '1 Prescribed Video'}</strong>
                  </p>
                </div>
                {generatedPinNotice._syncError && (
                  <div className="p-2 bg-amber-100 border border-amber-300 rounded text-[11px] text-amber-950 space-y-1">
                    <p className="font-semibold">
                      Cloud DB Sync Failed: {generatedPinNotice._syncError}
                    </p>
                    <button
                      type="button"
                      onClick={handleCopyRepairSql}
                      className="underline font-bold"
                    >
                      Copy Updated Repair SQL (Fix access_pins table in Supabase)
                    </button>
                  </div>
                )}
                <div className="pt-1">
                  <a
                    href={buildDoctorPinWhatsAppUrl({
                      patientName: generatedPinNotice.patientName,
                      code: generatedPinNotice.code,
                      expiryDays,
                      videoCount: 1,
                      videoTitle: generatedPinNotice.videoTitle,
                      patientPhone: generatedPinNotice.patientPhone
                    })}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-800 bg-emerald-100 hover:bg-emerald-200 px-3 py-1.5 rounded-lg transition-colors"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>
                      {generatedPinNotice.patientPhone
                        ? `Send PIN to ${generatedPinNotice.patientPhone} via WhatsApp`
                        : 'Share PIN via WhatsApp'}
                    </span>
                  </a>
                </div>
              </div>
            )}

            <form onSubmit={handleCreatePin} className="space-y-4">
              {patientRecipientOptions.length > 0 && (
                <div>
                  <label className="block text-xs font-bold uppercase text-neutral-700 mb-1">
                    1. Select Individual Patient (1 Patient per PIN)
                  </label>
                  <select
                    value={pinTargetPatientId}
                    onChange={(e) => {
                      const val = e.target.value;
                      setPinTargetPatientId(val);
                      setPinFormError('');
                      const matched = patientRecipientOptions.find((p) => p.id === val);
                      if (matched) {
                        setNewPatientName(matched.name);
                        if (matched.phone) setPinPatientPhone(matched.phone);
                      }
                    }}
                    className="w-full px-3 py-2 border border-neutral-300 rounded-lg text-xs focus:outline-hidden focus:border-black bg-white"
                  >
                    <option value="">Walk-in / Enter individual patient below</option>
                    {patientRecipientOptions.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.subtitle})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold uppercase text-neutral-700 mb-1">
                  Patient Full Name *
                </label>
                <input
                  type="text"
                  required
                  value={newPatientName}
                  onChange={(e) => {
                    setNewPatientName(e.target.value);
                    setPinFormError('');
                  }}
                  placeholder="e.g. Farooq Ahmad"
                  className="w-full px-3 py-2 border border-neutral-300 rounded-lg text-xs focus:outline-hidden focus:border-black"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-neutral-700 mb-1">
                  Patient WhatsApp / Phone (Optional)
                </label>
                <input
                  type="tel"
                  value={pinPatientPhone}
                  onChange={(e) => setPinPatientPhone(e.target.value)}
                  placeholder="e.g. +91 6005754205"
                  className="w-full px-3 py-2 border border-neutral-300 rounded-lg text-xs focus:outline-hidden focus:border-black font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-neutral-700 mb-1">
                  Prescription Validity Duration
                </label>
                <select
                  value={expiryDays}
                  onChange={(e) => setExpiryDays(Number(e.target.value))}
                  className="w-full px-3 py-2 border border-neutral-300 rounded-lg text-xs focus:outline-hidden focus:border-black"
                >
                  <option value={7}>7 Days Access (Acute stabilization)</option>
                  <option value={14}>14 Days Access (Bi-weekly review)</option>
                  <option value={30}>30 Days Access (Standard monthly regimen)</option>
                  <option value={60}>60 Days Access (Comprehensive recovery)</option>
                  <option value={90}>90 Days Access (Long-term maintenance)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-neutral-700 mb-1">
                  Clinical Rationale / Notes
                </label>
                <input
                  type="text"
                  value={pinNotes}
                  onChange={(e) => setPinNotes(e.target.value)}
                  placeholder="e.g. Somatic panic management & bedtime sleep protocol"
                  className="w-full px-3 py-2 border border-neutral-300 rounded-lg text-xs focus:outline-hidden focus:border-black"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-bold uppercase text-neutral-700">
                    2. Select 1 Individual Video * (Single Video per PIN)
                  </label>
                  <span className="text-[10px] font-mono text-neutral-500">
                    {selectedVideoId ? '1 Video Selected' : 'None Selected'}
                  </span>
                </div>

                <div className="space-y-1.5 max-h-56 overflow-y-auto border border-neutral-200 rounded-lg p-2.5">
                  {interventions.length === 0 ? (
                    <div className="p-4 text-center text-xs text-neutral-500 bg-neutral-50 rounded-lg">
                      <p>No videos uploaded to practice library yet.</p>
                      <button
                        type="button"
                        onClick={() => setActiveTab('videos')}
                        className="text-black font-semibold underline mt-1 inline-block"
                      >
                        Upload videos in the Videos tab first
                      </button>
                    </div>
                  ) : (
                    interventions.map((video) => {
                      const isSelected = selectedVideoId === video.id;
                      const restricted = isVideoRestricted(video);
                      return (
                        <div
                          key={video.id}
                          onClick={() => {
                            setSelectedVideoId(video.id);
                            setPinFormError('');
                          }}
                          className={`p-2.5 rounded-lg text-xs flex items-center justify-between gap-2 cursor-pointer transition-colors ${isSelected
                            ? 'bg-neutral-900 text-white font-medium'
                            : 'bg-neutral-50 hover:bg-neutral-100 text-neutral-800'
                            }`}
                        >
                          <div className="min-w-0 pr-2 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span className="block truncate font-semibold">{video.title}</span>
                              {restricted ? (
                                <span
                                  className={`text-[9px] font-mono uppercase px-1.5 py-0.2 rounded shrink-0 ${
                                    isSelected ? 'bg-white/20 text-white' : 'bg-neutral-200 text-neutral-800'
                                  }`}
                                >
                                  PIN Locked
                                </span>
                              ) : (
                                <span
                                  className={`text-[9px] font-mono uppercase px-1.5 py-0.2 rounded shrink-0 ${
                                    isSelected ? 'bg-amber-400/20 text-amber-200' : 'bg-amber-100 text-amber-800'
                                  }`}
                                >
                                  Public
                                </span>
                              )}
                            </div>
                            <span className="text-[10px] opacity-75">{video.duration} · {video.category}</span>
                          </div>
                          <input
                            type="radio"
                            name="singlePinVideo"
                            checked={isSelected}
                            onChange={() => setSelectedVideoId(video.id)}
                            className="text-black shrink-0"
                          />
                        </div>
                      );
                    })
                  )}
                </div>

                {selectedVideoId && (() => {
                  const chosen = interventions.find((v) => v.id === selectedVideoId);
                  if (!chosen || isVideoRestricted(chosen)) return null;
                  return (
                    <div className="mt-2 p-2.5 bg-amber-50 border border-amber-200 rounded-lg text-[11px] text-amber-900 flex items-center justify-between gap-2">
                      <span>This video is currently Public. Require a PIN so patients must enter this PIN to watch it:</span>
                      <button
                        type="button"
                        onClick={() => updateIntervention(chosen.id, { isRestricted: true })}
                        className="px-2.5 py-1 bg-amber-900 text-white rounded font-semibold shrink-0 hover:bg-black"
                      >
                        Lock with PIN
                      </button>
                    </div>
                  );
                })()}
              </div>

              <button
                type="submit"
                disabled={isGeneratingPin}
                className="w-full py-2.5 bg-neutral-950 text-white text-xs font-semibold uppercase tracking-wider rounded-lg hover:bg-neutral-800 disabled:opacity-60 shadow-xs flex items-center justify-center gap-1.5"
              >
                {isGeneratingPin ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Saving Single-Video PIN...</span>
                  </>
                ) : (
                  <span>Generate Single-Video PIN</span>
                )}
              </button>
            </form>
          </div>

          {/* Right: Issued PINs Registry */}
          <div className="lg:col-span-7 bg-white p-6 rounded-xl border border-neutral-200 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-serif text-xl font-bold text-neutral-900">
                  Prescription PINs Registry
                </h2>
                <p className="text-xs text-neutral-500">
                  {pins.length} access codes issued to clinic patients
                </p>
              </div>
            </div>

            <div className="space-y-3">
              {pins.map((pin) => (
                <div
                  key={pin.id}
                  className="p-4 rounded-xl border border-neutral-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 hover:border-neutral-400 transition-colors"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-base font-bold text-neutral-950 bg-neutral-100 px-2.5 py-0.5 rounded border border-neutral-300">
                        {pin.code}
                      </span>
                      <span
                        className={`text-[9px] font-mono uppercase px-2 py-0.5 rounded font-bold ${pin.status === 'active'
                          ? 'bg-emerald-100 text-emerald-800'
                          : pin.status === 'revoked'
                            ? 'bg-red-100 text-red-800'
                            : 'bg-neutral-200 text-neutral-700'
                          }`}
                      >
                        {pin.status}
                      </span>
                    </div>

                    <div className="text-xs font-semibold text-neutral-900">
                      Patient: {pin.patientName}
                    </div>

                    <p className="text-[11px] text-neutral-500">
                      Unlocks {pin.assignedVideoIds.length} session(s) · Expires: {new Date(pin.expiresAt).toLocaleDateString()}
                    </p>

                    {pin.assignedVideoIds.length > 0 && (
                      <div className="flex flex-wrap gap-1 pt-0.5">
                        {pin.assignedVideoIds.map((vid) => {
                          const vObj = interventions.find((item) => item.id === vid);
                          return (
                            <span
                              key={vid}
                              className="text-[10px] px-2 py-0.5 rounded bg-neutral-100 border border-neutral-200 text-neutral-700 font-medium"
                            >
                              {vObj?.title || vid}
                            </span>
                          );
                        })}
                      </div>
                    )}

                    {pin.notes && (
                      <p className="text-[10px] text-neutral-400 italic">
                        Note: {pin.notes}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleCopyPin(pin.code)}
                      className="px-2.5 py-1.5 rounded-lg border border-neutral-300 text-neutral-700 hover:border-black text-xs font-medium flex items-center gap-1"
                      title="Copy PIN"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy</span>
                    </button>

                    {pin.status === 'active' && (
                      <button
                        type="button"
                        onClick={() =>
                          requestConfirm({
                            title: 'Revoke Access PIN?',
                            message: `Are you sure you want to revoke PIN ${pin.code} issued for ${pin.patientName}? They will no longer be able to unlock assigned videos with this code.`,
                            confirmLabel: 'Yes, Revoke',
                            tone: 'warning',
                            onConfirm: () => revokePin(pin.id)
                          })
                        }
                        className="px-2.5 py-1.5 rounded-lg border border-amber-300 text-amber-800 hover:bg-amber-50 text-xs font-medium"
                      >
                        Revoke
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() =>
                        requestConfirm({
                          title: 'Delete Access PIN?',
                          message: `Are you sure you want to permanently delete PIN ${pin.code} (${pin.patientName}) from the database?`,
                          confirmLabel: 'Yes, Delete',
                          onConfirm: () => deletePin(pin.id)
                        })
                      }
                      className="p-1.5 rounded-lg border border-neutral-300 text-neutral-400 hover:text-red-600 hover:border-red-300 transition-colors"
                      title="Delete PIN"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 4: INTERVENTIONS & VIDEO CMS (CLOUDINARY POWERED) */}
      {/* ========================================================================= */}
      {activeTab === 'videos' && (
        <div className="space-y-6">
          {/* Cloudinary Integration Status Bar */}
          <div className="p-4 rounded-xl border border-neutral-200 bg-white shadow-xs flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
            <div className="flex items-start sm:items-center gap-3 min-w-0 w-full">
              <div
                className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${isCloudinaryConfigured
                  ? 'bg-blue-50 text-blue-600 border border-blue-200'
                  : 'bg-amber-50 text-amber-600 border border-amber-200'
                  }`}
              >
                <Cloud className="w-5 h-5" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-serif text-sm font-bold text-neutral-900">
                    Cloudinary Clinical Video Storage
                  </span>
                  <span
                    className={`text-[9px] font-mono uppercase px-2 py-0.5 rounded font-bold shrink-0 ${isCloudinaryConfigured
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-amber-100 text-amber-800'
                      }`}
                  >
                    {isCloudinaryConfigured ? 'Live Connected' : 'Local Preview Mode'}
                  </span>
                </div>
                <p className="text-xs text-neutral-500 mt-0.5 wrap-break-word">
                  {isCloudinaryConfigured
                    ? `Cloud: ${cloudinaryService.cloudName} · Preset: ${cloudinaryService.uploadPreset} · Folder: rmc_clinical_videos`
                    : 'Add VITE_CLOUDINARY_CLOUD_NAME and VITE_CLOUDINARY_UPLOAD_PRESET in .env to stream production uploads.'}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowAddVideoModal(true)}
              className="w-full md:w-auto justify-center px-4 py-2.5 md:py-2 bg-neutral-950 text-white text-xs font-semibold uppercase tracking-wider rounded-lg hover:bg-neutral-800 flex items-center gap-1.5 shadow-xs shrink-0"
            >
              <UploadCloud className="w-3.5 h-3.5" />
              <span>Upload Video / Intervention</span>
            </button>
          </div>

          {/* Search & Category Filter */}
          <div className="bg-white p-4 rounded-xl border border-neutral-200 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 shadow-xs">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={videoSearch}
                onChange={(e) => setVideoSearch(e.target.value)}
                placeholder="Search intervention title, clinical rationale, or guidance..."
                className="w-full pl-9 pr-3 py-2 border border-neutral-200 rounded-lg text-xs focus:outline-hidden focus:border-black"
              />
            </div>

            <div className="flex items-center gap-2 overflow-x-auto pb-1 sm:pb-0">
              {['all', 'CBT', 'Mindfulness & Relaxation', 'Behavioral', 'Hypnotherapy'].map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setVideoFilter(cat)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${videoFilter === cat
                    ? 'bg-black text-white'
                    : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200'
                    }`}
                >
                  {cat === 'all' ? 'All Interventions' : cat}
                </button>
              ))}
            </div>
          </div>

          {/* Videos Grid */}
          {filteredInterventions.length === 0 ? (
            <div className="bg-white rounded-2xl border-2 border-dashed border-neutral-200 p-12 text-center space-y-4 shadow-xs">
              <div className="w-14 h-14 bg-neutral-100 rounded-full flex items-center justify-center mx-auto text-neutral-500">
                <Video className="w-6 h-6" />
              </div>
              <div className="max-w-md mx-auto space-y-1">
                <h3 className="font-serif text-lg font-bold text-neutral-950">
                  No Videos in Practice Library Yet
                </h3>
                <p className="text-xs text-neutral-500 leading-relaxed">
                  As the Doctor, all videos here are dynamic uploads. Upload therapeutic practices, guided exercises, or psychoeducational videos to stream via Cloudinary.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddVideoModal(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-neutral-950 text-white rounded-lg text-xs font-semibold uppercase tracking-wider hover:bg-neutral-800 shadow-xs"
              >
                <UploadCloud className="w-3.5 h-3.5" />
                <span>Upload First Video</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {filteredInterventions.map((video) => (
                <div
                  key={video.id}
                  className="bg-white rounded-xl border border-neutral-200 shadow-xs overflow-hidden flex flex-col justify-between hover:border-neutral-400 transition-colors"
                >
                  <div>
                    <div className="h-44 relative bg-neutral-900 group">
                      <img
                        src={video.thumbnailUrl}
                        alt={video.title}
                        className="w-full h-full object-cover opacity-80"
                      />

                      {/* Overlay Badges */}
                      <div className="absolute top-2.5 left-2.5 flex flex-wrap items-center gap-1.5">
                        <span className="text-[10px] font-mono uppercase bg-black/80 backdrop-blur-xs text-white px-2 py-0.5 rounded font-bold">
                          {video.category}
                        </span>
                        {video.isRestricted ? (
                          <span className="text-[10px] font-mono uppercase bg-neutral-900 text-white px-2 py-0.5 rounded font-bold flex items-center gap-1">
                            <Lock className="w-2.5 h-2.5" /> PIN Locked
                          </span>
                        ) : (
                          <span className="text-[10px] font-mono uppercase bg-emerald-600 text-white px-2 py-0.5 rounded font-bold flex items-center gap-1">
                            <Unlock className="w-2.5 h-2.5" /> Public
                          </span>
                        )}
                        {video.videoUrl && (
                          <span className="text-[10px] font-mono uppercase bg-blue-600 text-white px-2 py-0.5 rounded font-bold flex items-center gap-1">
                            <Film className="w-2.5 h-2.5" /> {parseVideoSource(video.videoUrl).label}
                          </span>
                        )}
                      </div>

                      <span className="absolute bottom-2.5 right-2.5 bg-black/80 text-white text-[10px] px-2 py-0.5 rounded font-mono">
                        {video.duration}
                      </span>

                      {/* Quick Preview Hover / Touch Button */}
                      <div className="absolute inset-0 bg-black/25 sm:bg-black/40 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity flex items-center justify-center">
                        <button
                          type="button"
                          onClick={() => setActiveVideo(video)}
                          className="px-3.5 py-1.5 sm:px-4 sm:py-2 bg-white text-black text-xs font-bold rounded-full shadow-lg flex items-center gap-1.5 hover:scale-105 transition-transform"
                        >
                          <Play className="w-3.5 h-3.5 fill-black" />
                          <span>Preview Session</span>
                        </button>
                      </div>
                    </div>

                    <div className="p-4 space-y-2">
                      <h3 className="font-serif text-base font-bold text-neutral-950 leading-snug">
                        {video.title}
                      </h3>
                      <p className="text-xs text-neutral-600 line-clamp-2">
                        {video.description}
                      </p>
                      {video.clinicalRationale && (
                        <p className="text-[11px] text-neutral-500 italic line-clamp-1">
                          Rationale: {video.clinicalRationale}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="p-4 pt-3 border-t border-neutral-100 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[10px] text-neutral-400 font-mono truncate max-w-[140px] sm:max-w-[180px]">
                      ID: {video.id}
                    </span>
                    <div className="flex flex-wrap items-center gap-2.5">
                      {isVideoRestricted(video) && (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedVideoId(video.id);
                            setActiveTab('pins');
                          }}
                          className={`text-[11px] font-semibold px-2 py-0.5 rounded border transition-colors ${
                            pins.some(
                              (p) =>
                                p.status === 'active' &&
                                new Date(p.expiresAt).getTime() > Date.now() &&
                                p.assignedVideoIds.includes(video.id)
                            )
                              ? 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                              : 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100'
                          }`}
                          title="Issue or assign a PIN for this specific video"
                        >
                          {(() => {
                            const activeCount = pins.filter(
                              (p) =>
                                p.status === 'active' &&
                                new Date(p.expiresAt).getTime() > Date.now() &&
                                p.assignedVideoIds.includes(video.id)
                            ).length;
                            return activeCount > 0 ? `${activeCount} Active PIN(s)` : '+ Issue PIN';
                          })()}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setEditingThumbVideo(video);
                          setEditingThumbValue(video.thumbnailUrl || '');
                        }}
                        className="text-xs font-semibold text-neutral-700 hover:text-black inline-flex items-center gap-1 underline"
                        title="Change video thumbnail"
                      >
                        <ImageIcon className="w-3 h-3" />
                        <span>Thumbnail</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => updateIntervention(video.id, { isRestricted: !video.isRestricted })}
                        className="text-xs font-semibold text-neutral-700 hover:text-black underline"
                      >
                        {video.isRestricted ? 'Make Public' : 'Require PIN'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          requestConfirm({
                            title: 'Delete Intervention Video?',
                            message: `Are you sure you want to permanently delete "${video.title}" from the clinic video library and database?`,
                            confirmLabel: 'Yes, Delete',
                            onConfirm: () => deleteIntervention(video.id)
                          })
                        }
                        className="text-red-600 hover:text-red-800 p-1"
                        title="Delete Intervention"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 5: ARTICLES & PSYCHOEDUCATION CMS */}
      {/* ========================================================================= */}
      {activeTab === 'articles' && (
        <div className="space-y-6">
          <div className="bg-white p-6 rounded-xl border border-neutral-200 shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div>
              <h2 className="font-serif text-xl font-bold text-neutral-950">
                Psychoeducational Articles & Patient Guides
              </h2>
              <p className="text-xs text-neutral-500">
                Publish articles on anxiety, panic regulation, hypnotherapy mechanisms, and insomnia sleep hygiene.
              </p>
            </div>

            <button
              type="button"
              onClick={() => setShowAddArticleModal(true)}
              className="px-4 py-2 bg-neutral-950 text-white text-xs font-semibold uppercase tracking-wider rounded-lg hover:bg-neutral-800 flex items-center gap-1.5 shadow-xs"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Write Article</span>
            </button>
          </div>

          {articles.length === 0 ? (
            <div className="bg-white rounded-2xl border-2 border-dashed border-neutral-200 p-12 text-center space-y-4 shadow-xs">
              <div className="w-14 h-14 bg-neutral-100 rounded-full flex items-center justify-center mx-auto text-neutral-500">
                <FileText className="w-6 h-6" />
              </div>
              <div className="max-w-md mx-auto space-y-1">
                <h3 className="font-serif text-lg font-bold text-neutral-950">
                  No Articles Published Yet
                </h3>
                <p className="text-xs text-neutral-500 leading-relaxed">
                  Articles are dynamic doctor publications. Use "+ Write Article" to author clinical psychoeducational guides for your patients.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddArticleModal(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-neutral-950 text-white rounded-lg text-xs font-semibold uppercase tracking-wider hover:bg-neutral-800 shadow-xs"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Write First Article</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {articles.map((article) => (
                <div
                  key={article.id}
                  className="bg-white rounded-xl border border-neutral-200 shadow-xs p-5 flex flex-col justify-between space-y-4 hover:border-neutral-400 transition-colors"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs text-neutral-500">
                      <span className="font-mono uppercase font-bold text-neutral-800">{article.category}</span>
                      <span>{article.publishedDate} · {article.readTime}</span>
                    </div>
                    <h3 className="font-serif text-lg font-bold text-neutral-950">
                      {article.title}
                    </h3>
                    <p className="text-xs text-neutral-600 leading-relaxed">
                      {article.summary}
                    </p>
                  </div>

                  <div className="pt-2 border-t border-neutral-100 flex items-center justify-between text-xs text-neutral-500">
                    <span>Author: {article.author}</span>
                    <div className="flex items-center gap-3">
                      <span className="text-[10px] font-mono">ID: {article.id}</span>
                      <button
                        type="button"
                        onClick={() =>
                          requestConfirm({
                            title: 'Delete Article?',
                            message: `Are you sure you want to permanently delete article "${article.title}" from the database?`,
                            confirmLabel: 'Yes, Delete',
                            onConfirm: () => deleteArticle(article.id)
                          })
                        }
                        className="text-neutral-400 hover:text-red-600 p-1"
                        title="Delete Article"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB: WORDS & MOMENTS GALLERY (CLIENT ARTWORK & TOKENS OF GRATITUDE) */}
      {/* ========================================================================= */}
      {activeTab === 'moments' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-white p-6 rounded-2xl border border-neutral-200 shadow-xs">
            <div>
              <span className="text-[10px] font-mono uppercase bg-neutral-100 text-neutral-800 px-2.5 py-0.5 rounded font-bold">
                Public Gallery Management
              </span>
              <h2 className="font-serif text-2xl font-bold text-neutral-950 mt-1">
                Words and Moments Gallery
              </h2>
              <p className="text-xs text-neutral-500 mt-0.5">
                Manage client artwork, appreciation letters, and tokens of gratitude displayed in Section 7 of the clinic homepage. Only you (Yehya Hassan) can add and manage these photos.
              </p>
            </div>

            <button
              type="button"
              onClick={() => setShowAddMomentModal(true)}
              className="px-4 py-2.5 bg-neutral-950 text-white text-xs font-semibold uppercase tracking-wider rounded-lg hover:bg-neutral-800 flex items-center gap-2 shadow-xs transition-colors self-start sm:self-auto"
            >
              <Plus className="w-4 h-4" />
              <span>Add Photo & Caption</span>
            </button>
          </div>

          {moments.length === 0 ? (
            <div className="bg-white rounded-2xl border-2 border-dashed border-neutral-200 p-12 text-center space-y-4 shadow-xs">
              <div className="w-14 h-14 bg-neutral-100 rounded-full flex items-center justify-center mx-auto text-neutral-500">
                <Sparkles className="w-6 h-6 text-amber-500" />
              </div>
              <div className="max-w-md mx-auto space-y-1">
                <h3 className="font-serif text-lg font-bold text-neutral-950">
                  No Moments Added Yet
                </h3>
                <p className="text-xs text-neutral-500 leading-relaxed">
                  Add photos of artwork, handwritten letters, and tokens of gratitude gifted by clients to inspire hope and showcase therapeutic breakthroughs.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddMomentModal(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-neutral-950 text-white rounded-lg text-xs font-semibold uppercase tracking-wider hover:bg-neutral-800 shadow-xs"
              >
                <Plus className="w-4 h-4" />
                <span>Add First Moment</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {moments.map((moment) => (
                <div
                  key={moment.id}
                  className="bg-white rounded-xl border border-neutral-200 overflow-hidden shadow-xs hover:shadow-md transition-all flex flex-col justify-between"
                >
                  <div>
                    <div className="relative aspect-4/5 w-full bg-neutral-900 overflow-hidden">
                      <img
                        src={moment.imageUrl}
                        alt={moment.title || moment.date}
                        className="w-full h-full object-cover object-center"
                      />
                      <div className="absolute top-2 right-2 bg-black/70 text-white px-2.5 py-1 rounded text-[10px] font-mono">
                        {moment.date}
                      </div>
                    </div>

                    <div className="p-4 space-y-2">
                      {moment.title && (
                        <h4 className="font-serif font-bold text-sm text-neutral-950">
                          {moment.title}
                        </h4>
                      )}
                      <p className="text-xs text-neutral-700 italic leading-relaxed">
                        “{moment.caption}”
                      </p>
                    </div>
                  </div>

                  <div className="p-3 bg-neutral-50 border-t border-neutral-100 flex items-center justify-between text-xs">
                    <span className="text-[10px] font-mono text-neutral-400">
                      ID: {moment.id.slice(0, 16)}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        requestConfirm({
                          title: 'Delete Homepage Moment?',
                          message: `Are you sure you want to permanently delete "${moment.title || 'this gallery photo'}" from the homepage gallery and database?`,
                          confirmLabel: 'Yes, Delete',
                          onConfirm: () => deleteMoment(moment.id)
                        })
                      }
                      className="inline-flex items-center gap-1 text-red-600 hover:text-red-800 font-semibold text-[11px] px-2 py-1 rounded hover:bg-red-50 transition-colors"
                      title="Delete Moment"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 6: NOTIFICATION & BROADCAST CENTER */}
      {/* ========================================================================= */}
      {activeTab === 'broadcast' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8">
          {/* Send Broadcast */}
          <div className="lg:col-span-5 bg-white p-4 sm:p-6 rounded-xl border border-neutral-200 shadow-xs space-y-4">
            <div>
              <h2 className="font-serif text-xl font-bold text-neutral-900 flex items-center gap-2">
                <Bell className="w-5 h-5 text-neutral-800" />
                <span>Broadcast Patient Notice</span>
              </h2>
              <p className="text-xs text-neutral-500 mt-1">
                Send an immediate live clinical alert, schedule update, or wellness reminder to all patients.
              </p>
            </div>

            {broadcastSent && lastBroadcast && (
              <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-900 text-xs space-y-2 animate-in fade-in">
                <div className="flex items-center gap-2 font-semibold">
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-700" />
                  <span>Live clinical notification sent to all patients!</span>
                </div>
                <a
                  href={buildClinicBroadcastWhatsAppUrl(lastBroadcast.title, lastBroadcast.message)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded text-[11px] font-bold transition-colors"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>Also Share Broadcast on WhatsApp</span>
                </a>
              </div>
            )}

            <form onSubmit={handleBroadcast} className="space-y-3.5">
              <div>
                <label className="block text-xs font-bold uppercase text-neutral-700 mb-1">
                  Recipient Scope
                </label>
                <select
                  value={broadcastTarget}
                  onChange={(e) => setBroadcastTarget(e.target.value)}
                  className="w-full px-3 py-2 border border-neutral-300 rounded-lg text-xs focus:outline-hidden focus:border-black bg-white"
                >
                  <option value="all">All Patients & Website Visitors (Public Broadcast)</option>
                  {patientRecipientOptions.map((p) => (
                    <option key={p.id} value={p.id}>
                      Private Patient: {p.name} ({p.subtitle})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-neutral-700 mb-1">
                  Notice Headline *
                </label>
                <input
                  type="text"
                  required
                  value={broadcastTitle}
                  onChange={(e) => setBroadcastTitle(e.target.value)}
                  placeholder="e.g. In-Clinic Schedule Update for Saturday"
                  className="w-full px-3 py-2 border border-neutral-300 rounded-lg text-xs focus:outline-hidden focus:border-black"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-neutral-700 mb-1">
                  Message Details *
                </label>
                <textarea
                  required
                  rows={4}
                  value={broadcastMsg}
                  onChange={(e) => setBroadcastMsg(e.target.value)}
                  placeholder="e.g. Please be advised that Yehya Hassan will conduct in-clinic consultations at Tak Mohalla Road from 10:00 AM."
                  className="w-full px-3 py-2 border border-neutral-300 rounded-lg text-xs focus:outline-hidden focus:border-black"
                />
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <button
                  type="submit"
                  className="flex-1 py-2.5 px-4 bg-neutral-950 text-white text-xs font-semibold uppercase tracking-wider rounded-lg hover:bg-neutral-800 flex items-center justify-center gap-1.5 shadow-xs"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{broadcastTarget === 'all' ? 'Broadcast Live' : 'Send Notification'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    broadcastNotification(
                      'Clinic Notification Active',
                      `Live test alert from ${docName} (${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}).`,
                      'all'
                    );
                    setBroadcastSent(true);
                    setLastBroadcast({
                      title: 'Clinic Notification Active',
                      message: `Live notice from ${docName} at Reality Mind Clinic.`
                    });
                  }}
                  className="px-3.5 py-2.5 border border-neutral-300 text-neutral-800 hover:border-black rounded-lg text-xs font-semibold whitespace-nowrap"
                >
                  Send Test Alert
                </button>
              </div>
            </form>
          </div>

          {/* Notification History & Doctor Alerts */}
          <div className="lg:col-span-7 bg-white p-4 sm:p-6 rounded-xl border border-neutral-200 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-serif text-xl font-bold text-neutral-900">
                  Live Alerts & Notification History ({filteredAdminNotifications.length})
                </h2>
                <p className="text-[11px] text-neutral-500">
                  {adminUnreadCount > 0 ? `${adminUnreadCount} unread update(s)` : 'All notifications read'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleRefreshAppointments}
                  disabled={isSyncingApts}
                  className="px-2.5 py-1.5 border border-neutral-300 rounded-lg text-[11px] font-semibold hover:border-black flex items-center gap-1"
                >
                  <RefreshCw className={`w-3 h-3 ${isSyncingApts ? 'animate-spin' : ''}`} />
                  <span>Sync</span>
                </button>
                {adminUnreadCount > 0 && (
                  <button
                    type="button"
                    onClick={() => markAllNotificationsAsRead(doctorInboxNotifications.map((n) => n.id))}
                    className="px-2.5 py-1.5 bg-neutral-950 text-white rounded-lg text-[11px] font-semibold hover:bg-neutral-800"
                  >
                    Mark All Read
                  </button>
                )}
                {doctorInboxNotifications.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      requestConfirm({
                        title: 'Clear Doctor Inbox?',
                        message: `Are you sure you want to clear ${doctorInboxNotifications.length} alert(s) from your Doctor notification inbox?`,
                        confirmLabel: 'Yes, Clear Inbox',
                        onConfirm: () => clearNotifications(doctorInboxNotifications.map((n) => n.id))
                      })
                    }
                    className="px-2.5 py-1.5 border border-neutral-200 text-neutral-600 hover:text-red-600 rounded-lg text-[11px] font-semibold"
                  >
                    Clear All
                  </button>
                )}
              </div>
            </div>

            <div className="flex items-center gap-1 bg-neutral-100 p-1 rounded-lg w-full sm:w-fit overflow-x-auto no-scrollbar">
              {[
                { id: 'all', label: 'All Alerts' },
                { id: 'bookings', label: 'Patient Bookings' },
                { id: 'broadcasts', label: 'Broadcasts' }
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setNotifHistoryFilter(opt.id as any)}
                  className={`px-3 py-1 text-[11px] font-semibold rounded-md whitespace-nowrap shrink-0 transition-colors ${notifHistoryFilter === opt.id
                    ? 'bg-white text-black shadow-xs'
                    : 'text-neutral-600 hover:text-black'
                    }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="space-y-3 max-h-[500px] overflow-y-auto pr-1">
              {filteredAdminNotifications.length === 0 ? (
                <div className="p-8 text-center text-xs text-neutral-400 border border-dashed border-neutral-200 rounded-lg">
                  No notifications in this category yet.
                </div>
              ) : (
                filteredAdminNotifications.map((notif) => (
                  <div
                    key={notif.id}
                    onClick={() => !notif.read && markNotificationAsRead(notif.id)}
                    className={`p-3.5 rounded-lg border space-y-1.5 transition-colors cursor-pointer ${notif.read
                      ? 'border-neutral-200 bg-neutral-50/60'
                      : 'border-emerald-300 bg-emerald-50/50'
                      }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        {!notif.read && <span className="w-2 h-2 rounded-full bg-emerald-600 shrink-0" />}
                        <span className="font-bold text-neutral-900 truncate">{notif.title}</span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-[10px] text-neutral-400 font-mono">{notif.date}</span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            requestConfirm({
                              title: 'Delete Notification?',
                              message: `Are you sure you want to permanently delete "${notif.title}" from the database?`,
                              confirmLabel: 'Yes, Delete',
                              onConfirm: () => deleteNotificationGlobal(notif.id)
                            });
                          }}
                          title="Delete notification globally"
                          className="text-neutral-400 hover:text-red-600 p-0.5 transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <p className="text-xs text-neutral-700 leading-relaxed">
                      {notif.message}
                    </p>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-neutral-500 font-mono pt-0.5">
                      <span>
                        Target: {notif.userId} · {notif.read ? 'Read' : 'Unread'}
                      </span>
                      {notif.type === 'appointment' && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setActiveTab('appointments');
                          }}
                          className="text-emerald-700 hover:text-emerald-900 font-sans font-bold underline"
                        >
                          Open Appointments Roster →
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 7: DOCTOR & CLINIC PRACTICE PROFILE */}
      {/* ========================================================================= */}
      {activeTab === 'profile' && (
        <div className="max-w-3xl mx-auto bg-white rounded-2xl border border-neutral-200 p-6 sm:p-8 shadow-xs space-y-6">
          <div className="border-b border-neutral-100 pb-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div>
              <span className="text-[10px] font-mono uppercase bg-neutral-100 text-neutral-800 px-2.5 py-0.5 rounded font-bold">
                Doctor Administration
              </span>
              <h2 className="font-serif text-2xl font-bold text-neutral-950 mt-1">
                Doctor Profile & Practice Information
              </h2>
              <p className="text-xs text-neutral-500">
                Update clinical credentials, consultation helpline, and Bijbehara clinic timings.
              </p>
            </div>
          </div>

          {docProfileSaved && (
            <div className="p-3.5 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs rounded-xl flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>Doctor and clinic profile updated successfully!</span>
            </div>
          )}

          <form onSubmit={handleSaveDocProfile} className="space-y-4 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[11px] font-bold uppercase text-neutral-700 mb-1.5">
                  Doctor / Consultant Name *
                </label>
                <input
                  type="text"
                  required
                  value={docName}
                  onChange={(e) => setDocName(e.target.value)}
                  className="w-full p-2.5 border border-neutral-300 rounded-lg text-xs focus:outline-hidden focus:border-black font-semibold"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase text-neutral-700 mb-1.5">
                  Direct Phone (WhatsApp Enabled) *
                </label>
                <input
                  type="tel"
                  required
                  value={docPhone}
                  onChange={(e) => setDocPhone(e.target.value)}
                  className="w-full p-2.5 border border-neutral-300 rounded-lg text-xs focus:outline-hidden focus:border-black font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[11px] font-bold uppercase text-neutral-700 mb-1.5">
                  Official Consultation Email *
                </label>
                <input
                  type="email"
                  required
                  value={docEmail}
                  onChange={(e) => setDocEmail(e.target.value)}
                  className="w-full p-2.5 border border-neutral-300 rounded-lg text-xs focus:outline-hidden focus:border-black"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase text-neutral-700 mb-1.5">
                  Practice Timings
                </label>
                <input
                  type="text"
                  value={clinicHours}
                  onChange={(e) => setClinicHours(e.target.value)}
                  className="w-full p-2.5 border border-neutral-300 rounded-lg text-xs focus:outline-hidden focus:border-black"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase text-neutral-700 mb-1.5">
                Physical Clinic Address
              </label>
              <input
                type="text"
                value={clinicAddress}
                onChange={(e) => setClinicAddress(e.target.value)}
                className="w-full p-2.5 border border-neutral-300 rounded-lg text-xs focus:outline-hidden focus:border-black"
              />
            </div>

            <div className="p-3 bg-neutral-50 rounded-xl border border-neutral-200 text-neutral-600 space-y-1.5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-0.5 text-[11px]">
                <span>Admin Authority:</span>
                <span className="font-bold text-neutral-900">Yehya Hassan (Full Administrative Rights)</span>
              </div>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-0.5 text-[11px]">
                <span>Portal Permissions:</span>
                <span className="text-emerald-700 font-semibold">✓ Appointments, Videos, PINs, Articles & Patient View</span>
              </div>
            </div>

            <button
              type="submit"
              className="w-full py-3 bg-neutral-950 text-white rounded-lg text-xs font-semibold uppercase tracking-wider hover:bg-neutral-800 transition-all shadow-xs"
            >
              Save Doctor & Practice Profile
            </button>
          </form>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: ADD IN-CLINIC APPOINTMENT */}
      {/* ========================================================================= */}
      {showAddAptModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-lg w-full border border-neutral-200 shadow-2xl p-4 sm:p-6 space-y-4 animate-in fade-in max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between gap-2 border-b border-neutral-200 pb-3">
              <h3 className="font-serif text-base sm:text-lg font-bold text-neutral-950">
                Book Consultation (Doctor Manual Entry)
              </h3>
              <button
                type="button"
                onClick={() => setShowAddAptModal(false)}
                className="text-neutral-400 hover:text-black shrink-0"
              >
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleAddAppointment} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold uppercase text-neutral-700 mb-1">
                    Patient Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={newAptName}
                    onChange={(e) => setNewAptName(e.target.value)}
                    placeholder="Patient name"
                    className="w-full px-3 py-2 border border-neutral-300 rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase text-neutral-700 mb-1">
                    Phone Number *
                  </label>
                  <input
                    type="tel"
                    required
                    value={newAptPhone}
                    onChange={(e) => setNewAptPhone(e.target.value)}
                    placeholder="+91 6005754205"
                    className="w-full px-3 py-2 border border-neutral-300 rounded-lg text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold uppercase text-neutral-700 mb-1">
                    Service
                  </label>
                  <select
                    value={newAptService}
                    onChange={(e) => setNewAptService(e.target.value as any)}
                    className="w-full px-3 py-2 border border-neutral-300 rounded-lg text-xs"
                  >
                    <option value="Psychotherapy">Psychotherapy</option>
                    <option value="Clinical Hypnotherapy">Clinical Hypnotherapy</option>
                    <option value="Mental Health & Wellbeing">Mental Health & Wellbeing</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase text-neutral-700 mb-1">
                    Clinical Focus
                  </label>
                  <select
                    value={newAptTreatmentArea}
                    onChange={(e) => setNewAptTreatmentArea(e.target.value as any)}
                    className="w-full px-3 py-2 border border-neutral-300 rounded-lg text-xs"
                  >
                    <option value="Anxiety">Anxiety</option>
                    <option value="Depression">Depression</option>
                    <option value="OCD">OCD</option>
                    <option value="Overthinking">Overthinking</option>
                    <option value="Fear & Phobias">Fear & Phobias</option>
                    <option value="Sleep Problems">Sleep Problems</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-2">
                <div>
                  <label className="block text-[11px] font-bold uppercase text-neutral-700 mb-1">
                    Type
                  </label>
                  <select
                    value={newAptType}
                    onChange={(e) => setNewAptType(e.target.value as any)}
                    className="w-full px-2.5 sm:px-2 py-2 border border-neutral-300 rounded-lg text-xs"
                  >
                    <option value="offline">In-Clinic</option>
                    <option value="online">Online</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase text-neutral-700 mb-1">
                    Date
                  </label>
                  <input
                    type="date"
                    value={newAptDate}
                    onChange={(e) => setNewAptDate(e.target.value)}
                    className="w-full px-2.5 sm:px-2 py-2 border border-neutral-300 rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase text-neutral-700 mb-1">
                    Slot Time
                  </label>
                  <input
                    type="text"
                    value={newAptTimeSlot}
                    onChange={(e) => setNewAptTimeSlot(e.target.value)}
                    placeholder="10:00 AM"
                    className="w-full px-2.5 sm:px-2 py-2 border border-neutral-300 rounded-lg text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase text-neutral-700 mb-1">
                  Clinical Notes
                </label>
                <input
                  type="text"
                  value={newAptNotes}
                  onChange={(e) => setNewAptNotes(e.target.value)}
                  placeholder="Intake assessment or follow-up notes"
                  className="w-full px-3 py-2 border border-neutral-300 rounded-lg text-xs"
                />
              </div>

              <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddAptModal(false)}
                  className="w-full sm:w-auto px-4 py-2 border border-neutral-300 rounded-lg text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="w-full sm:w-auto px-5 py-2.5 sm:py-2 bg-neutral-950 text-white rounded-lg text-xs font-semibold uppercase tracking-wider"
                >
                  Book Appointment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: ADD INTERVENTION VIDEO (CLOUDINARY UPLOAD) */}
      {/* ========================================================================= */}
      {showAddVideoModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-xl w-full border border-neutral-200 shadow-2xl p-4 sm:p-6 space-y-4 animate-in fade-in max-h-[92vh] overflow-y-auto">
            {/* Modal Header */}
            <div className="flex items-start justify-between gap-2 border-b border-neutral-200 pb-3">
              <div className="min-w-0">
                <h3 className="font-serif text-base sm:text-lg font-bold text-neutral-950 flex items-center gap-2">
                  <Film className="w-5 h-5 text-blue-600 shrink-0" />
                  <span>Upload & Prescribe Intervention Video</span>
                </h3>
                <p className="text-xs text-neutral-500 mt-0.5">
                  Upload a video file or paste a video link, customize this video&apos;s individual thumbnail, and set PIN or public access.
                </p>
              </div>
              <button
                type="button"
                onClick={resetVideoForm}
                className="text-neutral-400 hover:text-black p-1 shrink-0"
              >
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            {/* Video Source Selector: Upload File vs Use Link */}
            <VideoSourceSelector
              onChange={({ videoUrl, thumbnailUrl, duration, suggestedTitle }) => {
                setSelectedVideoUrl(videoUrl);
                setSelectedVideoThumbnail(thumbnailUrl || '');
                if (duration) setNewVideoDuration(duration);
                if (suggestedTitle && !newVideoTitle.trim()) {
                  setNewVideoTitle(suggestedTitle);
                }
              }}
              onUploadingChange={setIsUploadingVideo}
              error={videoUploadError}
              onClearError={() => setVideoUploadError('')}
            />

            <form onSubmit={handleAddVideo} className="space-y-3 pt-2 border-t border-neutral-200">
              <div>
                <label className="block text-[11px] font-bold uppercase text-neutral-700 mb-1">
                  Session Title *
                </label>
                <input
                  type="text"
                  required
                  value={newVideoTitle}
                  onChange={(e) => setNewVideoTitle(e.target.value)}
                  placeholder="e.g. Diaphragmatic Nervous System Reset"
                  className="w-full px-3 py-2 border border-neutral-300 rounded-lg text-xs focus:outline-hidden focus:border-black"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold uppercase text-neutral-700 mb-1">
                    Duration
                  </label>
                  <input
                    type="text"
                    value={newVideoDuration}
                    onChange={(e) => setNewVideoDuration(e.target.value)}
                    placeholder="15 mins"
                    className="w-full px-3 py-2 border border-neutral-300 rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase text-neutral-700 mb-1">
                    Access Level
                  </label>
                  <select
                    value={newVideoIsRestricted ? 'restricted' : 'public'}
                    onChange={(e) => setNewVideoIsRestricted(e.target.value === 'restricted')}
                    className="w-full px-3 py-2 border border-neutral-300 rounded-lg text-xs"
                  >
                    <option value="restricted">PIN Restricted (Doctor Prescribed)</option>
                    <option value="public">Public (Freely accessible)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase text-neutral-700 mb-1">
                  Description & Guidance
                </label>
                <textarea
                  rows={3}
                  value={newVideoDesc}
                  onChange={(e) => setNewVideoDesc(e.target.value)}
                  placeholder="Clinical instructions for the patient when watching and practicing"
                  className="w-full px-3 py-2 border border-neutral-300 rounded-lg text-xs"
                />
              </div>

              <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2 border-t border-neutral-100">
                <button
                  type="button"
                  onClick={resetVideoForm}
                  className="w-full sm:w-auto px-4 py-2 border border-neutral-300 rounded-lg text-xs font-semibold hover:border-black"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isUploadingVideo}
                  className="w-full sm:w-auto justify-center px-5 py-2.5 sm:py-2 bg-neutral-950 text-white rounded-lg text-xs font-semibold uppercase tracking-wider hover:bg-neutral-800 disabled:opacity-50 flex items-center gap-1.5 shadow-xs"
                >
                  {isUploadingVideo ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Uploading Media...</span>
                    </>
                  ) : (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>Save Intervention & Video</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: EDIT INDIVIDUAL VIDEO THUMBNAIL */}
      {/* ========================================================================= */}
      {editingThumbVideo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full border border-neutral-200 shadow-2xl p-4 sm:p-6 space-y-4 animate-in fade-in">
            <div className="flex items-start justify-between gap-2 border-b border-neutral-200 pb-3">
              <div className="min-w-0">
                <h3 className="font-serif text-base sm:text-lg font-bold text-neutral-950 flex items-center gap-2">
                  <ImageIcon className="w-4 h-4 text-neutral-800 shrink-0" />
                  <span>Change Video Thumbnail</span>
                </h3>
                <p className="text-xs text-neutral-500 mt-0.5 truncate">
                  {editingThumbVideo.title}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setEditingThumbVideo(null);
                  setEditingThumbValue('');
                }}
                className="text-neutral-400 hover:text-black p-1 shrink-0"
              >
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            <ThumbnailSelector
              value={editingThumbValue}
              autoThumbnailUrl={
                (editingThumbVideo.videoUrl && parseVideoSource(editingThumbVideo.videoUrl).thumbnailUrl) ||
                DEFAULT_VIDEO_THUMBNAIL
              }
              onChange={(url) => setEditingThumbValue(url)}
              onUploadingChange={setIsUpdatingThumb}
            />

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2 border-t border-neutral-100">
              <button
                type="button"
                onClick={() => {
                  setEditingThumbVideo(null);
                  setEditingThumbValue('');
                }}
                className="w-full sm:w-auto px-4 py-2 border border-neutral-300 rounded-lg text-xs font-semibold hover:border-black"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isUpdatingThumb}
                onClick={async () => {
                  const finalUrl =
                    editingThumbValue.trim() ||
                    (editingThumbVideo.videoUrl && parseVideoSource(editingThumbVideo.videoUrl).thumbnailUrl) ||
                    DEFAULT_VIDEO_THUMBNAIL;
                  await updateIntervention(editingThumbVideo.id, { thumbnailUrl: finalUrl });
                  setEditingThumbVideo(null);
                  setEditingThumbValue('');
                }}
                className="w-full sm:w-auto justify-center px-5 py-2.5 sm:py-2 bg-neutral-950 text-white rounded-lg text-xs font-semibold uppercase tracking-wider hover:bg-neutral-800 disabled:opacity-50 flex items-center gap-1.5"
              >
                {isUpdatingThumb ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Uploading Thumbnail...</span>
                  </>
                ) : (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>Save Thumbnail</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: WRITE ARTICLE */}
      {/* ========================================================================= */}
      {showAddArticleModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-lg w-full border border-neutral-200 shadow-2xl p-4 sm:p-6 space-y-4 animate-in fade-in max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between gap-2 border-b border-neutral-200 pb-3">
              <h3 className="font-serif text-base sm:text-lg font-bold text-neutral-950">
                Write Psychoeducational Article
              </h3>
              <button
                type="button"
                onClick={() => setShowAddArticleModal(false)}
                className="text-neutral-400 hover:text-black shrink-0"
              >
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleAddArticle} className="space-y-3">
              <div>
                <label className="block text-[11px] font-bold uppercase text-neutral-700 mb-1">
                  Article Title *
                </label>
                <input
                  type="text"
                  required
                  value={newArticleTitle}
                  onChange={(e) => setNewArticleTitle(e.target.value)}
                  placeholder="e.g. Somatic Grounding Techniques for Acute Anxiety"
                  className="w-full px-3 py-2 border border-neutral-300 rounded-lg text-xs"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase text-neutral-700 mb-1">
                  Category
                </label>
                <select
                  value={newArticleCategory}
                  onChange={(e) => setNewArticleCategory(e.target.value)}
                  className="w-full px-3 py-2 border border-neutral-300 rounded-lg text-xs"
                >
                  <option value="Anxiety & Panic">Anxiety & Panic</option>
                  <option value="Clinical Hypnotherapy">Clinical Hypnotherapy</option>
                  <option value="Sleep & Insomnia">Sleep & Insomnia</option>
                  <option value="CBT Mindset">CBT Mindset</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase text-neutral-700 mb-1">
                  Summary / Excerpt
                </label>
                <textarea
                  rows={2}
                  value={newArticleSummary}
                  onChange={(e) => setNewArticleSummary(e.target.value)}
                  placeholder="Brief 1-2 sentence overview for patient preview card"
                  className="w-full px-3 py-2 border border-neutral-300 rounded-lg text-xs"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase text-neutral-700 mb-1">
                  Article Body Text
                </label>
                <textarea
                  rows={4}
                  value={newArticleBody}
                  onChange={(e) => setNewArticleBody(e.target.value)}
                  placeholder="Clinical guidance, explanations, and advice for clients"
                  className="w-full px-3 py-2 border border-neutral-300 rounded-lg text-xs"
                />
              </div>

              <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddArticleModal(false)}
                  className="w-full sm:w-auto px-4 py-2 border border-neutral-300 rounded-lg text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="w-full sm:w-auto px-5 py-2.5 sm:py-2 bg-neutral-950 text-white rounded-lg text-xs font-semibold uppercase tracking-wider"
                >
                  Publish Article
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: ADD WORDS & MOMENTS PHOTO */}
      {/* ========================================================================= */}
      {showAddMomentModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-lg w-full border border-neutral-200 shadow-2xl p-4 sm:p-6 space-y-4 animate-in fade-in max-h-[92vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-2 border-b border-neutral-200 pb-3">
              <div className="min-w-0">
                <span className="text-[10px] uppercase font-mono tracking-widest text-neutral-400">
                  Section 7 · Homepage
                </span>
                <h3 className="font-serif text-base sm:text-lg font-bold text-neutral-950">
                  Add Word & Moment Photo
                </h3>
              </div>
              <button
                type="button"
                onClick={resetMomentForm}
                className="text-neutral-400 hover:text-black transition-colors shrink-0"
              >
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleAddMoment} className="space-y-4">
              {/* Photo Upload Zone */}
              <div>
                <label className="block text-[11px] font-bold uppercase text-neutral-700 mb-1.5">
                  Client Artwork / Gratitude Photo *
                </label>

                {uploadedMomentImageUrl ? (
                  <div className="relative rounded-xl border border-neutral-200 overflow-hidden bg-neutral-950 p-2 flex items-center justify-center">
                    <img
                      src={uploadedMomentImageUrl}
                      alt="Uploaded preview"
                      className="max-h-48 w-auto rounded object-contain"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setUploadedMomentImageUrl('');
                        setMomentFile(null);
                        setMomentUploadProgress(0);
                      }}
                      className="absolute top-3 right-3 bg-red-600 hover:bg-red-700 text-white p-1.5 rounded-full shadow-md text-xs cursor-pointer"
                      title="Remove and change photo"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <label
                      htmlFor="moment-file-input"
                      className={`relative flex flex-col items-center justify-center p-6 border-2 border-dashed rounded-xl cursor-pointer transition-colors ${isUploadingMoment
                        ? 'border-neutral-400 bg-neutral-50 cursor-wait'
                        : 'border-neutral-300 hover:border-black bg-neutral-50/60 hover:bg-neutral-50'
                        }`}
                    >
                      <input
                        id="moment-file-input"
                        type="file"
                        accept="image/*"
                        disabled={isUploadingMoment}
                        onChange={handleMomentFileSelect}
                        className="hidden"
                      />

                      {isUploadingMoment ? (
                        <div className="space-y-2 text-center w-full max-w-xs">
                          <Loader2 className="w-7 h-7 text-black animate-spin mx-auto" />
                          <p className="text-xs font-semibold text-neutral-800">
                            Uploading photo to Cloudinary...
                          </p>
                          <div className="w-full bg-neutral-200 rounded-full h-2 overflow-hidden">
                            <div
                              className="bg-black h-2 rounded-full transition-all duration-300"
                              style={{ width: `${momentUploadProgress}%` }}
                            />
                          </div>
                          <span className="text-[10px] text-neutral-500 font-mono">
                            {momentUploadProgress}%
                          </span>
                        </div>
                      ) : (
                        <div className="text-center space-y-1.5">
                          <div className="w-10 h-10 rounded-full bg-neutral-200/80 flex items-center justify-center mx-auto text-neutral-700">
                            <UploadCloud className="w-5 h-5" />
                          </div>
                          <p className="text-xs font-semibold text-neutral-800">
                            Click to select photo or drag and drop
                          </p>
                          <p className="text-[10px] text-neutral-500">
                            JPG, PNG, WebP · Automatically hosted on Cloudinary
                          </p>
                          {isCloudinaryConfigured && (
                            <span className="inline-flex items-center gap-1 text-[10px] text-emerald-700 font-mono bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                              ● Cloudinary Connected ({cloudinaryService.cloudName})
                            </span>
                          )}
                        </div>
                      )}
                    </label>

                    {momentUploadError && (
                      <p className="text-[11px] text-red-600 flex items-center gap-1 font-sans">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                        <span>{momentUploadError}</span>
                      </p>
                    )}

                    <div className="text-right">
                      <button
                        type="button"
                        onClick={() => setShowManualMomentUrlInput(!showManualMomentUrlInput)}
                        className="text-[11px] text-neutral-500 hover:text-black underline underline-offset-2"
                      >
                        {showManualMomentUrlInput ? 'Hide direct link input' : 'Or paste direct image URL'}
                      </button>
                    </div>

                    {showManualMomentUrlInput && (
                      <div className="pt-1">
                        <input
                          type="url"
                          value={manualMomentImageUrl}
                          onChange={(e) => setManualMomentImageUrl(e.target.value)}
                          placeholder="https://... or /therapist/..."
                          className="w-full px-3 py-2 border border-neutral-300 rounded-lg text-xs"
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Caption */}
              <div>
                <label className="block text-[11px] font-bold uppercase text-neutral-700 mb-1">
                  Caption / Quote *
                </label>
                <textarea
                  rows={3}
                  required
                  value={newMomentCaption}
                  onChange={(e) => setNewMomentCaption(e.target.value)}
                  placeholder="e.g. Today, I received this beautiful piece of art from my client. It means a lot to me. Thank you, dear."
                  className="w-full px-3 py-2 border border-neutral-300 rounded-lg text-xs focus:outline-hidden focus:border-black leading-relaxed"
                />
                <span className="text-[10px] text-neutral-400 block mt-0.5">
                  This text is shown in italics directly underneath the photo on the homepage.
                </span>
              </div>

              {/* Date & Optional Title */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold uppercase text-neutral-700 mb-1">
                    Date Displayed *
                  </label>
                  <input
                    type="text"
                    required
                    value={newMomentDate}
                    onChange={(e) => setNewMomentDate(e.target.value)}
                    placeholder="e.g. 30 August 2026"
                    className="w-full px-3 py-2 border border-neutral-300 rounded-lg text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase text-neutral-700 mb-1">
                    Title / Subheading (Optional)
                  </label>
                  <input
                    type="text"
                    value={newMomentTitle}
                    onChange={(e) => setNewMomentTitle(e.target.value)}
                    placeholder="e.g. Client Artwork Gift"
                    className="w-full px-3 py-2 border border-neutral-300 rounded-lg text-xs"
                  />
                </div>
              </div>

              <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2 border-t border-neutral-100">
                <button
                  type="button"
                  onClick={resetMomentForm}
                  className="w-full sm:w-auto px-4 py-2 border border-neutral-300 rounded-lg text-xs font-semibold text-neutral-700 hover:bg-neutral-100 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isUploadingMoment}
                  className="w-full sm:w-auto justify-center px-5 py-2.5 sm:py-2 bg-neutral-950 text-white rounded-lg text-xs font-semibold uppercase tracking-wider hover:bg-neutral-800 transition-colors flex items-center gap-1.5 shadow-xs disabled:opacity-50"
                >
                  <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                  <span>Publish to Homepage</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
