import { Appointment } from '../types';

export const CLINIC_WHATSAPP_NUMBER = '916005754205';
export const CLINIC_PHONE_DISPLAY = '+91 6005754205';
export const CLINIC_DOCTOR_NAME = 'Yehya Hassan';
export const CLINIC_ADDRESS = 'Tak Mohalla Road, Bijbehara, Anantnag — 192124';

/**
 * Normalizes a phone string into international digits for WhatsApp wa.me links.
 * Automatically prepends India country code (91) for 10-digit mobile numbers.
 */
export function normalizeWhatsAppPhone(phone?: string): string {
  const digits = (phone || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 11 && digits.startsWith('0')) {
    return `91${digits.slice(1)}`;
  }
  if (digits.length === 10) {
    return `91${digits}`;
  }
  return digits;
}

export function buildWhatsAppUrl(phoneDigits: string, text: string): string {
  const cleanPhone = (phoneDigits || '').replace(/\D/g, '');
  const encoded = encodeURIComponent(text);
  return cleanPhone ? `https://wa.me/${cleanPhone}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

/**
 * Builds a complete Patient -> Doctor WhatsApp alert message when booking or confirming an appointment.
 */
export function buildDoctorBookingWhatsAppUrl(apt: {
  id: string;
  patientName: string;
  patientPhone: string;
  patientEmail?: string;
  service?: string;
  type: 'online' | 'offline';
  date: string;
  timeSlot: string;
  notes?: string;
}): string {
  const formatLabel =
    apt.type === 'offline'
      ? 'In-Clinic (Tak Mohalla Road, Bijbehara)'
      : 'Online Tele-Consultation';

  const lines = [
    '*New Consultation Booking — Reality Mind Clinic*',
    '',
    `• Appointment ID: ${apt.id}`,
    `• Patient Name: ${apt.patientName}`,
    `• Phone: ${apt.patientPhone}`,
    apt.patientEmail ? `• Email: ${apt.patientEmail}` : '',
    `• Service: ${apt.service || 'Psychotherapy'}`,
    `• Mode: ${formatLabel}`,
    `• Date: ${apt.date}`,
    `• Time Slot: ${apt.timeSlot}`,
    apt.notes ? `• Notes: ${apt.notes}` : '',
    '',
    `Hello ${CLINIC_DOCTOR_NAME}, I have booked this appointment via the Reality Mind Clinic portal. Please acknowledge.`
  ].filter(Boolean);

  return buildWhatsAppUrl(CLINIC_WHATSAPP_NUMBER, lines.join('\n'));
}

/**
 * Builds a Patient -> Doctor WhatsApp inquiry about an existing appointment (reschedule/update/question).
 */
export function buildPatientAppointmentInquiryWhatsAppUrl(
  apt: Appointment,
  customRequest?: string
): string {
  const formatLabel = apt.type === 'offline' ? 'In-Clinic (Bijbehara)' : 'Online Video Call';
  const lines = [
    `Hello ${CLINIC_DOCTOR_NAME} (Reality Mind Clinic),`,
    '',
    `I am writing regarding my scheduled consultation:`,
    `• Appointment ID: ${apt.id}`,
    `• Name: ${apt.patientName}`,
    `• Schedule: ${apt.date} at ${apt.timeSlot}`,
    `• Mode: ${formatLabel}`,
    `• Current Status: ${apt.status.toUpperCase()}`,
    customRequest ? `\n${customRequest}` : '\nPlease let me know if any update is needed ahead of my session.'
  ].filter(Boolean);

  return buildWhatsAppUrl(CLINIC_WHATSAPP_NUMBER, lines.join('\n'));
}

/**
 * Builds a Patient -> Doctor WhatsApp inquiry (e.g., PIN request, clinical help, general message).
 */
export function buildPatientGeneralWhatsAppUrl(params: {
  patientName?: string;
  patientPhone?: string;
  topic: string;
  message?: string;
}): string {
  const lines = [
    `Hello ${CLINIC_DOCTOR_NAME} — Reality Mind Clinic`,
    '',
    params.patientName ? `• Patient Name: ${params.patientName}` : '',
    params.patientPhone ? `• Phone: ${params.patientPhone}` : '',
    `• Topic: ${params.topic}`,
    params.message ? `\n${params.message}` : ''
  ].filter(Boolean);

  return buildWhatsAppUrl(CLINIC_WHATSAPP_NUMBER, lines.join('\n'));
}

/**
 * Builds a Doctor -> Patient WhatsApp notification message tailored to appointment status.
 */
export function buildDoctorToPatientWhatsAppUrl(
  apt: Appointment,
  statusOverride?: Appointment['status']
): string {
  const effectiveStatus = statusOverride || apt.status;
  const patientPhoneDigits = normalizeWhatsAppPhone(apt.patientPhone);
  const formatLabel =
    apt.type === 'offline'
      ? `In-Clinic at ${CLINIC_ADDRESS}`
      : 'Online Tele-Consultation (Video / Audio Call)';

  let statusLine = `Your consultation (${apt.id}) is scheduled for *${apt.date}* at *${apt.timeSlot}*.`;
  if (effectiveStatus === 'confirmed') {
    statusLine = `Your consultation (${apt.id}) is *CONFIRMED* for *${apt.date}* at *${apt.timeSlot}*.`;
  } else if (effectiveStatus === 'completed') {
    statusLine = `Thank you for attending your consultation (${apt.id}) on ${apt.date}. Follow your assigned home practice exercises in your Patient Portal.`;
  } else if (effectiveStatus === 'cancelled') {
    statusLine = `Please note that your appointment (${apt.id}) for ${apt.date} at ${apt.timeSlot} has been *cancelled / rescheduled*. Please reply here to pick a new slot.`;
  } else if (effectiveStatus === 'pending') {
    statusLine = `We received your consultation request (${apt.id}) for *${apt.date}* at *${apt.timeSlot}* and are reviewing slot availability.`;
  }

  const lines = [
    `Hello ${apt.patientName},`,
    `This is *${CLINIC_DOCTOR_NAME}* from *Reality Mind Clinic*.`,
    '',
    statusLine,
    `• Service: ${apt.service || 'Psychotherapy'}`,
    `• Mode: ${formatLabel}`,
    '',
    `For help, contact ${CLINIC_PHONE_DISPLAY}.`
  ];

  return buildWhatsAppUrl(patientPhoneDigits, lines.join('\n'));
}

/**
 * Builds a Doctor -> Patient WhatsApp message containing an issued Prescription Access PIN.
 */
export function buildDoctorPinWhatsAppUrl(params: {
  patientName: string;
  code: string;
  expiryDays: number;
  videoCount: number;
  videoTitle?: string;
  patientPhone?: string;
}): string {
  const digits = normalizeWhatsAppPhone(params.patientPhone);
  const lines = [
    `Hello ${params.patientName},`,
    `This is *${CLINIC_DOCTOR_NAME}* from *Reality Mind Clinic*.`,
    '',
    `Your private Prescription Access PIN has been issued:`,
    `• PIN Code: *${params.code}*`,
    params.videoTitle
      ? `• Assigned Video: *${params.videoTitle}*`
      : `• Prescribed Interventions: ${params.videoCount} session(s)`,
    `• Valid For: ${params.expiryDays} days`,
    '',
    `Open Resources / Patient Portal -> "Enter Access PIN" and enter ${params.code} to unlock your video.`
  ];
  return buildWhatsAppUrl(digits, lines.join('\n'));
}

/**
 * Builds a shareable WhatsApp message for a clinical broadcast notice.
 */
export function buildClinicBroadcastWhatsAppUrl(title: string, message: string): string {
  const text = `*Reality Mind Clinic — Clinical Notice*\n\n*${title}*\n${message}\n\n— ${CLINIC_DOCTOR_NAME} (${CLINIC_PHONE_DISPLAY})`;
  return buildWhatsAppUrl('', text);
}

/**
 * Plays a gentle dual-tone chime via Web Audio API without requiring external audio assets.
 */
export function playNotificationChime(): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const notes = [587.33, 880]; // D5 -> A5 gentle clinical chime
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.12);
      gain.gain.setValueAtTime(0.001, now + idx * 0.12);
      gain.gain.exponentialRampToValueAtTime(0.08, now + idx * 0.12 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.12 + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.12);
      osc.stop(now + idx * 0.12 + 0.3);
    });

    window.setTimeout(() => {
      ctx.close().catch(() => {});
    }, 900);
  } catch {
    // Ignore autoplay / audio context restrictions silently
  }
}

/**
 * Triggers a native desktop/mobile Browser Notification if permission is granted.
 */
export function triggerBrowserNotification(title: string, body: string, onClick?: () => void): void {
  try {
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    const n = new Notification(title, {
      body,
      tag: `rmc-${title.slice(0, 20)}`
    });
    if (onClick) {
      n.onclick = () => {
        window.focus();
        onClick();
        n.close();
      };
    }
  } catch {
    // Ignore unsupported Notification environments (e.g. certain mobile webviews)
  }
}
