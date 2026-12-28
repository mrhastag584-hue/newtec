import { AlertTriangle, CheckCircle2, Loader2, X } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext.jsx';

export default function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel,
  cancelLabel,
  variant = 'warning',
  busy = false,
  onConfirm,
  onCancel,
}) {
  const { isBn } = useLanguage();
  if (!open) return null;

  const isDanger = variant === 'danger';
  const isPrimary = variant === 'primary';
  const Icon = isPrimary ? CheckCircle2 : AlertTriangle;

  const resolvedConfirm = confirmLabel || (isBn ? 'নিশ্চিত করুন' : 'Confirm');
  const resolvedCancel = cancelLabel || (isBn ? 'বাতিল করুন' : 'Cancel');

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-[1px]"
      onClick={() => {
        if (!busy) onCancel?.();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 shadow-2xl space-y-4"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                isDanger
                  ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400'
                  : isPrimary
                    ? 'bg-blue-50 dark:bg-sky-950/60 text-[#0b63ce] dark:text-sky-400'
                    : 'bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400'
              }`}
            >
              <Icon className="w-5 h-5" />
            </div>
            <div>
              <h3
                id="confirm-dialog-title"
                className="text-base font-bold text-slate-900 dark:text-slate-100"
              >
                {title}
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                {message}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              if (!busy) onCancel?.();
            }}
            aria-label={isBn ? 'ডায়ালগ বন্ধ করুন' : 'Close dialog'}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="btn-premium-outline min-h-[40px] px-4 rounded-xl text-xs disabled:opacity-50"
          >
            {resolvedCancel}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className={`min-h-[40px] px-4 rounded-xl text-xs font-semibold text-white transition-colors inline-flex items-center justify-center gap-1.5 disabled:opacity-60 ${
              isDanger
                ? 'bg-rose-600 hover:bg-rose-700'
                : isPrimary
                  ? 'bg-[#0b63ce] hover:bg-[#094fa6]'
                  : 'bg-amber-600 hover:bg-amber-700'
            }`}
          >
            {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            {resolvedConfirm}
          </button>
        </div>
      </div>
    </div>
  );
}
