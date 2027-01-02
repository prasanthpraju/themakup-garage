import {
  BarChart3,
  FilePlus2,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Scissors,
  Settings,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import type { PageRoute, SalonSettings } from '../types';
import { BrandLogo } from './BrandLogo';

interface SidebarProps {
  activeRoute: PageRoute;
  onNavigate: (route: PageRoute) => void;
  settings: SalonSettings;
  userName: string;
  onLogout: () => void;
  mobileOpen: boolean;
  onToggleMobile: (open: boolean) => void;
}

const NAV_ITEMS: Array<{
  route: PageRoute;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  { route: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { route: 'billing', label: 'New Bill', icon: FilePlus2 },
  { route: 'history', label: 'Billing History', icon: History },
  { route: 'customers', label: 'Customers', icon: Users },
  { route: 'services', label: 'Services', icon: Scissors },
  { route: 'expenses', label: 'Expenses', icon: Wallet },
  { route: 'reports', label: 'Reports', icon: BarChart3 },
  { route: 'settings', label: 'Settings', icon: Settings },
];

export function Sidebar({
  activeRoute,
  onNavigate,
  settings,
  userName,
  onLogout,
  mobileOpen,
  onToggleMobile,
}: SidebarProps) {
  const effectiveRoute = activeRoute === 'invoice' ? 'history' : activeRoute;

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white border-r border-[#EAE5E2]">
      {/* Brand header */}
      <div className="px-4 py-5 border-b border-[#EAE5E2] flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => {
            onNavigate('dashboard');
            onToggleMobile(false);
          }}
          className="flex items-center gap-2.5 text-left min-w-0"
        >
          <BrandLogo
            logoDataUrl={settings.logo_data_url}
            salonName={settings.salon_name}
            size="sm"
          />
          <div className="min-w-0">
            <div className="font-display text-[17px] font-semibold tracking-normal text-[#292524] leading-tight whitespace-nowrap truncate">
              {settings.salon_name}
            </div>
            <div className="text-xs text-[#B58B62] mt-0.5 font-medium truncate">
              {settings.brand_tagline}
            </div>
          </div>
        </button>
        <button
          type="button"
          onClick={() => onToggleMobile(false)}
          aria-label="Close navigation menu"
          className="lg:hidden p-1.5 text-[#78716C] hover:text-[#292524] rounded-lg"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Navigation links */}
      <nav aria-label="Primary navigation" className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = effectiveRoute === item.route;
          return (
            <button
              key={item.route}
              type="button"
              onClick={() => {
                onNavigate(item.route);
                onToggleMobile(false);
              }}
              aria-current={active ? 'page' : undefined}
              className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                active
                  ? 'bg-[#F7EEEC] text-[#292524]'
                  : 'text-[#57534E] hover:text-[#292524] hover:bg-[#F9F7F6]'
              }`}
            >
              <Icon
                className={`w-4 h-4 shrink-0 ${active ? 'text-[#C58D87]' : 'text-[#78716C]'}`}
              />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Bottom logout */}
      <div className="px-4 py-4 border-t border-[#EAE5E2] space-y-3">
        <div className="px-1">
          <p className="text-sm font-medium text-[#292524] truncate">{userName}</p>
          <p className="text-xs text-[#78716C] truncate">Administrator</p>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="w-full flex items-center justify-center gap-2 px-3.5 py-2 text-sm font-medium text-[#57534E] hover:text-[#292524] hover:bg-[#F9F7F6] rounded-lg border border-[#EAE5E2] transition-colors"
        >
          <LogOut className="w-4 h-4" />
          Logout
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Mobile top bar */}
      <header className="no-print lg:hidden sticky top-0 z-30 flex items-center justify-between gap-4 px-4 h-14 bg-white border-b border-[#EAE5E2]">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => onToggleMobile(true)}
            aria-label="Open navigation menu"
            className="p-2 -ml-2 text-[#57534E] hover:text-[#292524] rounded-lg"
          >
            <Menu className="w-5 h-5" />
          </button>
          <span className="font-display text-lg font-semibold tracking-wide text-[#292524] truncate whitespace-nowrap">
            {settings.salon_name}
          </span>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('billing')}
          className="px-3.5 py-1.5 text-xs font-medium text-white bg-[#C58D87] hover:bg-[#B67B75] rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          New Bill
        </button>
      </header>

      {/* Desktop sidebar */}
      <aside className="no-print hidden lg:block lg:w-64 lg:shrink-0 lg:sticky lg:top-0 lg:h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div
          className="no-print lg:hidden fixed inset-0 z-40 bg-[#292524]/35"
          onClick={(e) => {
            if (e.target === e.currentTarget) onToggleMobile(false);
          }}
        >
          <aside className="w-64 max-w-[85vw] h-full">{sidebarContent}</aside>
        </div>
      )}
    </>
  );
}
