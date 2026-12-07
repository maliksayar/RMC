import React, { useState } from 'react';
import {
  UploadCloud,
  Link2,
  Loader2,
  CheckCircle2,
  Film,
  AlertCircle
} from 'lucide-react';
import { cloudinaryService, isCloudinaryConfigured } from '../lib/cloudinaryService';
import { parseVideoSource, normalizeVideoUrl, isValidVideoUrl } from '../lib/videoUtils';

export interface VideoSourcePayload {
  videoUrl: string;
  thumbnailUrl?: string;
  duration?: string;
  suggestedTitle?: string;
  label?: string;
}

interface VideoSourceSelectorProps {
  onChange: (payload: VideoSourcePayload) => void;
  onUploadingChange?: (uploading: boolean) => void;
  error?: string;
  onClearError?: () => void;
  initialUrl?: string;
}

export const VideoSourceSelector: React.FC<VideoSourceSelectorProps> = ({
  onChange,
  onUploadingChange,
  error,
  onClearError,
  initialUrl = ''
}) => {
  const [mode, setMode] = useState<'upload' | 'link'>(initialUrl ? 'link' : 'upload');

  // Upload state
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number>(0);
  const [isUploading, setIsUploading] = useState<boolean>(false);
  const [uploadedUrl, setUploadedUrl] = useState<string>('');
  const [uploadedThumbnail, setUploadedThumbnail] = useState<string>('');
  const [detectedDuration, setDetectedDuration] = useState<string>('');
  const [localUploadError, setLocalUploadError] = useState<string>('');

  // Link state
  const [linkInput, setLinkInput] = useState<string>(initialUrl);

  const switchMode = (nextMode: 'upload' | 'link') => {
    setMode(nextMode);
    setLocalUploadError('');
    if (onClearError) onClearError();

    if (nextMode === 'link') {
      const normalized = normalizeVideoUrl(linkInput);
      const parsed = isValidVideoUrl(linkInput) ? parseVideoSource(normalized) : null;
      onChange({
        videoUrl: linkInput.trim() ? normalized : '',
        thumbnailUrl: parsed?.thumbnailUrl,
        label: parsed?.label
      });
    } else {
      onChange({
        videoUrl: uploadedUrl,
        thumbnailUrl: uploadedThumbnail || undefined,
        duration: detectedDuration || undefined,
        label: uploadedUrl ? 'Cloudinary Stream' : undefined
      });
    }
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setVideoFile(file);
    setLocalUploadError('');
    if (onClearError) onClearError();
    setIsUploading(true);
    onUploadingChange?.(true);
    setUploadProgress(0);

    try {
      const result = await cloudinaryService.uploadVideo(file, (percent) => {
        setUploadProgress(percent);
      });

      const cleanName = file.name
        .replace(/\.[^/.]+$/, '')
        .replace(/[-_]/g, ' ')
        .trim();
      const suggestedTitle = cleanName
        ? cleanName.charAt(0).toUpperCase() + cleanName.slice(1)
        : undefined;

      setUploadedUrl(result.secureUrl);
      setUploadedThumbnail(result.thumbnailUrl || '');
      setDetectedDuration(result.duration || '');

      onChange({
        videoUrl: result.secureUrl,
        thumbnailUrl: result.thumbnailUrl,
        duration: result.duration,
        suggestedTitle,
        label: 'Cloudinary Stream'
      });
    } catch (err: any) {
      console.error('Cloudinary upload error:', err);
      setLocalUploadError(err?.message || 'Failed to upload video to Cloudinary.');
    } finally {
      setIsUploading(false);
      onUploadingChange?.(false);
    }
  };

  const handleLinkChange = (raw: string) => {
    setLinkInput(raw);
    if (onClearError) onClearError();
    setLocalUploadError('');

    const normalized = normalizeVideoUrl(raw);
    const valid = isValidVideoUrl(raw);
    const parsed = valid ? parseVideoSource(normalized) : null;

    onChange({
      videoUrl: raw.trim() ? normalized : '',
      thumbnailUrl: parsed?.thumbnailUrl,
      label: parsed?.label
    });
  };

  const displayError = error || localUploadError;
  const linkValid = isValidVideoUrl(linkInput);
  const parsedPreview = linkValid ? parseVideoSource(linkInput) : null;

  return (
    <div className="space-y-3">
      <label className="block text-[11px] font-bold uppercase tracking-wider text-neutral-700">
        Video Source *
      </label>

      {/* Mode Switcher */}
      <div className="grid grid-cols-2 gap-1.5 sm:gap-2 p-1 bg-neutral-100 rounded-xl border border-neutral-200">
        <button
          type="button"
          onClick={() => switchMode('upload')}
          className={`py-2 px-2 sm:px-3 rounded-lg text-[11px] sm:text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
            mode === 'upload'
              ? 'bg-neutral-950 text-white shadow-xs'
              : 'text-neutral-600 hover:text-black'
          }`}
        >
          <UploadCloud className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">Upload File</span>
        </button>

        <button
          type="button"
          onClick={() => switchMode('link')}
          className={`py-2 px-2 sm:px-3 rounded-lg text-[11px] sm:text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
            mode === 'link'
              ? 'bg-neutral-950 text-white shadow-xs'
              : 'text-neutral-600 hover:text-black'
          }`}
        >
          <Link2 className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">Use Video Link</span>
        </button>
      </div>

      {/* OPTION 1: UPLOAD VIDEO FILE */}
      {mode === 'upload' && (
        <>
          {isUploading && (
            <div className="p-5 border-2 border-dashed border-blue-400 bg-blue-50/60 rounded-xl space-y-3 text-center animate-in fade-in">
              <div className="flex items-center justify-center gap-2 text-blue-700 font-semibold text-xs">
                <Loader2 className="w-5 h-5 animate-spin" />
                <span>Uploading Video to Cloudinary CDN... {uploadProgress}%</span>
              </div>
              <div className="w-full bg-blue-100 rounded-full h-2.5 overflow-hidden">
                <div
                  className="bg-blue-600 h-2.5 rounded-full transition-all duration-300"
                  style={{ width: `${uploadProgress}%` }}
                />
              </div>
              <p className="text-[11px] text-blue-600 font-mono">
                {videoFile?.name} · {(Number(videoFile?.size || 0) / (1024 * 1024)).toFixed(1)} MB
              </p>
            </div>
          )}

          {!isUploading && uploadedUrl && (
            <div className="p-4 border border-emerald-300 bg-emerald-50/60 rounded-xl space-y-3 animate-in fade-in">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-emerald-800 text-xs font-bold">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>Uploaded to Cloudinary Successfully!</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setUploadedUrl('');
                    setUploadedThumbnail('');
                    setDetectedDuration('');
                    setVideoFile(null);
                    onChange({ videoUrl: '' });
                  }}
                  className="text-[11px] text-red-600 hover:text-red-800 font-semibold underline cursor-pointer"
                >
                  Remove / Re-upload
                </button>
              </div>

              <div className="flex items-center gap-3 bg-white p-2.5 rounded-lg border border-emerald-200">
                {uploadedThumbnail ? (
                  <img
                    src={uploadedThumbnail}
                    alt="Preview"
                    className="w-16 h-12 object-cover rounded bg-neutral-900 shrink-0"
                  />
                ) : (
                  <div className="w-16 h-12 rounded bg-neutral-900 flex items-center justify-center text-white shrink-0">
                    <Film className="w-5 h-5 opacity-70" />
                  </div>
                )}
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-semibold text-neutral-900 truncate">
                    {videoFile?.name || 'Uploaded Video Stream'}
                  </p>
                  <p className="text-[10px] text-neutral-500 font-mono truncate">
                    {uploadedUrl}
                  </p>
                  {detectedDuration && (
                    <span className="inline-block mt-1 text-[10px] bg-emerald-100 text-emerald-800 px-2 py-0.2 rounded font-mono">
                      Auto-detected Duration: {detectedDuration}
                    </span>
                  )}
                </div>
              </div>
            </div>
          )}

          {!isUploading && !uploadedUrl && (
            <label className="block p-6 border-2 border-dashed border-neutral-300 hover:border-black rounded-xl text-center cursor-pointer transition-colors bg-neutral-50/50 hover:bg-neutral-50 group">
              <input
                type="file"
                accept="video/mp4,video/webm,video/quicktime,video/mkv,video/*"
                onChange={handleFileSelect}
                className="hidden"
              />
              <UploadCloud className="w-8 h-8 text-neutral-400 group-hover:text-black mx-auto mb-2 transition-colors" />
              <p className="text-xs font-bold text-neutral-900">
                Choose video file or drag and drop here
              </p>
              <p className="text-[11px] text-neutral-500 mt-1">
                MP4, MOV, WebM, MKV · Automatically uploaded to Cloudinary
              </p>

              <div className="mt-3 inline-flex items-center gap-1.5 text-[10px] font-mono px-2.5 py-1 rounded-full bg-white border border-neutral-200">
                <span
                  className={`w-2 h-2 rounded-full ${
                    isCloudinaryConfigured ? 'bg-emerald-500' : 'bg-amber-500'
                  }`}
                />
                <span>
                  {isCloudinaryConfigured
                    ? `Cloudinary Connected (${cloudinaryService.cloudName})`
                    : 'Simulation Preview Mode (Add keys to .env)'}
                </span>
              </div>
            </label>
          )}
        </>
      )}

      {/* OPTION 2: USE VIDEO LINK */}
      {mode === 'link' && (
        <div className="p-4 bg-neutral-50 rounded-xl border border-neutral-200 space-y-3 animate-in fade-in">
          <div>
            <label className="block text-[11px] font-bold uppercase text-neutral-700 mb-1">
              Paste Video Link *
            </label>
            <div className="relative">
              <Link2 className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={linkInput}
                onChange={(e) => handleLinkChange(e.target.value)}
                placeholder="https://www.youtube.com/watch?v=... or Vimeo / Drive / MP4 URL"
                className="w-full pl-9 pr-3 py-2.5 bg-white border border-neutral-300 rounded-lg text-xs font-mono focus:outline-hidden focus:border-black"
              />
            </div>
            <p className="text-[10px] text-neutral-500 mt-1.5">
              Supports YouTube, Vimeo, Google Drive, Cloudinary, Dropbox, or direct MP4/WebM video links.
            </p>
          </div>

          {linkInput.trim() && parsedPreview && (
            <div className="flex items-center gap-3 bg-white p-2.5 rounded-lg border border-emerald-200">
              {parsedPreview.thumbnailUrl ? (
                <img
                  src={parsedPreview.thumbnailUrl}
                  alt="Link thumbnail preview"
                  className="w-16 h-11 object-cover rounded bg-neutral-900 shrink-0"
                />
              ) : (
                <div className="w-16 h-11 rounded bg-neutral-900 flex items-center justify-center text-white shrink-0">
                  <Film className="w-5 h-5 opacity-75" />
                </div>
              )}
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-1.5 text-emerald-700 text-[11px] font-bold">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>{parsedPreview.label} detected</span>
                </div>
                <p className="text-[10px] text-neutral-500 font-mono truncate mt-0.5">
                  {normalizeVideoUrl(linkInput)}
                </p>
              </div>
            </div>
          )}

          {linkInput.trim() && !linkValid && (
            <p className="text-[11px] text-amber-700 flex items-center gap-1.5">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>Enter a full valid URL starting with https:// (e.g. https://youtu.be/...).</span>
            </p>
          )}
        </div>
      )}

      {displayError && (
        <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 text-red-600" />
          <span>{displayError}</span>
        </div>
      )}
    </div>
  );
};
