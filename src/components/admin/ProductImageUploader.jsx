import { useRef, useState } from 'react';
import { UploadCloud, Star, Trash2, RefreshCw, Loader2, ImagePlus } from 'lucide-react';
import { apiClient } from '../../lib/apiClient.js';
import { useLanguage } from '../../context/LanguageContext.jsx';

const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_BYTES = 5 * 1024 * 1024; // 5 MB

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read selected file.'));
    reader.readAsDataURL(file);
  });
}

export default function ProductImageUploader({
  images = [],
  onChange,
  folder = 'products',
  multiple = true,
  backendReady = false,
  maxImages = 10,
  label,
}) {
  const { isBn } = useLanguage();
  const inputRef = useRef(null);
  const replaceIdxRef = useRef(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');

  const uploadOne = async (file) => {
    if (!ALLOWED_TYPES.includes(file.type)) {
      throw new Error(
        isBn
          ? 'শুধুমাত্র JPG, JPEG, PNG অথবা WEBP ছবি আপলোড করা যাবে।'
          : 'Only JPG, JPEG, PNG, or WEBP images are allowed.'
      );
    }
    if (file.size > MAX_BYTES) {
      throw new Error(
        isBn
          ? 'ছবির আকার সর্বোচ্চ ৫ মেগাবাইট হতে পারে।'
          : 'Each image must be 5 MB or smaller.'
      );
    }

    const dataUrl = await readFileAsDataUrl(file);
    if (backendReady) {
      const res = await apiClient.post('/api/admin/uploads', { dataUrl, folder });
      if (!res?.ok || !res.image?.url) {
        throw new Error(res?.error || (isBn ? 'আপলোড ব্যর্থ হয়েছে।' : 'Upload failed.'));
      }
      return {
        id: res.image.publicId || `img-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        url: res.image.url,
        provider: res.image.provider || 'supabase',
        publicId: res.image.publicId || '',
        mimeType: res.image.mimeType || file.type,
        size: res.image.size || file.size,
        altText: file.name.replace(/\.[^.]+$/, ''),
        isPrimary: false,
      };
    }

    // Local preview fallback when Supabase migrations/Storage aren't active yet
    return {
      id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      url: dataUrl,
      provider: 'local',
      publicId: '',
      mimeType: file.type,
      size: file.size,
      altText: file.name.replace(/\.[^.]+$/, ''),
      isPrimary: false,
    };
  };

  const handleFiles = async (fileList) => {
    const files = Array.from(fileList || []);
    if (files.length === 0) return;

    setError('');
    setUploading(true);
    try {
      if (replaceIdxRef.current !== null) {
        const idx = replaceIdxRef.current;
        replaceIdxRef.current = null;
        const uploaded = await uploadOne(files[0]);
        const next = images.map((item, i) =>
          i === idx ? { ...uploaded, isPrimary: Boolean(item.isPrimary) } : item
        );
        onChange?.(next);
        return;
      }

      const remaining = multiple ? Math.max(0, maxImages - images.length) : 1;
      const slice = files.slice(0, remaining);
      if (slice.length === 0) {
        setError(
          isBn
            ? `সর্বোচ্চ ${maxImages}টি ছবি আপলোড করা যাবে।`
            : `Maximum ${maxImages} images allowed.`
        );
        return;
      }

      const uploadedList = [];
      for (const f of slice) {
        uploadedList.push(await uploadOne(f));
      }

      let next = multiple ? [...images, ...uploadedList] : uploadedList.slice(0, 1);
      if (next.length > 0 && !next.some((img) => img.isPrimary)) {
        next = next.map((img, i) => ({ ...img, isPrimary: i === 0 }));
      }
      onChange?.(next);
    } catch (err) {
      setError(err?.message || (isBn ? 'ছবি আপলোড করতে সমস্যা হয়েছে।' : 'Failed to upload image.'));
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const setPrimary = (idx) => {
    onChange?.(images.map((img, i) => ({ ...img, isPrimary: i === idx })));
  };

  const removeImage = (idx) => {
    const next = images.filter((_, i) => i !== idx);
    if (next.length > 0 && !next.some((img) => img.isPrimary)) {
      next[0] = { ...next[0], isPrimary: true };
    }
    onChange?.(next);
  };

  const triggerReplace = (idx) => {
    replaceIdxRef.current = idx;
    inputRef.current?.click();
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
          <ImagePlus className="w-3.5 h-3.5 text-[#0b63ce] dark:text-sky-400" />
          {label || (multiple ? (isBn ? 'পণ্যের ছবিসমূহ' : 'Product Images') : (isBn ? 'ছবি আপলোড' : 'Upload Image'))}
        </label>
        <span className="text-[11px] text-slate-400 dark:text-slate-500">
          {isBn ? 'JPG, PNG, WEBP · সর্বোচ্চ ৫ এমবি' : 'JPG, PNG, WEBP · Max 5 MB'}
        </span>
      </div>

      <div
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          if (!uploading) handleFiles(e.dataTransfer.files);
        }}
        className="border-2 border-dashed border-slate-200 dark:border-slate-700 hover:border-[#0b63ce]/60 dark:hover:border-sky-500/60 rounded-xl p-4 bg-slate-50/70 dark:bg-[#0a111f] transition-colors flex flex-col sm:flex-row items-center justify-between gap-3"
      >
        <div className="flex items-center gap-3 text-center sm:text-left">
          <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-sky-950/60 text-[#0b63ce] dark:text-sky-400 flex items-center justify-center shrink-0">
            {uploading ? <Loader2 className="w-5 h-5 animate-spin" /> : <UploadCloud className="w-5 h-5" />}
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
              {uploading
                ? isBn ? 'ছবি আপলোড হচ্ছে...' : 'Uploading image(s)...'
                : multiple
                  ? isBn ? 'এখানে একাধিক ছবি টেনে আনুন বা নির্বাচন করুন' : 'Drop multiple images here or browse'
                  : isBn ? 'ছবি টেনে আনুন বা নির্বাচন করুন' : 'Drop an image here or browse'}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              {backendReady
                ? isBn ? 'নিরাপদ ক্লাউড/স্টোরেজে সংরক্ষিত হবে' : 'Stored securely in configured media storage'
                : isBn ? 'প্রিভিউ মোড (Supabase মাইগ্রেশনের পর স্থায়ীভাবে সংরক্ষিত হবে)' : 'Preview mode (persisted to Storage once migrations run)'}
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={uploading}
          onClick={() => {
            replaceIdxRef.current = null;
            inputRef.current?.click();
          }}
          className="btn-premium-outline px-3.5 py-2 rounded-lg text-xs whitespace-nowrap disabled:opacity-50"
        >
          {uploading ? (isBn ? 'অপেক্ষা করুন...' : 'Uploading...') : (isBn ? 'ছবি নির্বাচন করুন' : 'Choose File(s)')}
        </button>
        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple={multiple}
          className="hidden"
          onChange={(e) => handleFiles(e.target.files)}
        />
      </div>

      {error && (
        <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{error}</p>
      )}

      {images.length > 0 && (
        <div className={`grid gap-2.5 ${multiple ? 'grid-cols-2 sm:grid-cols-4 lg:grid-cols-5' : 'grid-cols-1 max-w-[220px]'}`}>
          {images.map((img, idx) => (
            <div
              key={img.id || `${img.url}-${idx}`}
              className={`relative group rounded-xl overflow-hidden border bg-white dark:bg-[#0e1625] ${
                img.isPrimary
                  ? 'border-[#0b63ce] dark:border-sky-400 ring-2 ring-blue-500/20'
                  : 'border-slate-200 dark:border-slate-700'
              }`}
            >
              <div className="aspect-square bg-slate-100 dark:bg-slate-900 overflow-hidden">
                <img
                  src={img.url}
                  alt={img.altText || `Preview ${idx + 1}`}
                  className="w-full h-full object-cover"
                />
              </div>

              {img.isPrimary && multiple && (
                <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-[#0b63ce] text-white text-[10px] font-bold inline-flex items-center gap-0.5 shadow-sm">
                  <Star className="w-2.5 h-2.5 fill-current" />
                  {isBn ? 'প্রধান' : 'Primary'}
                </span>
              )}

              <div className="p-1.5 flex items-center justify-between gap-1 bg-white dark:bg-[#0e1625] border-t border-slate-100 dark:border-slate-800">
                {multiple && !img.isPrimary ? (
                  <button
                    type="button"
                    onClick={() => setPrimary(idx)}
                    title={isBn ? 'প্রধান ছবি করুন' : 'Set as primary'}
                    className="flex-1 py-1 rounded text-[10px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-blue-50 dark:hover:bg-sky-950/50 hover:text-[#0b63ce]"
                  >
                    {isBn ? 'প্রধান' : 'Primary'}
                  </button>
                ) : (
                  <span className="flex-1 text-[10px] text-slate-400 truncate px-1">
                    #{idx + 1}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => triggerReplace(idx)}
                  title={isBn ? 'প্রতিস্থাপন' : 'Replace'}
                  className="p-1 rounded text-slate-500 hover:text-[#0b63ce] hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <RefreshCw className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() => removeImage(idx)}
                  title={isBn ? 'মুছে ফেলুন' : 'Remove'}
                  className="p-1 rounded text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
