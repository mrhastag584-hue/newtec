import { useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { StoreProvider, useStore } from './context/StoreContext.jsx';
import Header from './components/layout/Header.jsx';
import Footer from './components/layout/Footer.jsx';
import MobileQuickNav from './components/layout/MobileQuickNav.jsx';
import CartDrawer from './components/cart/CartDrawer.jsx';
import Toast from './components/common/Toast.jsx';
import WhatsAppFloat from './components/common/WhatsAppFloat.jsx';
import MaintenanceView from './components/common/MaintenanceView.jsx';
import HomePage from './pages/HomePage.jsx';
import ShopPage from './pages/ShopPage.jsx';
import ProductDetailPage from './pages/ProductDetailPage.jsx';
import CartPage from './pages/CartPage.jsx';
import CheckoutPage from './pages/CheckoutPage.jsx';
import { LoginPage, RegisterPage, ForgotPasswordPage } from './pages/AuthPages.jsx';
import CustomerDashboard from './pages/CustomerDashboard.jsx';
import ResellerPortal from './pages/ResellerPortal.jsx';
import AdminDashboard from './pages/AdminDashboard.jsx';
import ResellerApplicationStatus from './components/reseller/ResellerApplicationStatus.jsx';

import { ThemeProvider } from './context/ThemeContext.jsx';
import { LanguageProvider } from './context/LanguageContext.jsx';

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [pathname]);
  return null;
}

function getDashboardHome(role?: string) {
  if (role === 'admin') return '/admin';
  if (role === 'reseller') return '/reseller';
  if (role === 'customer') return '/account';
  return '/login';
}

function isValidRole(role?: string): role is 'admin' | 'reseller' | 'customer' {
  return role === 'admin' || role === 'reseller' || role === 'customer';
}

function AuthLoadingScreen() {
  return (
    <div className="min-h-[60vh] flex items-center justify-center px-4 py-16">
      <div className="flex flex-col items-center gap-3 text-center">
        <div className="w-9 h-9 rounded-full border-2 border-slate-200 dark:border-slate-700 border-t-[#0b63ce] dark:border-t-sky-400 animate-spin" />
        <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
          Verifying your account...
        </p>
      </div>
    </div>
  );
}

function AuthErrorScreen({
  message,
  onRetry,
  onLogout,
}: {
  message: string;
  onRetry: () => void;
  onLogout: () => void;
}) {
  return (
    <div className="max-w-lg mx-auto px-4 py-16">
      <div className="bg-white dark:bg-[#0e1625] border border-rose-200 dark:border-rose-500/40 rounded-2xl p-6 sm:p-8 text-center space-y-4">
        <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
          Unable to Verify Account
        </h1>
        <p className="text-sm text-rose-700 dark:text-rose-300">{message}</p>
        <div className="flex flex-wrap justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={onRetry}
            className="btn-premium-primary px-5 py-2.5 rounded-xl text-sm"
          >
            Try Again
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="btn-premium-outline px-5 py-2.5 rounded-xl text-sm"
          >
            Sign Out
          </button>
        </div>
      </div>
    </div>
  );
}

function AccountBlockedScreen({
  status,
  onLogout,
}: {
  status: string;
  onLogout: () => void;
}) {
  return (
    <div className="max-w-lg mx-auto px-4 py-16">
      <div className="bg-white dark:bg-[#0e1625] border border-amber-200 dark:border-amber-500/40 rounded-2xl p-6 sm:p-8 text-center space-y-4">
        <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
          Account Access Restricted
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Your account status is currently <strong>{status || 'Inactive'}</strong>. Only Active accounts can access dashboards. Please contact TechVault support.
        </p>
        <div className="pt-2">
          <button
            type="button"
            onClick={onLogout}
            className="btn-premium-outline px-5 py-2.5 rounded-xl text-sm"
          >
            Sign Out
          </button>
        </div>
      </div>
    </div>
  );
}

interface GuardStoreSlice {
  user?: {
    id?: string;
    role?: string;
    status?: string;
    resellerStatus?: string;
    resellerApplicationStatus?: string | null;
    [key: string]: unknown;
  } | null;
  authLoading?: boolean;
  authError?: { code?: string; message?: string } | null;
  refreshAuthProfile?: (opts?: { silent?: boolean }) => Promise<unknown>;
  logout?: () => Promise<void>;
}

