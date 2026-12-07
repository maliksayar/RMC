import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, Calendar, MessageCircle, X, ArrowRight } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { buildDoctorToPatientWhatsAppUrl } from '../lib/whatsappUtils';

export const RealtimeToast: React.FC = () => {
  const { liveToast, dismissLiveToast, isAdmin, markNotificationAsRead } = useApp();
  const navigate = useNavigate();

  if (!liveToast) return null;

  const isAppointment = liveToast.kind === 'appointment';

  const handleOpenLink = () => {
    const target =
      liveToast.link ||
      (isAdmin ? '/admin?tab=appointments' : '/patient-portal?tab=notifications');
    if (!isAppointment && liveToast.id) {
      markNotificationAsRead(liveToast.id);
    }
    dismissLiveToast();
    navigate(target);
  };

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 right-3 left-3 sm:left-auto sm:right-5 sm:w-96 z-50 bg-neutral-950 text-white border border-neutral-800 rounded-xl shadow-2xl p-4 space-y-3 animate-in fade-in slide-in-from-bottom-4 duration-200"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse shrink-0" />
          <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-emerald-300 font-bold">
            {isAppointment ? <Calendar className="w-3.5 h-3.5" /> : <Bell className="w-3.5 h-3.5" />}
            <span>{isAppointment ? 'Real-Time Booking' : 'Live Clinic Alert'}</span>
          </div>
        </div>
        <button
          type="button"
          onClick={dismissLiveToast}
          aria-label="Dismiss notification"
          className="text-neutral-400 hover:text-white p-0.5 shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="space-y-1">
        <h4 className="font-serif text-sm font-bold text-white leading-snug">
          {liveToast.title}
        </h4>
        <p className="text-xs text-neutral-300 leading-relaxed">{liveToast.message}</p>
      </div>

      <div className="flex flex-wrap items-center gap-2 pt-1">
        <button
          type="button"
          onClick={handleOpenLink}
          className="flex-1 min-w-[120px] px-3 py-2 bg-white text-black rounded-lg text-[11px] font-bold uppercase tracking-wider hover:bg-neutral-200 transition-colors flex items-center justify-center gap-1.5"
        >
          <span>{isAppointment ? 'View Roster' : 'Open Updates'}</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>

        {isAppointment && liveToast.appointment && (
          <a
            href={buildDoctorToPatientWhatsAppUrl(liveToast.appointment)}
            target="_blank"
            rel="noopener noreferrer"
            className="px-3 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-[11px] font-bold uppercase tracking-wider transition-colors flex items-center justify-center gap-1.5 shrink-0"
          >
            <MessageCircle className="w-3.5 h-3.5" />
            <span>WhatsApp</span>
          </a>
        )}
      </div>
    </div>
  );
};
