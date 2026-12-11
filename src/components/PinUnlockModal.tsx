import React, { useEffect, useState } from 'react';
import {
  KeyRound,
  X,
  CheckCircle,
  AlertCircle,
  Lock,
  Unlock,
  ShieldCheck,
  Sparkles,
  MessageCircle,
  Loader2,
  Film
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { useApp } from '../context/AppContext';
import { useNavigate } from 'react-router-dom';
import { buildPatientGeneralWhatsAppUrl } from '../lib/whatsappUtils';

import { InterventionVideo } from '../types';

export const PinUnlockModal: React.FC = () => {
  const {
    pinModalOpen,
    setPinModalOpen,
    pinTargetVideo,
    setActiveVideo,
    interventions,
    verifyAndUnlockPin,
    currentUser
  } = useApp();

  const navigate = useNavigate();
  const [pinCode, setPinCode] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [isVerifying, setIsVerifying] = useState(false);
  const [unlockedDetails, setUnlockedDetails] = useState<{
    code: string;
    count: number;
    patientName: string;
    video?: InterventionVideo;
  } | null>(null);

  useEffect(() => {
    if (pinModalOpen) {
      setPinCode('');
      setErrorMsg('');
      setSuccessMsg('');
      setUnlockedDetails(null);
      setIsVerifying(false);
    }
  }, [pinModalOpen, pinTargetVideo?.id]);

  if (!pinModalOpen) return null;

  const handleClose = () => {
    setPinModalOpen(false);
    setPinCode('');
    setErrorMsg('');
    setSuccessMsg('');
    setUnlockedDetails(null);
  };

  const handleUnlock = async (codeToVerify?: string) => {
    if (isVerifying) return;
    const code = (codeToVerify || pinCode).trim();
    if (!code) {
      setErrorMsg('Please enter the private access PIN issued for this video.');
      return;
    }

    setErrorMsg('');
    setIsVerifying(true);
    try {
      const result = await verifyAndUnlockPin(code, pinTargetVideo?.id);

      if (result.success && result.pin) {
        // Fire subtle celebratory confetti
        confetti({
          particleCount: 50,
          spread: 60,
          origin: { y: 0.6 },
          colors: ['#171717', '#525252', '#a3a3a3', '#059669']
        });

        // If user clicked a specific PIN-protected video, open that exact video immediately on its issued PIN
        if (pinTargetVideo) {
          const targetToPlay = pinTargetVideo;
          handleClose();
          setActiveVideo(targetToPlay);
          return;
        }

        const matchedVideo = interventions.find((v) =>
          result.pin?.assignedVideoIds.includes(v.id)
        );
        setSuccessMsg(result.message);
        setUnlockedDetails({
          code: result.pin.code,
          count: result.pin.assignedVideoIds.length,
          patientName: result.pin.patientName,
          video: matchedVideo
        });
      } else {
        setErrorMsg(result.message);
        setSuccessMsg('');
      }
    } finally {
      setIsVerifying(false);
    }
  };

  const handleGoToLibrary = () => {
    handleClose();
    navigate('/interventions');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="bg-white border border-neutral-300 w-full max-w-md rounded-lg shadow-2xl overflow-hidden relative max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="p-4 sm:p-6 sm:pb-4 border-b border-neutral-100 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-full bg-neutral-100 border border-neutral-300 flex items-center justify-center text-neutral-900 shrink-0">
              <KeyRound className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="font-garamond text-lg sm:text-xl font-bold text-neutral-950 truncate">
                Patient Access PIN
              </h3>
              <p className="text-[11px] text-neutral-500 font-sans truncate">
                Unlock your tailored psychological intervention videos
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClose}
            className="text-neutral-400 hover:text-black transition-colors p-1 shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-4 sm:p-6 space-y-5 overflow-y-auto">
          {unlockedDetails ? (
            <div className="text-center py-4 space-y-4">
              <div className="w-14 h-14 bg-emerald-50 border border-emerald-200 text-emerald-700 rounded-full flex items-center justify-center mx-auto">
                <CheckCircle className="w-8 h-8" />
              </div>

              <div>
                <h4 className="font-garamond text-2xl font-bold text-neutral-900">
                  Access Granted
                </h4>
                <p className="text-xs text-neutral-600 mt-1 max-w-xs mx-auto">
                  Welcome, <span className="font-semibold text-neutral-900">{unlockedDetails.patientName}</span>. Code{' '}
                  <span className="font-mono font-semibold bg-neutral-100 px-1.5 py-0.5 rounded border border-neutral-300">{unlockedDetails.code}</span>{' '}
                  {unlockedDetails.video ? (
                    <>
                      unlocked <span className="font-bold text-neutral-900">&quot;{unlockedDetails.video.title}&quot;</span>.
                    </>
                  ) : (
                    <>
                      authorized <span className="font-bold text-neutral-900">{unlockedDetails.count} private session</span>.
                    </>
                  )}
                </p>
              </div>

              <div className="p-3 bg-neutral-50 border border-neutral-200 rounded text-left text-xs text-neutral-600 flex items-start gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>
                  Videos are served via secure, signed time-limited playback links in accordance with clinic security rules.
                </span>
              </div>

              <div className="pt-2 flex flex-col gap-2">
                {unlockedDetails.video && (
                  <button
                    type="button"
                    onClick={() => {
                      const vid = unlockedDetails.video!;
                      handleClose();
                      setActiveVideo(vid);
                    }}
                    className="w-full bg-black text-white py-2.5 rounded font-semibold text-xs uppercase tracking-wider hover:bg-neutral-800 transition-colors shadow-xs"
                  >
                    Watch Unlocked Video Now
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleGoToLibrary}
                  className={`w-full py-2.5 rounded font-semibold text-xs uppercase tracking-wider transition-colors ${
                    unlockedDetails.video
                      ? 'border border-neutral-300 text-neutral-800 hover:border-black'
                      : 'bg-black text-white hover:bg-neutral-800 shadow-xs'
                  }`}
                >
                  View in Library
                </button>
              </div>
            </div>
          ) : (
            <>
              {pinTargetVideo && (
                <div className="p-3 bg-neutral-950 text-white rounded-lg flex items-center gap-3">
                  {pinTargetVideo.thumbnailUrl ? (
                    <img
                      src={pinTargetVideo.thumbnailUrl}
                      alt={pinTargetVideo.title}
                      className="w-14 h-10 rounded object-cover shrink-0 opacity-85"
                    />
                  ) : (
                    <div className="w-14 h-10 rounded bg-neutral-800 flex items-center justify-center shrink-0">
                      <Film className="w-4 h-4 text-neutral-300" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <span className="text-[10px] font-mono uppercase tracking-wider text-amber-300 block">
                      PIN-Protected Session
                    </span>
                    <p className="text-xs font-semibold text-white truncate">
                      {pinTargetVideo.title}
                    </p>
                  </div>
                </div>
              )}

              <p className="text-xs text-neutral-600 leading-relaxed">
                {pinTargetVideo
                  ? 'Enter the exact private access PIN issued by your Psychologist for this video session to unlock and watch it.'
                  : 'Following your psychological consultation at Reality Mind Clinic, your Psychologist issues a unique access code. Enter your code below to decrypt and unlock your assigned clinical exercises and video guidance.'}
              </p>

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-neutral-700 mb-1.5">
                  Enter Private Access PIN
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={pinCode}
                    onChange={(e) => {
                      setPinCode(e.target.value.toUpperCase());
                      setErrorMsg('');
                    }}
                    onKeyDown={(e) => e.key === 'Enter' && handleUnlock()}
                    placeholder="Enter your private access PIN"
                    autoComplete="off"
                    autoFocus
                    className="flex-1 min-w-0 uppercase font-mono tracking-widest px-3.5 py-2.5 text-sm border border-neutral-300 rounded focus:outline-hidden focus:border-black focus:ring-1 focus:ring-black bg-neutral-50/50"
                  />
                  <button
                    type="button"
                    disabled={isVerifying}
                    onClick={() => handleUnlock()}
                    className="bg-black text-white px-5 py-2.5 text-xs font-semibold uppercase tracking-wider rounded hover:bg-neutral-800 disabled:opacity-60 transition-colors flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
                  >
                    {isVerifying ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Verifying...</span>
                      </>
                    ) : (
                      <>
                        <Unlock className="w-3.5 h-3.5" />
                        <span>{pinTargetVideo ? 'Unlock & Watch' : 'Unlock'}</span>
                      </>
                    )}
                  </button>
                </div>

                {errorMsg && (
                  <div className="flex items-center gap-1.5 text-xs text-rose-600 mt-2">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{errorMsg}</span>
                  </div>
                )}

                {successMsg && (
                  <div className="flex items-center gap-1.5 text-xs text-emerald-700 mt-2">
                    <CheckCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{successMsg}</span>
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="bg-neutral-50 px-4 sm:px-6 py-3 border-t border-neutral-100 flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px] text-neutral-500 shrink-0 text-center sm:text-left">
          <a
            href={buildPatientGeneralWhatsAppUrl({
              patientName: currentUser?.name,
              patientPhone: currentUser?.phone,
              topic: 'Prescription PIN Request',
              message: 'Hello Yehya Hassan, could you share or refresh my Video Intervention Access PIN?'
            })}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-emerald-700 hover:text-emerald-900 font-semibold"
          >
            <MessageCircle className="w-3.5 h-3.5" />
            <span>Need a PIN? Request Doctor on WhatsApp</span>
          </a>
          <span className="font-mono">RMC Secure Auth</span>
        </div>
      </div>
    </div>
  );
};
