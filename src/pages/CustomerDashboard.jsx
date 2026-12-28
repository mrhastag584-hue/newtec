import { useState } from 'react';
import { Link, useSearchParams, useNavigate } from 'react-router-dom';
import {
  User,
  Package,
  Heart,
  MapPin,
  Settings,
  LogOut,
  Plus,
  Trash2,
  HelpCircle,
  Star,
} from 'lucide-react';
import { useStore } from '../context/StoreContext.jsx';
import { useLanguage } from '../context/LanguageContext.jsx';
import { formatBDT, getStatusStyles } from '../lib/utils.js';
import ProductCard from '../components/products/ProductCard.jsx';
import TrackingTimeline from '../components/common/TrackingTimeline.jsx';
import ProfileView from '../components/common/ProfileView.jsx';
import ConfirmDialog from '../components/common/ConfirmDialog.jsx';
import ResellerApplicationStatus from '../components/reseller/ResellerApplicationStatus.jsx';

export default function CustomerDashboard() {
  const {
    user,
    orders,
    wishlist,
    products,
    reviews,
    updateUserProfile,
    uploadProfileMedia,
    removeProfileMedia,
    addCustomerAddress,
    removeCustomerAddress,
    submitComplaint,
    logout,
    showToast,
  } = useStore();
  const { t, statusLabel, isBn } = useLanguage();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const activeTab = searchParams.get('tab') || 'orders';

  const [selectedOrderId, setSelectedOrderId] = useState(null);
  const [newAddr, setNewAddr] = useState({ label: 'Home', recipient: '', phone: '', line1: '', city: 'Dhaka', area: '' });
  const [supportForm, setSupportForm] = useState({ orderId: '', subject: '', message: '' });
  const [confirmState, setConfirmState] = useState(null);

  const setTab = (tab) => setSearchParams({ tab });

  if (!user) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center">
        <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-8 space-y-4">
          <User className="w-10 h-10 text-slate-400 mx-auto" />
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">{t('cust.signInNeeded')}</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">{t('cust.signInNeededSub')}</p>
          <div className="flex flex-wrap justify-center gap-3 pt-2">
            <Link to="/login" className="btn-premium-primary px-5 py-2.5 rounded-xl text-sm">{t('cust.goSignIn')}</Link>
            <Link to="/register" className="btn-premium-outline px-5 py-2.5 rounded-xl text-sm">
              {isBn ? 'অ্যাকাউন্ট তৈরি করুন' : 'Create Account'}
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // Strictly scope orders to the customer when signed in as a customer
  const customerOrders = orders.filter((o) =>
    o.type === 'customer' && (user.role === 'admin' || o.customerId === user.id || o.email === user.email)
  );
  const savedProducts = products.filter((p) => wishlist.includes(p.id));
  const myReviews = reviews.filter((r) => r.customerId === user.id || r.customerName === user.name);
  const selectedOrder = customerOrders.find((o) => o.id === selectedOrderId) || customerOrders[0] || null;
  const totalSpent = customerOrders.filter((o) => o.status !== 'Cancelled').reduce((s, o) => s + Number(o.total || 0), 0);

  const handleSignOut = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  const NAV_ITEMS = [
    { id: 'orders', label: t('cust.myOrders'), icon: Package },
    { id: 'profile', label: t('cust.profile'), icon: User },
    { id: 'wishlist', label: `${t('cust.wishlist')} (${savedProducts.length})`, icon: Heart },
    { id: 'addresses', label: t('cust.addresses'), icon: MapPin },
    { id: 'support', label: isBn ? 'সাপোর্ট' : 'Support', icon: HelpCircle },
    { id: 'settings', label: t('cust.settings'), icon: Settings },
  ];

  const inputCls =
    'w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-slate-900 dark:text-slate-100 text-sm focus:outline-none focus:border-[#0b63ce] dark:focus:border-sky-400';

  return (
    <div className="max-w-[1380px] mx-auto px-3 sm:px-4 py-5 sm:py-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 mb-5 sm:mb-6">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100 truncate">{t('cust.title')}</h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 break-all">
            {isBn ? `লগইনকৃত: ${user.name} (${user.email})` : `Signed in as ${user.name} (${user.email})`}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[240px_1fr] gap-5 lg:gap-6 items-start">
        <nav className="lg:hidden touch-scroll-x no-scrollbar flex items-center gap-2 -mx-3 sm:-mx-4 px-3 sm:px-4 pb-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-full border text-xs font-semibold whitespace-nowrap shrink-0 ${
                  activeTab === item.id ? 'bg-[#0b63ce] border-[#0b63ce] text-white' : 'bg-white dark:bg-[#0e1625] border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                {item.label}
              </button>
            );
          })}
          <button
            type="button"
            onClick={handleSignOut}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-full border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 text-rose-600 dark:text-rose-400 text-xs font-semibold whitespace-nowrap shrink-0"
          >
            <LogOut className="w-3.5 h-3.5 shrink-0" />
            {t('cust.logout')}
          </button>
        </nav>

        <aside className="hidden lg:flex flex-col bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-3 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium text-left ${
                  activeTab === item.id ? 'bg-blue-50 dark:bg-sky-500/15 text-[#0b63ce] dark:text-sky-300 font-semibold' : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/70'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                {item.label}
              </button>
            );
          })}
          <div className="pt-2 mt-2 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={handleSignOut}
              className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors"
            >
              <LogOut className="w-4 h-4 shrink-0" />
              {t('cust.logout')}
            </button>
          </div>
        </aside>

        <div className="space-y-6 min-w-0">
          {activeTab === 'orders' && (
            <div className="space-y-5">
              <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
                <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800">
                  <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">{isBn ? 'অর্ডারের ইতিহাস' : 'Order History'}</h2>
                </div>
                {customerOrders.length === 0 ? (
                  <div className="p-8 text-center space-y-3">
                    <p className="text-sm text-slate-500">{isBn ? 'এখনো কোনো অর্ডার দেওয়া হয়নি।' : 'No orders placed yet.'}</p>
                    <Link to="/shop" className="btn-premium-primary inline-flex px-4 py-2 rounded-xl text-xs">
                      {t('cust.browseProducts')}
                    </Link>
                  </div>
                ) : (
                  <div className="touch-scroll-x">
                    <table className="w-full min-w-[640px] text-sm">
                      <thead className="bg-slate-50 dark:bg-[#0a111f] text-xs text-slate-500 text-left">
                        <tr>
                          <th className="px-5 py-3 font-semibold">{isBn ? 'অর্ডার আইডি' : 'Order ID'}</th>
                          <th className="px-5 py-3 font-semibold">{isBn ? 'তারিখ' : 'Date'}</th>
                          <th className="px-5 py-3 font-semibold">{isBn ? 'পেমেন্ট' : 'Payment'}</th>
                          <th className="px-5 py-3 font-semibold">{isBn ? 'স্ট্যাটাস' : 'Status'}</th>
                          <th className="px-5 py-3 font-semibold text-right">{isBn ? 'মোট' : 'Total'}</th>
                          <th className="px-5 py-3 font-semibold text-right">{isBn ? 'ট্র্যাক' : 'Track'}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {customerOrders.map((order) => (
                          <tr key={order.id} className={`hover:bg-slate-50 dark:hover:bg-slate-800/40 ${selectedOrder?.id === order.id ? 'bg-blue-50/40 dark:bg-sky-950/20' : ''}`}>
                            <td className="px-5 py-3 font-mono font-semibold">{order.id}</td>
                            <td className="px-5 py-3 text-slate-600 dark:text-slate-300 font-tabular">{order.date}</td>
                            <td className="px-5 py-3 text-slate-600 dark:text-slate-300">{order.paymentMethod}</td>
                            <td className="px-5 py-3">
                              <span className={`px-2 py-0.5 rounded text-xs font-semibold ${getStatusStyles(order.status)}`}>{statusLabel(order.status)}</span>
                            </td>
                            <td className="px-5 py-3 font-mono font-bold text-right">{formatBDT(order.total)}</td>
                            <td className="px-5 py-3 text-right">
                              <button type="button" onClick={() => setSelectedOrderId(order.id)} className="text-xs font-semibold text-[#0b63ce] dark:text-sky-400 hover:underline">
                                {t('cust.trackOrder')}
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {selectedOrder && (
                <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-100 dark:border-slate-800">
                    <div>
                      <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                        {t('cust.trackOrder')} · <span className="font-mono">{selectedOrder.id}</span>
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {isBn ? 'TechVault ফুলফিলমেন্টের সাথে লাইভ ট্র্যাকিং।' : 'Live tracking synced with TechVault fulfillment.'}
                      </p>
                    </div>
                    <span className={`px-2.5 py-1 rounded text-xs font-semibold ${getStatusStyles(selectedOrder.status)}`}>
                      {statusLabel(selectedOrder.status)}
                    </span>
                  </div>
                  <TrackingTimeline
                    order={selectedOrder}
                    isBn={isBn}
                    onCopyTracking={(trk) => {
                      navigator.clipboard?.writeText(trk).catch(() => {});
                      showToast(isBn ? `${trk} কপি করা হয়েছে` : `Copied ${trk}`, 'info');
                    }}
                  />
                </div>
              )}
            </div>
          )}

          {activeTab === 'profile' && (
            <ProfileView
              user={user}
              roleLabel={isBn ? 'ক্রেতা অ্যাকাউন্ট' : 'Verified Customer'}
              onSave={updateUserProfile}
              onUploadMedia={uploadProfileMedia}
              onRemoveMedia={removeProfileMedia}
              isBn={isBn}
              stats={[
                { label: isBn ? 'মোট অর্ডার' : 'Total Orders', value: customerOrders.length },
                { label: isBn ? 'মোট খরচ' : 'Total Spent', value: formatBDT(totalSpent), color: 'text-[#0b63ce] dark:text-sky-400' },
                { label: isBn ? 'উইশলিস্ট পণ্য' : 'Wishlist Items', value: savedProducts.length },
                { label: isBn ? 'আমার রিভিউ' : 'My Reviews', value: myReviews.length },
              ]}
            >
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-2">
                  <h3 className="text-sm font-bold">{isBn ? 'সাম্প্রতিক অর্ডার' : 'Recent Orders'}</h3>
                  {customerOrders.slice(0, 3).map((o) => (
                    <button key={o.id} type="button" onClick={() => { setSelectedOrderId(o.id); setTab('orders'); }} className="w-full flex items-center justify-between text-xs py-1.5 border-b border-slate-100 dark:border-slate-800 last:border-0 text-left">
                      <span className="font-mono font-bold">{o.id}</span>
                      <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${getStatusStyles(o.status)}`}>{statusLabel(o.status)}</span>
                    </button>
                  ))}
                  {customerOrders.length === 0 && <p className="text-xs text-slate-400">{isBn ? 'এখনো কোনো অর্ডার নেই।' : 'No orders yet.'}</p>}
                </div>
                <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-2">
                  <h3 className="text-sm font-bold flex items-center gap-1.5"><Star className="w-4 h-4 text-amber-400" /> {isBn ? 'আমার রিভিউ' : 'My Reviews'}</h3>
                  {myReviews.slice(0, 3).map((r) => (
                    <div key={r.id} className="text-xs py-1.5 border-b border-slate-100 dark:border-slate-800 last:border-0">
                      <p className="font-semibold">{r.productName} · <span className="text-amber-500">{'★'.repeat(r.rating)}</span></p>
                      <p className="text-slate-500 truncate">{r.comment}</p>
                    </div>
                  ))}
                  {myReviews.length === 0 && <p className="text-xs text-slate-400">{isBn ? 'এখনো কোনো রিভিউ দেওয়া হয়নি।' : 'No reviews posted yet.'}</p>}
                </div>
              </div>
              {user.role === 'customer' && (
                <div className="mt-4">
                  <ResellerApplicationStatus compact />
                </div>
              )}
            </ProfileView>
          )}

          {activeTab === 'wishlist' && (
            <div>
              <h2 className="text-lg font-bold mb-4">{t('cust.wishlist')} ({savedProducts.length})</h2>
              {savedProducts.length === 0 ? (
                <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-12 text-center">
                  <p className="text-sm text-slate-500 mb-4">{t('cust.noWishlist')}</p>
                  <Link to="/shop" className="btn-premium-primary px-4 py-2.5 rounded-xl text-sm">{t('cust.browseProducts')}</Link>
                </div>
              ) : (
                <div className="grid grid-cols-2 md:grid-cols-3 gap-3 sm:gap-4">
                  {savedProducts.map((p) => <ProductCard key={p.id} product={p} />)}
                </div>
              )}
            </div>
          )}

          {activeTab === 'addresses' && (
            <div className="space-y-4">
              <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6">
                <h2 className="text-base font-bold mb-4">{t('cust.addresses')}</h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {(user.savedAddresses?.length
                    ? user.savedAddresses
                    : [{ id: 'default', label: isBn ? 'প্রধান' : 'Primary', recipient: user.name, phone: user.phone, line1: user.address, city: user.city, isDefault: true }]
                  ).map((addr) => (
                    <div key={addr.id} className="p-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0a111f] space-y-1 text-sm">
                      <div className="flex items-center justify-between">
                        <span className="font-bold">{addr.label}</span>
                        <div className="flex items-center gap-2">
                          {addr.isDefault && (
                            <span className="text-xs font-semibold text-[#0b63ce] dark:text-sky-400">
                              {isBn ? 'ডিফল্ট' : 'Default'}
                            </span>
                          )}
                          {addr.id !== 'default' && (
                            <button
                              type="button"
                              onClick={() =>
                                setConfirmState({
                                  title: isBn ? 'ঠিকানা মুছে ফেলবেন?' : 'Remove saved address?',
                                  message: isBn
                                    ? `"${addr.label}" ঠিকানাটি আপনার অ্যাকাউন্ট থেকে মুছে যাবে।`
                                    : `Remove "${addr.label}" from your saved addresses?`,
                                  confirmLabel: isBn ? 'মুছে ফেলুন' : 'Remove',
                                  variant: 'danger',
                                  onConfirm: () => {
                                    removeCustomerAddress(addr.id);
                                    setConfirmState(null);
                                  },
                                })
                              }
                              className="text-rose-500 hover:text-rose-700"
                              aria-label={isBn ? 'ঠিকানা মুছুন' : 'Remove address'}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                      <p className="text-slate-700 dark:text-slate-300">{addr.recipient}</p>
                      <p className="text-slate-500">{addr.line1 ? `${addr.line1}, ` : ''}{addr.city}</p>
                      <p className="text-slate-500 font-tabular">{addr.phone}</p>
                    </div>
                  ))}
                </div>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  addCustomerAddress({ ...newAddr, recipient: newAddr.recipient || user.name, phone: newAddr.phone || user.phone });
                  setNewAddr({ label: 'Home', recipient: '', phone: '', line1: '', city: 'Dhaka', area: '' });
                }}
                className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-3"
              >
                <h3 className="text-sm font-bold flex items-center gap-1.5">
                  <Plus className="w-4 h-4 text-[#0b63ce]" /> {isBn ? 'নতুন ঠিকানা যোগ করুন' : 'Add New Address'}
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    value={newAddr.label}
                    onChange={(e) => setNewAddr({ ...newAddr, label: e.target.value })}
                    placeholder={isBn ? 'লেবেল (বাসা / অফিস)' : 'Label (Home / Office)'}
                    className={inputCls}
                  />
                  <input
                    value={newAddr.city}
                    onChange={(e) => setNewAddr({ ...newAddr, city: e.target.value })}
                    placeholder={isBn ? 'শহর / জেলা' : 'City'}
                    className={inputCls}
                  />
                  <input
                    required
                    value={newAddr.line1}
                    onChange={(e) => setNewAddr({ ...newAddr, line1: e.target.value })}
                    placeholder={isBn ? 'বাসা, রোড ও এলাকার ঠিকানা *' : 'Street address, House, Road *'}
                    className={`${inputCls} sm:col-span-2`}
                  />
                </div>
                <button type="submit" className="btn-premium-primary px-4 py-2 rounded-xl text-xs">
                  {isBn ? 'ঠিকানা সংরক্ষণ করুন' : 'Save Address'}
                </button>
              </form>
            </div>
          )}

          {activeTab === 'support' && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                submitComplaint({ source: 'customer', orderId: supportForm.orderId, subject: supportForm.subject, message: supportForm.message });
                setSupportForm({ orderId: '', subject: '', message: '' });
              }}
              className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 max-w-2xl space-y-3.5"
            >
              <h2 className="text-base font-bold">{isBn ? 'কাস্টমার সাপোর্ট ও অর্ডার সহায়তা' : 'Customer Support & Order Help'}</h2>
              <p className="text-xs text-slate-500">
                {isBn
                  ? 'যেকোনো প্রশ্ন বা ডেলিভারি সমস্যা সরাসরি আমাদের অ্যাডমিন সাপোর্ট ডেস্কে পাঠান।'
                  : 'Submit a question or delivery issue directly to our Admin support desk.'}
              </p>
              <input
                value={supportForm.orderId}
                onChange={(e) => setSupportForm({ ...supportForm, orderId: e.target.value })}
                placeholder={isBn ? 'অর্ডার আইডি (ঐচ্ছিক, যেমন TV-2026-1048)' : 'Order ID (optional, e.g. TV-2026-1048)'}
                className={inputCls}
              />
              <input
                required
                value={supportForm.subject}
                onChange={(e) => setSupportForm({ ...supportForm, subject: e.target.value })}
                placeholder={isBn ? 'বিষয় *' : 'Subject *'}
                className={inputCls}
              />
              <textarea
                required
                rows={4}
                value={supportForm.message}
                onChange={(e) => setSupportForm({ ...supportForm, message: e.target.value })}
                placeholder={isBn ? 'কিভাবে সাহায্য করতে পারি তা লিখুন...' : 'Describe how we can help...'}
                className="w-full p-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-sm"
              />
              <button type="submit" className="btn-premium-primary px-5 py-2.5 rounded-xl text-xs">
                {isBn ? 'অনুরোধ জমা দিন' : 'Submit Request'}
              </button>
            </form>
          )}

          {activeTab === 'settings' && (
            <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4 max-w-xl">
              <h2 className="text-base font-bold">{t('cust.settings')}</h2>
              <label className="flex items-center justify-between py-2 border-b border-slate-100 dark:border-slate-800 text-sm">
                <span>{isBn ? 'এসএমএস অর্ডার ডিসপ্যাচ অ্যালার্ট' : 'SMS order dispatch alerts'}</span>
                <input type="checkbox" defaultChecked className="w-4 h-4 accent-[#0b63ce]" />
              </label>
              <label className="flex items-center justify-between py-2 border-b border-slate-100 dark:border-slate-800 text-sm">
                <span>{isBn ? 'দাম কমার ইমেইল আপডেট' : 'Price drop email digests'}</span>
                <input type="checkbox" defaultChecked className="w-4 h-4 accent-[#0b63ce]" />
              </label>
              <p className="text-xs text-slate-500">
                {isBn
                  ? 'আপনার পছন্দসমূহ ব্রাউজারে সংরক্ষিত থাকে।'
                  : 'Notification preferences are saved for your account session.'}
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Visible Mobile Sign Out Button at Bottom of Customer Dashboard */}
      <div className="lg:hidden mt-6 pt-4 border-t border-slate-200 dark:border-slate-800">
        <button
          type="button"
          onClick={handleSignOut}
          className="w-full min-h-[44px] flex items-center justify-center gap-2 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 text-rose-600 dark:text-rose-400 text-sm font-semibold"
        >
          <LogOut className="w-4 h-4" />
          {t('cust.logout')}
        </button>
      </div>

      {confirmState && (
        <ConfirmDialog
          open
          title={confirmState.title}
          message={confirmState.message}
          confirmLabel={confirmState.confirmLabel}
          variant={confirmState.variant}
          onConfirm={confirmState.onConfirm}
          onCancel={() => setConfirmState(null)}
        />
      )}
    </div>
  );
}
