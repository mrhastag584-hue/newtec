import { useState, useMemo } from 'react';
import { Search, Star, Trash2, Flag, CheckCircle2, EyeOff, XCircle } from 'lucide-react';
import { useStore } from '../../context/StoreContext.jsx';
import { useLanguage } from '../../context/LanguageContext.jsx';
import { getStatusStyles } from '../../lib/utils.js';
import ConfirmDialog from '../common/ConfirmDialog.jsx';

export default function AdminReviews() {
  const { reviews, updateReviewStatus, deleteReview } = useStore();
  const { isBn, statusLabel } = useLanguage();
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [ratingFilter, setRatingFilter] = useState('all');
  const [deleteId, setDeleteId] = useState(null);

  const avgRating = useMemo(() => {
    if (reviews.length === 0) return '0.0';
    return (reviews.reduce((s, r) => s + Number(r.rating || 0), 0) / reviews.length).toFixed(1);
  }, [reviews]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return reviews.filter((r) => {
      if (statusFilter === 'reported' && !r.reported) return false;
      if (statusFilter !== 'all' && statusFilter !== 'reported' && r.status !== statusFilter) return false;
      if (ratingFilter !== 'all' && Number(r.rating) !== Number(ratingFilter)) return false;
      if (!q) return true;
      return (
        r.productName.toLowerCase().includes(q) ||
        r.customerName.toLowerCase().includes(q) ||
        r.comment.toLowerCase().includes(q)
      );
    });
  }, [reviews, query, statusFilter, ratingFilter]);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: isBn ? 'মোট রিভিউ' : 'Total Reviews', value: reviews.length },
          { label: isBn ? 'গড় রেটিং' : 'Average Rating', value: `${avgRating} ★`, color: 'text-amber-500' },
          { label: isBn ? 'অনুমোদনের অপেক্ষায়' : 'Pending Approval', value: reviews.filter((r) => r.status === 'Pending').length, color: 'text-amber-600' },
          { label: isBn ? 'রিপোর্টকৃত' : 'Reported / Flagged', value: reviews.filter((r) => r.reported).length, color: 'text-rose-600' },
        ].map((st) => (
          <div key={st.label} className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-xl p-3.5">
            <p className="text-[11px] text-slate-500">{st.label}</p>
            <p className={`text-xl font-bold font-mono mt-0.5 ${st.color || 'text-slate-900 dark:text-slate-100'}`}>{st.value}</p>
          </div>
        ))}
      </div>

      <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={isBn ? 'পণ্য, ক্রেতা বা রিভিউ দিয়ে খুঁজুন...' : 'Search reviews by product, buyer, or text...'}
            className="w-full h-10 pl-9 pr-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-sm"
          />
        </div>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-xs font-semibold">
          <option value="all">{isBn ? 'সব স্ট্যাটাস' : 'All Statuses'}</option>
          <option value="Pending">{statusLabel('Pending')}</option>
          <option value="Approved">{statusLabel('Approved')}</option>
          <option value="Hidden">{statusLabel('Hidden')}</option>
          <option value="Rejected">{statusLabel('Rejected')}</option>
          <option value="reported">{isBn ? 'শুধু রিপোর্টকৃত' : 'Reported Only'}</option>
        </select>
        <select value={ratingFilter} onChange={(e) => setRatingFilter(e.target.value)} className="h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-xs font-semibold">
          <option value="all">{isBn ? 'সব রেটিং' : 'All Ratings'}</option>
          {[5, 4, 3, 2, 1].map((n) => (
            <option key={n} value={n}>{n} {isBn ? 'স্টার' : 'Stars'}</option>
          ))}
        </select>
      </div>

      <div className="space-y-3">
        {filtered.map((rev) => (
          <div key={rev.id} className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-2.5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-0.5 text-amber-500 text-xs font-bold">
                    {Array.from({ length: 5 }).map((_, i) => (
                      <Star key={i} className={`w-3.5 h-3.5 ${i < rev.rating ? 'fill-amber-400 text-amber-400' : 'text-slate-300 dark:text-slate-700'}`} />
                    ))}
                  </span>
                  <span className="text-sm font-bold text-slate-900 dark:text-slate-100">{rev.productName}</span>
                  <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${getStatusStyles(rev.status)}`}>{statusLabel(rev.status)}</span>
                  {rev.reported && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 text-[10px] font-semibold">
                      <Flag className="w-3 h-3" /> {isBn ? 'রিপোর্টকৃত' : 'Reported'}{rev.reportReason ? `: ${rev.reportReason}` : ''}
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 mt-0.5">{isBn ? 'ক্রেতা:' : 'By'} {rev.customerName} · {rev.date}</p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button type="button" onClick={() => updateReviewStatus(rev.id, 'Approved', false)} className="h-8 px-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-xs font-semibold inline-flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" /> {isBn ? 'অনুমোদন' : 'Approve'}
                </button>
                <button type="button" onClick={() => updateReviewStatus(rev.id, 'Hidden')} className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold inline-flex items-center gap-1">
                  <EyeOff className="w-3.5 h-3.5" /> {isBn ? 'লুকান' : 'Hide'}
                </button>
                <button type="button" onClick={() => updateReviewStatus(rev.id, 'Rejected')} className="h-8 px-2.5 rounded-lg border border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300 text-xs font-semibold inline-flex items-center gap-1">
                  <XCircle className="w-3.5 h-3.5" /> {isBn ? 'প্রত্যাখ্যান' : 'Reject'}
                </button>
                <button type="button" onClick={() => setDeleteId(rev.id)} aria-label={isBn ? 'রিভিউ মুছুন' : 'Delete review'} className="h-8 w-8 rounded-lg border border-rose-200 dark:border-rose-900/60 text-rose-600 flex items-center justify-center">
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
            {rev.title && <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">{rev.title}</p>}
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">{rev.comment}</p>
          </div>
        ))}
        {filtered.length === 0 && (
          <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-10 text-center text-sm text-slate-500">
            {isBn ? 'কোনো রিভিউ পাওয়া যায়নি।' : 'No matching reviews found.'}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(deleteId)}
        variant="danger"
        title={isBn ? 'রিভিউ মুছে ফেলবেন?' : 'Delete Review?'}
        message={isBn
          ? 'এটি কাস্টমার রিভিউটি স্থায়ীভাবে মুছে ফেলবে।'
          : 'This permanently removes the customer review from moderation history.'}
        confirmLabel={isBn ? 'রিভিউ মুছুন' : 'Delete Review'}
        onCancel={() => setDeleteId(null)}
        onConfirm={() => {
          deleteReview(deleteId);
          setDeleteId(null);
        }}
      />
    </div>
  );
}
