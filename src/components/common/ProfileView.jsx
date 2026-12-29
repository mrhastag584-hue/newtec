import { useState, useEffect, useRef } from 'react';
import {
  Calendar,
  Mail,
  Phone,
  MapPin,
  ShieldCheck,
  Store,
  User,
  Save,
  ImagePlus,
  Trash2,
  Loader2,
  AlertCircle,
  Check,
  X,
} from 'lucide-react';
import UserAvatar from './UserAvatar.jsx';
import ConfirmDialog from './ConfirmDialog.jsx';
import { getStatusStyles } from '../../lib/utils.js';

const ALLOWED_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

export default function ProfileView({
  user,
  roleLabel,
  badgeText,
  stats = [],
  extraMeta = [],
  onSave,
  onUploadMedia,
  onRemoveMedia,
  children,
  isBn = false,
}) {
  const coverInputRef = useRef(null);
  const avatarInputRef = useRef(null);

  const [form, setForm] = useState({
    name: user?.name || '',
    phone: user?.phone || '',
    city: user?.city || 'Dhaka',
    address: user?.address || '',
    businessName: user?.businessName || '',
    bankAccount: user?.bankAccount || '',
  });
  const [pendingUpdate, setPendingUpdate] = useState(null);
  const [saving, setSaving] = useState(false);

  // Instant preview state before user confirms upload
  const [previewAvatar, setPreviewAvatar] = useState(null);
  const [previewCover, setPreviewCover] = useState(null);
  const [uploadingKind, setUploadingKind] = useState(null); // 'avatar' | 'cover' | null
  const [mediaError, setMediaError] = useState('');

  useEffect(() => {
    if (user) {
      setForm({
        name: user.name || '',
        phone: user.phone || '',
        city: user.city || 'Dhaka',
        address: user.address || '',
        businessName: user.businessName || '',
        bankAccount: user.bankAccount || '',
      });
    }
  }, [user]);

  const inputCls =
    'w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-slate-900 dark:text-slate-100 text-sm focus:outline-none focus:border-[#0b63ce] dark:focus:border-sky-400';

  const RoleIcon = user?.role === 'admin' ? ShieldCheck : user?.role === 'reseller' ? Store : User;
  const canEditMedia = Boolean(onSave || onUploadMedia);
  const activeCoverUrl = previewCover || user?.coverUrl || '';
  const activeAvatarUrl = previewAvatar || user?.avatarUrl || '';
  const [coverImgFailed, setCoverImgFailed] = useState(false);

  useEffect(() => {
    setCoverImgFailed(false);
  }, [activeCoverUrl]);

  const validateAndReadImage = (file, kind) => {
    setMediaError('');
    if (!file) return;
    if (!ALLOWED_TYPES.has(file.type)) {
      setMediaError(
        isBn
          ? 'শুধুমাত্র JPG, JPEG, PNG বা WEBP ছবি আপলোড করা যাবে।'
          : 'Only JPG, JPEG, PNG, and WEBP image files are allowed.'
      );
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setMediaError(
        isBn
          ? 'ছবির সর্বোচ্চ সাইজ ৫ MB হতে হবে।'
          : 'Image file size must be 5 MB or smaller.'
      );
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        if (kind === 'cover') setPreviewCover(reader.result);
        else setPreviewAvatar(reader.result);
      }
    };
    reader.onerror = () => {
      setMediaError(
        isBn ? 'ছবিটি পড়া সম্ভব হয়নি। আবার চেষ্টা করুন।' : 'Failed to read image file. Please try again.'
      );
    };
    reader.readAsDataURL(file);
  };

  const commitMediaUpload = async (kind, dataUrl) => {
    setMediaError('');
    setUploadingKind(kind);
    try {
      if (onUploadMedia) {
        const res = await onUploadMedia(kind, dataUrl);
        if (res && res.ok === false) {
          setMediaError(res.error || (isBn ? 'ছবি আপলোড ব্যর্থ হয়েছে।' : 'Image upload failed.'));
          return;
        }
      } else if (onSave) {
        await onSave(kind === 'cover' ? { coverUrl: dataUrl } : { avatarUrl: dataUrl });
      }
      if (kind === 'cover') setPreviewCover(null);
      else setPreviewAvatar(null);
    } catch (err) {
      setMediaError(
        err?.message || (isBn ? 'ছবি আপলোড করতে সমস্যা হয়েছে।' : 'Unable to upload image.')
      );
    } finally {
      setUploadingKind(null);
    }
  };

  const commitMediaRemove = async (kind) => {
    setMediaError('');
    setUploadingKind(kind);
    try {
      if (onRemoveMedia) {
        const res = await onRemoveMedia(kind);
        if (res && res.ok === false) {
          setMediaError(res.error || (isBn ? 'ছবি মুছে ফেলা যায়নি।' : 'Could not remove image.'));
          return;
        }
      } else if (onSave) {
        await onSave(kind === 'cover' ? { coverUrl: '' } : { avatarUrl: '' });
      }
      if (kind === 'cover') setPreviewCover(null);
      else setPreviewAvatar(null);
    } catch (err) {
      setMediaError(
        err?.message || (isBn ? 'ছবি মুছে ফেলতে সমস্যা হয়েছে।' : 'Could not remove image.')
      );
    } finally {
      setUploadingKind(null);
    }
  };

  const confirmSave = async () => {
    if (!pendingUpdate) return;
    setSaving(true);
    try {
      if (pendingUpdate.type === 'remove-media') {
        await commitMediaRemove(pendingUpdate.kind);
      } else if (onSave) {
        await onSave(pendingUpdate.payload);
      }
    } finally {
      setSaving(false);
      setPendingUpdate(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Unified Profile Header Card with Cover Photo & Profile Picture */}
      <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
        {/* Cover Photo Banner */}
        <div className="relative h-32 sm:h-44 md:h-48 w-full bg-gradient-to-r from-[#07192f] via-[#0b63ce] to-[#0284c7] overflow-hidden">
          {activeCoverUrl && !coverImgFailed && (
            <img
              src={activeCoverUrl}
              alt={isBn ? 'কভার ছবি' : 'Profile cover photo'}
              onError={() => setCoverImgFailed(true)}
              className="w-full h-full object-cover"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/55 via-slate-950/10 to-transparent pointer-events-none" />

          {uploadingKind === 'cover' && (
            <div className="absolute inset-0 bg-slate-950/60 flex items-center justify-center gap-2 text-white text-xs font-semibold">
              <Loader2 className="w-5 h-5 animate-spin" />
              <span>{isBn ? 'কভার ছবি আপলোড হচ্ছে...' : 'Uploading cover photo...'}</span>
            </div>
          )}

          {/* Cover Photo Actions */}
          {canEditMedia && (
            <div className="absolute top-3 right-3 flex flex-wrap items-center justify-end gap-2">
              {previewCover ? (
                <>
                  <button
                    type="button"
                    disabled={Boolean(uploadingKind)}
                    onClick={() => commitMediaUpload('cover', previewCover)}
                    className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-sm disabled:opacity-60"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>{isBn ? 'কভার সংরক্ষণ' : 'Save Cover'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(uploadingKind)}
                    onClick={() => setPreviewCover(null)}
                    className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg bg-slate-900/75 hover:bg-slate-900 text-white text-xs font-semibold backdrop-blur-xs disabled:opacity-60"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">{isBn ? 'বাতিল' : 'Cancel'}</span>
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={Boolean(uploadingKind)}
                    onClick={() => coverInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-slate-900/70 hover:bg-slate-900/90 text-white text-xs font-semibold backdrop-blur-xs transition-colors disabled:opacity-60"
                  >
                    <ImagePlus className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {user?.coverUrl
                        ? isBn ? 'কভার পরিবর্তন' : 'Change Cover'
                        : isBn ? 'কভার যোগ করুন' : 'Add Cover'}
                    </span>
                  </button>
                  {user?.coverUrl && (
                    <button
                      type="button"
                      disabled={Boolean(uploadingKind)}
                      onClick={() =>
                        setPendingUpdate({
                          type: 'remove-media',
                          kind: 'cover',
                          title: isBn ? 'কভার ছবি মুছে ফেলবেন?' : 'Remove Cover Photo?',
                          message: isBn
                            ? 'আপনার বর্তমান কভার ছবিটি প্রোফাইল থেকে সরিয়ে ফেলা হবে।'
                            : 'Your current cover photo will be removed from your profile.',
                          variant: 'danger',
                        })
                      }
                      aria-label={isBn ? 'কভার ছবি মুছুন' : 'Remove cover photo'}
                      title={isBn ? 'কভার ছবি মুছুন' : 'Remove cover photo'}
                      className="inline-flex items-center justify-center h-8 w-8 rounded-lg bg-rose-600/85 hover:bg-rose-600 text-white backdrop-blur-xs disabled:opacity-60"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </>
              )}
              <input
                ref={coverInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  validateAndReadImage(file, 'cover');
                }}
                className="hidden"
              />
            </div>
          )}
        </div>

        {/* Avatar + Meta + Error Banner */}
        <div className="px-4 sm:px-6 pb-5 sm:pb-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 -mt-10 sm:-mt-12 relative z-10">
            <div className="flex flex-col sm:flex-row sm:items-end gap-3 sm:gap-4 min-w-0">
              <div className="flex items-end gap-3">
                <UserAvatar
                  user={user}
                  src={activeAvatarUrl}
                  size="xl"
                  editable={canEditMedia}
                  busy={uploadingKind === 'avatar'}
                  onUpload={(dataUrl) => {
                    setMediaError('');
                    setPreviewAvatar(dataUrl);
                  }}
                  onError={(msg) => setMediaError(msg)}
                />
                {previewAvatar && (
                  <div className="flex items-center gap-1.5 sm:hidden pb-1">
                    <button
                      type="button"
                      disabled={Boolean(uploadingKind)}
                      onClick={() => commitMediaUpload('avatar', previewAvatar)}
                      className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold"
                    >
                      <Check className="w-3.5 h-3.5" />
                      {isBn ? 'সংরক্ষণ' : 'Save'}
                    </button>
                    <button
                      type="button"
                      disabled={Boolean(uploadingKind)}
                      onClick={() => setPreviewAvatar(null)}
                      className="inline-flex items-center justify-center h-8 w-8 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f]"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>

              <div className="min-w-0 pb-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100 truncate">
                    {user?.name || (isBn ? 'ব্যবহারকারী' : 'TechVault User')}
                  </h2>
                  {user?.status && (
                    <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${getStatusStyles(user.status)}`}>
                      {user.status}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400 mt-1">
                  <span className="inline-flex items-center gap-1 font-semibold text-[#0b63ce] dark:text-sky-400">
                    <RoleIcon className="w-3.5 h-3.5" />
                    {roleLabel || user?.role}
                  </span>
                  {badgeText && (
                    <span className="px-2 py-0.5 rounded bg-blue-50 dark:bg-sky-950/60 text-[#0b63ce] dark:text-sky-300 text-[10px] font-semibold">
                      {badgeText}
                    </span>
                  )}
                  {user?.joinedDate && (
                    <span className="inline-flex items-center gap-1 font-tabular">
                      <Calendar className="w-3.5 h-3.5" />
                      {isBn ? 'যোগদান:' : 'Joined'} {user.joinedDate}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-col sm:items-end gap-2">
              {canEditMedia && (
                <div className="flex flex-wrap items-center gap-2">
                  {previewAvatar ? (
                    <div className="hidden sm:flex items-center gap-2">
                      <button
                        type="button"
                        disabled={Boolean(uploadingKind)}
                        onClick={() => commitMediaUpload('avatar', previewAvatar)}
                        className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-60"
                      >
                        <Check className="w-3.5 h-3.5" />
                        {isBn ? 'ছবি সংরক্ষণ করুন' : 'Save Photo'}
                      </button>
                      <button
                        type="button"
                        disabled={Boolean(uploadingKind)}
                        onClick={() => setPreviewAvatar(null)}
                        className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold disabled:opacity-60"
                      >
                        {isBn ? 'বাতিল' : 'Cancel'}
                      </button>
                    </div>
                  ) : (
                    <>
                      <button
                        type="button"
                        disabled={Boolean(uploadingKind)}
                        onClick={() => avatarInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-[#0b63ce] disabled:opacity-60"
                      >
                        {isBn ? 'প্রোফাইল ছবি পরিবর্তন' : 'Change Photo'}
                      </button>
                      {user?.avatarUrl && (
                        <button
                          type="button"
                          disabled={Boolean(uploadingKind)}
                          onClick={() =>
                            setPendingUpdate({
                              type: 'remove-media',
                              kind: 'avatar',
                              title: isBn ? 'প্রোফাইল ছবি মুছে ফেলবেন?' : 'Remove Profile Photo?',
                              message: isBn
                                ? 'আপনার প্রোফাইল ছবিটি সরিয়ে ফেলা হবে।'
                                : 'Your profile picture will be removed.',
                              variant: 'danger',
                            })
                          }
                          className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg border border-rose-200 dark:border-rose-900/60 text-rose-600 dark:text-rose-400 text-xs font-semibold hover:bg-rose-50 dark:hover:bg-rose-950/40 disabled:opacity-60"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>{isBn ? 'মুছুন' : 'Remove'}</span>
                        </button>
                      )}
                      <input
                        ref={avatarInputRef}
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          validateAndReadImage(file, 'avatar');
                        }}
                        className="hidden"
                      />
                    </>
                  )}
                </div>
              )}

              <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap gap-x-4 gap-y-0.5 sm:justify-end">
                <p className="inline-flex items-center gap-1.5 break-all">
                  <Mail className="w-3.5 h-3.5 shrink-0" /> {user?.email || '—'}
                </p>
                {user?.phone && (
                  <p className="inline-flex items-center gap-1.5 font-tabular">
                    <Phone className="w-3.5 h-3.5 shrink-0" /> {user.phone}
                  </p>
                )}
              </div>
            </div>
          </div>

          {canEditMedia && (
            <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-3">
              {isBn
                ? 'সমর্থিত ফরম্যাট: JPG, JPEG, PNG, WEBP · সর্বোচ্চ সাইজ ৫ MB।'
                : 'Supported formats: JPG, JPEG, PNG, WEBP · Max file size 5 MB.'}
            </p>
          )}

          {mediaError && (
            <div className="mt-3 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{mediaError}</span>
            </div>
          )}

          {/* Role Stats Row */}
          {stats.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3 mt-5 pt-5 border-t border-slate-100 dark:border-slate-800">
              {stats.map((st) => (
                <div
                  key={st.label}
                  className="rounded-xl bg-slate-50 dark:bg-[#0a111f] border border-slate-100 dark:border-slate-800 p-3 min-w-0"
                >
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{st.label}</p>
                  <p className={`text-base sm:text-lg font-bold font-mono font-tabular mt-0.5 truncate ${st.color || 'text-slate-900 dark:text-slate-100'}`}>
                    {st.value}
                  </p>
                </div>
              ))}
            </div>
          )}

          {/* Extra Meta Chips */}
          {extraMeta.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-4">
              {extraMeta.map((m) => (
                <div key={m.label} className="text-xs min-w-0">
                  <span className="text-slate-400 dark:text-slate-500 block">{m.label}</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200 inline-flex items-center gap-1 mt-0.5 break-all">
                    {m.value}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Editable Form */}
      {onSave && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setPendingUpdate({
              type: 'profile',
              payload: form,
              title: isBn ? 'প্রোফাইল পরিবর্তন সংরক্ষণ করবেন?' : 'Save Profile Changes?',
              message: isBn
                ? 'আপনার নাম, ফোন নম্বর, শহর এবং ঠিকানার তথ্য আপডেট করা হবে।'
                : 'Your name, phone number, city, and address details will be updated.',
              variant: 'primary',
            });
          }}
          className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-6 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {isBn ? 'প্রোফাইল তথ্য হালনাগাদ' : 'Edit Profile Information'}
            </h3>
            <span className="text-[11px] text-slate-400 dark:text-slate-500">
              {isBn ? 'অ্যাকাউন্ট প্রোফাইল' : 'Account Profile'}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                {isBn ? 'পুরো নাম' : 'Full Name'}
              </label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className={inputCls}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                {isBn ? 'ফোন নম্বর' : 'Phone Number'}
              </label>
              <input
                type="tel"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className={inputCls}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                {isBn ? 'শহর' : 'City'}
              </label>
              <input
                type="text"
                value={form.city}
                onChange={(e) => setForm({ ...form, city: e.target.value })}
                className={inputCls}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                <MapPin className="w-3.5 h-3.5 inline mr-1" />
                {isBn ? 'ঠিকানা' : 'Address'}
              </label>
              <input
                type="text"
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                className={inputCls}
              />
            </div>
            {user?.role === 'reseller' && (
              <>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {isBn ? 'ব্যবসার নাম' : 'Business Name'}
                  </label>
                  <input
                    type="text"
                    value={form.businessName}
                    onChange={(e) => setForm({ ...form, businessName: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {isBn ? 'পেআউট অ্যাকাউন্ট' : 'Payout Account'}
                  </label>
                  <input
                    type="text"
                    value={form.bankAccount}
                    onChange={(e) => setForm({ ...form, bankAccount: e.target.value })}
                    className={inputCls}
                  />
                </div>
              </>
            )}
          </div>

          <button type="submit" disabled={saving} className="btn-premium-primary w-full sm:w-auto px-5 py-2.5 rounded-xl text-sm disabled:opacity-60">
            <Save className="w-4 h-4" />
            {isBn ? 'পরিবর্তন সংরক্ষণ করুন' : 'Save Changes'}
          </button>
        </form>
      )}

      {children}

      <ConfirmDialog
        open={Boolean(pendingUpdate)}
        title={pendingUpdate?.title || ''}
        message={pendingUpdate?.message || ''}
        variant={pendingUpdate?.variant || 'primary'}
        busy={saving || Boolean(uploadingKind)}
        onCancel={() => {
          if (!saving && !uploadingKind) setPendingUpdate(null);
        }}
        onConfirm={confirmSave}
      />
    </div>
  );
}