function RoleGuard({
  allowedRoles,
  requireApprovedReseller = false,
  children,
}: {
  allowedRoles: string[];
  requireApprovedReseller?: boolean;
  children: React.ReactNode;
}) {
  const { user, authLoading, authError, refreshAuthProfile, logout } = useStore() as GuardStoreSlice;
  const { pathname } = useLocation();

  // Re-fetch authoritative profile from public.profiles when navigating directly to a protected dashboard
  useEffect(() => {
    if (!authLoading && user?.id && refreshAuthProfile) {
      refreshAuthProfile({ silent: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  if (authLoading) {
    return <AuthLoadingScreen />;
  }

  if (authError) {
    return (
      <AuthErrorScreen
        message={authError.message || 'Unable to verify your account role from the database.'}
        onRetry={() => refreshAuthProfile?.({ silent: false })}
        onLogout={() => logout?.()}
      />
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (user.status !== 'Active') {
    return (
      <AccountBlockedScreen
        status={String(user.status || 'Inactive')}
        onLogout={() => logout?.()}
      />
    );
  }

  if (!isValidRole(user.role)) {
    return (
      <AuthErrorScreen
        message="Your account does not have a valid role assigned. Please contact support."
        onRetry={() => refreshAuthProfile?.({ silent: false })}
        onLogout={() => logout?.()}
      />
    );
  }

  const role = user.role;
  const appStatus = user.resellerApplicationStatus || null;

  if (requireApprovedReseller) {
    if (role === 'customer' && (appStatus === 'pending' || appStatus === 'rejected')) {
      return <Navigate to="/reseller-pending" replace />;
    }
    if (role === 'reseller') {
      const rStatus = user.resellerStatus || 'Pending Review';
      if (rStatus !== 'Active' && rStatus !== 'Verified') {
        return <Navigate to="/reseller-pending" replace />;
      }
    }
  }

  if (!allowedRoles.includes(role)) {
    return <Navigate to={getDashboardHome(role)} replace />;
  }

  return <>{children}</>;
}

function ResellerPendingGuard() {
  const { user, authLoading, authError, refreshAuthProfile, logout } = useStore() as GuardStoreSlice;

  if (authLoading) {
    return <AuthLoadingScreen />;
  }

  if (authError) {
    return (
      <AuthErrorScreen
        message={authError.message || 'Unable to verify your account role from the database.'}
        onRetry={() => refreshAuthProfile?.({ silent: false })}
        onLogout={() => logout?.()}
      />
    );
  }

  if (!user) return <Navigate to="/login" replace />;

  if (user.status !== 'Active') {
    return (
      <AccountBlockedScreen
        status={String(user.status || 'Inactive')}
        onLogout={() => logout?.()}
      />
    );
  }

  if (user.role === 'admin') return <Navigate to="/admin" replace />;
  if (
    user.role === 'reseller' &&
    (user.resellerStatus === 'Active' || user.resellerStatus === 'Verified')
  ) {
    return <Navigate to="/reseller" replace />;
  }
  return <ResellerApplicationStatus />;
}

function AppShell() {
  const { siteSettings, user, authLoading, authError } = useStore() as {
    siteSettings?: { maintenanceMode?: boolean; [key: string]: unknown };
    user?: { role?: string; status?: string; [key: string]: unknown } | null;
    authLoading?: boolean;
    authError?: { code?: string; message?: string } | null;
  };
  const { pathname } = useLocation();

  const isPrivilegedRoute =
    pathname.startsWith('/admin') ||
    pathname.startsWith('/login') ||
    pathname.startsWith('/forgot-password');
  const isAdmin = !authLoading && !authError && user?.role === 'admin' && user?.status === 'Active';
  const showMaintenance = Boolean(siteSettings?.maintenanceMode) && !isPrivilegedRoute && !isAdmin;

  if (showMaintenance) {
    return (
      <>
        <MaintenanceView siteSettings={siteSettings} />
        <Toast />
      </>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#f5f6f8] dark:bg-[#060b14] text-slate-900 dark:text-slate-100 overflow-x-clip transition-colors duration-200">
      <Header />
      <main className="flex-1 min-w-0">
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/shop" element={<ShopPage />} />
          <Route path="/category/:slug" element={<ShopPage />} />
          <Route path="/product/:slug" element={<ProductDetailPage />} />
          <Route path="/cart" element={<CartPage />} />
          <Route path="/checkout" element={<CheckoutPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route
            path="/account"
            element={
              <RoleGuard allowedRoles={['customer']}>
                <CustomerDashboard />
              </RoleGuard>
            }
          />
          <Route
            path="/reseller-pending"
            element={<ResellerPendingGuard />}
          />
          <Route
            path="/reseller"
            element={
              <RoleGuard allowedRoles={['reseller']} requireApprovedReseller>
                <ResellerPortal />
              </RoleGuard>
            }
          />
          <Route
            path="/admin"
            element={
              <RoleGuard allowedRoles={['admin']}>
                <AdminDashboard />
              </RoleGuard>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
      <Footer />
      <MobileQuickNav />
      <CartDrawer />
      <WhatsAppFloat />
      <Toast />
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <LanguageProvider>
        <StoreProvider>
          <BrowserRouter>
            <ScrollToTop />
            <AppShell />
          </BrowserRouter>
        </StoreProvider>
      </LanguageProvider>
    </ThemeProvider>
  );
}
