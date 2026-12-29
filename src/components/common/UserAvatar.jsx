import { useRef, useState, useEffect } from 'react';
import { Camera, Loader2 } from 'lucide-react';

const ALLOWED_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
const MAX_AVATAR_BYTES = 5 * 1024 * 1024; // 5 MB

function getInitials(name = '') {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'TV';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

const SIZES = {
  sm: 'w-9 h-9 text-xs',
  md: 'w-12 h-12 text-sm',
  lg: 'w-16 h-16 text-lg',
  xl: 'w-20 h-20 text-xl sm:w-24 sm:h-24 sm:text-2xl',
};

export default function UserAvatar({
  user,
  name,
  src,
  size = 'md',
  editable = false,
  busy = false,
  onUpload,
  onError,
  className = '',
}) {
  const fileRef = useRef(null);
  const resolvedSrc = src !== undefined ? src : (user?.photoURL || user?.avatarUrl || '');
  const resolvedName = name || user?.name || user?.businessName || 'TechVault User';
  const sizeCls = SIZES[size] || SIZES.md;
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [resolvedSrc]);

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !onUpload) return;

    if (!ALLOWED_TYPES.has(file.type)) {
      onError?.('Only JPG, JPEG, PNG, and WEBP images are allowed.');
      return;
    }
    if (file.size > MAX_AVATAR_BYTES) {
      onError?.('Profile picture must be 5 MB or smaller.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onError?.('');
        onUpload(reader.result, file);
      }
    };
    reader.onerror = () => {
      onError?.('Could not read the selected image file.');
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className={`relative inline-flex shrink-0 ${className}`}>
      {resolvedSrc && !imgFailed ? (
        <img
          src={resolvedSrc}
          alt={resolvedName}
          onError={() => setImgFailed(true)}
          className={`${sizeCls} rounded-full object-cover ring-4 ring-white dark:ring-[#0e1625] shadow-md bg-slate-100 dark:bg-slate-800`}
        />
      ) : (
        <div
          aria-label={resolvedName}
          className={`${sizeCls} rounded-full bg-gradient-to-br from-[#0b63ce] via-sky-500 to-indigo-600 text-white font-bold flex items-center justify-center ring-4 ring-white dark:ring-[#0e1625] shadow-md select-none`}
        >
          {getInitials(resolvedName)}
        </div>
      )}

      {busy && (
        <div className="absolute inset-0 rounded-full bg-slate-950/55 flex items-center justify-center text-white">
          <Loader2 className="w-5 h-5 animate-spin" />
        </div>
      )}

      {editable && onUpload && (
        <>
          <button
            type="button"
            disabled={busy}
            onClick={() => fileRef.current?.click()}
            aria-label="Upload profile photo"
            title="Upload profile photo"
            className="absolute -bottom-0.5 -right-0.5 w-8 h-8 rounded-full bg-slate-900 dark:bg-sky-500 text-white border-2 border-white dark:border-[#0e1625] flex items-center justify-center shadow-sm hover:scale-105 transition-transform disabled:opacity-60"
          >
            <Camera className="w-3.5 h-3.5" />
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={handleFileChange}
            className="hidden"
          />
        </>
      )}
    </div>
  );
}
