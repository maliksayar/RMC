import React, { useEffect, useState } from 'react';
import { AlertTriangle, Loader2, Trash2, X } from 'lucide-react';

export interface ConfirmDialogOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'danger' | 'warning';
  onConfirm: () => Promise<boolean | void> | boolean | void;
}

interface ConfirmDialogProps {
  dialog: ConfirmDialogOptions | null;
  onClose: () => void;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({ dialog, onClose }) => {
  const [isProcessing, setIsProcessing] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);

  useEffect(() => {
    setIsProcessing(false);
    setErrorText(null);
  }, [dialog]);

  if (!dialog) return null;

  const handleConfirm = async () => {
    if (isProcessing) return;
    setIsProcessing(true);
    setErrorText(null);
    try {
      const result = await dialog.onConfirm();
      if (result === false) {
        setErrorText('Could not delete from database. Please check database permissions or try again.');
        return;
      }
      onClose();
    } catch (err: any) {
      setErrorText(err?.message || 'Action failed. Please try again.');
    } finally {
      setIsProcessing(false);
    }
  };

  const isWarning = dialog.tone === 'warning';

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-4 bg-black/65 backdrop-blur-xs animate-in fade-in duration-150"
      onClick={() => !isProcessing && onClose()}
    >
      <div
        className="bg-white border border-neutral-200 rounded-2xl max-w-md w-full shadow-2xl p-5 sm:p-6 space-y-4 animate-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div
              className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
                isWarning ? 'bg-amber-100 text-amber-700' : 'bg-red-100 text-red-700'
              }`}
            >
              {isWarning ? <AlertTriangle className="w-5 h-5" /> : <Trash2 className="w-5 h-5" />}
            </div>
            <div className="min-w-0">
              <h3 id="confirm-dialog-title" className="font-serif text-lg font-bold text-neutral-950">
                {dialog.title}
              </h3>
              <p className="text-xs text-neutral-600 leading-relaxed mt-1">
                {dialog.message}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={isProcessing}
            onClick={onClose}
            className="text-neutral-400 hover:text-black p-1 shrink-0 disabled:opacity-40"
            aria-label="Cancel action"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-2.5 bg-neutral-50 border border-neutral-200 rounded-lg text-[11px] text-neutral-600">
          {isWarning
            ? 'Only this selected entry will be updated in the clinic database.'
            : 'Only this selected item will be affected and permanently removed from the clinic database.'}
        </div>

        {errorText && (
          <div className="p-2.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
            {errorText}
          </div>
        )}

        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-1">
          <button
            type="button"
            disabled={isProcessing}
            onClick={onClose}
            className="w-full sm:w-auto px-4 py-2 border border-neutral-300 rounded-lg text-xs font-semibold text-neutral-800 hover:bg-neutral-100 transition-colors disabled:opacity-50"
          >
            {dialog.cancelLabel || 'No, Cancel'}
          </button>
          <button
            type="button"
            disabled={isProcessing}
            onClick={handleConfirm}
            className={`w-full sm:w-auto px-5 py-2 text-white rounded-lg text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 shadow-xs transition-colors disabled:opacity-60 ${
              isWarning
                ? 'bg-amber-600 hover:bg-amber-700'
                : 'bg-red-600 hover:bg-red-700'
            }`}
          >
            {isProcessing ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Processing...</span>
              </>
            ) : (
              <span>{dialog.confirmLabel || 'Yes, Delete'}</span>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
