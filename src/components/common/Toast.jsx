import { AlertCircle, CheckCircle2, Info } from 'lucide-react';
import { useStore } from '../../context/StoreContext.jsx';

export default function Toast() {
  const { toast } = useStore();
  if (!toast) return null;

  const isError = toast.type === 'error';

  return (
    <div className="fixed bottom-24 lg:bottom-5 left-4 right-4 sm:left-auto sm:right-5 z-[60] pointer-events-none flex justify-center sm:justify-end">
      <div
        className={`flex items-start gap-2.5 px-4 py-3 rounded-xl text-white shadow-xl text-sm font-medium w-full sm:w-auto sm:max-w-md border ${
          isError
            ? 'bg-rose-950/95 border-rose-500/60'
            : 'bg-slate-900 dark:bg-[#131d31] border-slate-700/80'
        }`}
      >
        {toast.type === 'success' ? (
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
        ) : isError ? (
          <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
        ) : (
          <Info className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
        )}
        <span className={isError ? 'leading-snug' : 'truncate'}>{toast.message}</span>
      </div>
    </div>
  );
}
