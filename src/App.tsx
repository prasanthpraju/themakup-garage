import { useCallback, useEffect, useState } from 'react';
import type { AuthStatus, PageRoute, SalonSettings } from './types';
import { apiRequest } from './utils/api';
import { Sidebar } from './components/Sidebar';
import { ToastContainer, type ToastMessage } from './components/Toast';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { ServicesPage } from './pages/ServicesPage';
import { CustomersPage } from './pages/CustomersPage';
import { BillingPage } from './pages/BillingPage';
import { BillHistoryPage } from './pages/BillHistoryPage';
import { InvoiceViewPage } from './pages/InvoiceViewPage';
import { ExpensesPage } from './pages/ExpensesPage';
import { ReportsPage } from './pages/ReportsPage';
import { SettingsPage } from './pages/SettingsPage';

const DEFAULT_SETTINGS: SalonSettings = {
  salon_name: 'MAKEUP GARAGE',
  brand_tagline: 'by Jezy',
  business_type: 'SALON & ACADEMY',
  services_tagline: 'Hair | Skin | Makeup | Nails',
  audience_tagline: 'Only For Women',
  owner_name: 'Jezy',
  phone: '',
  instagram: '',
  address: '',
  invoice_footer: 'Thank you for visiting MAKEUP GARAGE!',
  currency_code: 'INR',
  currency_symbol: '₹',
  logo_data_url: '',
};

export default function App() {
  const [authStatus, setAuthStatus] = useState<AuthStatus | null>(null);
  const [branding, setBranding] = useState<Partial<SalonSettings>>(DEFAULT_SETTINGS);
  const [settings, setSettings] = useState<SalonSettings>(DEFAULT_SETTINGS);
  const [route, setRoute] = useState<PageRoute>('dashboard');
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<number | null>(null);
  const [editingInvoiceId, setEditingInvoiceId] = useState<number | null>(null);
  const [autoPrintInvoice, setAutoPrintInvoice] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const pushToast = useCallback((type: 'success' | 'error', message: string) => {
    setToasts((prev) => [...prev, { id: Date.now() + Math.random(), type, message }]);
  }, []);

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const loadSettings = useCallback(async () => {
    try {
      const s = await apiRequest<SalonSettings>('/api/settings');
      if (s && s.salon_name) {
        setSettings(s);
        setBranding(s);
        document.title = `${s.salon_name} — Salon Billing & Management`;
      }
    } catch {
      // Keep default branding if unreachable
    }
  }, []);

  const refreshAuth = useCallback(async () => {
    try {
      const status = await apiRequest<AuthStatus>('/api/auth/me');
      setAuthStatus(status);
      if (status.authenticated) {
        await loadSettings();
      }
    } catch {
      setAuthStatus({
        authenticated: false,
        needsSetup: false,
        envAuthEnabled: false,
        user: null,
      });
    }
  }, [loadSettings]);

  useEffect(() => {
    void apiRequest<Partial<SalonSettings>>('/api/public/branding')
      .then((b) => {
        if (b && b.salon_name) setBranding(b);
      })
      .catch(() => {});
    void refreshAuth();
  }, [refreshAuth]);

  const handleLogout = async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // Proceed to clear UI state anyway
    }
    setRoute('dashboard');
    setEditingInvoiceId(null);
    setSelectedInvoiceId(null);
    await refreshAuth();
    pushToast('success', 'Signed out successfully.');
  };

  const navigate = (nextRoute: PageRoute, invoiceId?: number) => {
    if (nextRoute === 'invoice' && invoiceId) {
      setSelectedInvoiceId(invoiceId);
      setAutoPrintInvoice(false);
    }
    if (nextRoute !== 'billing') {
      setEditingInvoiceId(null);
    }
    setRoute(nextRoute);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleViewInvoice = (invoiceId: number, autoPrint = false) => {
    setSelectedInvoiceId(invoiceId);
    setAutoPrintInvoice(autoPrint);
    setRoute('invoice');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (!authStatus) {
    return (
      <div className="min-h-screen bg-[#F9F7F6] flex items-center justify-center">
        <div className="text-center space-y-2">
          <div className="font-display text-3xl font-semibold text-[#292524]">
            {branding.salon_name || 'MAKEUP GARAGE'}
          </div>
          <p className="text-xs text-[#78716C]">Loading...</p>
        </div>
      </div>
    );
  }

  if (!authStatus.authenticated) {
    return (
      <>
        <LoginPage
          authStatus={authStatus}
          branding={branding}
          onAuthenticated={refreshAuth}
        />
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  return (
    <div className="min-h-screen bg-[#F9F7F6] text-[#292524] flex flex-col lg:flex-row">
      <Sidebar
        activeRoute={route}
        onNavigate={(r) => navigate(r)}
        settings={settings}
        userName={authStatus.user?.displayName || authStatus.user?.username || 'Admin'}
        onLogout={() => void handleLogout()}
        mobileOpen={mobileMenuOpen}
        onToggleMobile={setMobileMenuOpen}
      />

      <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8">
        <div className="max-w-7xl mx-auto">
          {route === 'dashboard' && (
            <DashboardPage
              settings={settings}
              onNavigate={navigate}
              onError={(msg) => pushToast('error', msg)}
            />
          )}

          {route === 'billing' && (
            <BillingPage
              settings={settings}
              editingInvoiceId={editingInvoiceId}
              onInvoiceSaved={(id, autoPrint) => {
                setEditingInvoiceId(null);
                handleViewInvoice(id, Boolean(autoPrint));
              }}
              onCancelEdit={() => {
                setEditingInvoiceId(null);
                setRoute('history');
              }}
              onSuccess={(msg) => pushToast('success', msg)}
              onError={(msg) => pushToast('error', msg)}
            />
          )}

          {route === 'history' && (
            <BillHistoryPage
              settings={settings}
              onViewInvoice={handleViewInvoice}
              onSuccess={(msg) => pushToast('success', msg)}
              onError={(msg) => pushToast('error', msg)}
            />
          )}

          {route === 'invoice' && selectedInvoiceId && (
            <InvoiceViewPage
              invoiceId={selectedInvoiceId}
              settings={settings}
              autoPrint={autoPrintInvoice}
              onBack={() => navigate('history')}
              onSuccess={(msg) => pushToast('success', msg)}
              onError={(msg) => pushToast('error', msg)}
            />
          )}

          {route === 'services' && (
            <ServicesPage
              settings={settings}
              onSuccess={(msg) => pushToast('success', msg)}
              onError={(msg) => pushToast('error', msg)}
            />
          )}

          {route === 'customers' && (
            <CustomersPage
              settings={settings}
              onNavigate={navigate}
              onSuccess={(msg) => pushToast('success', msg)}
              onError={(msg) => pushToast('error', msg)}
            />
          )}

          {route === 'expenses' && (
            <ExpensesPage
              settings={settings}
              onSuccess={(msg) => pushToast('success', msg)}
              onError={(msg) => pushToast('error', msg)}
            />
          )}

          {route === 'reports' && (
            <ReportsPage
              settings={settings}
              onError={(msg) => pushToast('error', msg)}
            />
          )}

          {route === 'settings' && (
            <SettingsPage
              settings={settings}
              onSettingsUpdated={(next) => {
                setSettings(next);
                setBranding(next);
                document.title = `${next.salon_name} — Salon Billing & Management`;
              }}
              onSuccess={(msg) => pushToast('success', msg)}
              onError={(msg) => pushToast('error', msg)}
            />
          )}
        </div>
      </main>

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
