import { Lock, User } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type { AuthStatus, SalonSettings } from '../types';
import { apiRequest } from '../utils/api';
import { BrandLogo } from '../components/BrandLogo';

interface LoginPageProps {
  authStatus: AuthStatus;
  branding: Partial<SalonSettings>;
  onAuthenticated: () => Promise<void>;
}

const LIGHT_HERO_IMAGE = '/src/assets/images/salon_light_hero_1798632653819.jpg';

export function LoginPage({ authStatus, branding, onAuthenticated }: LoginPageProps) {
  const isSetup = authStatus.needsSetup;
  const [username, setUsername] = useState('admin');
  const [displayName, setDisplayName] = useState('Jezy');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [imgError, setImgError] = useState(false);

  const salonName = branding.salon_name || 'MAKEUP GARAGE';
  const brandTagline = branding.brand_tagline || 'by Jezy';
  const businessType = branding.business_type || 'SALON & ACADEMY';
  const servicesTagline = branding.services_tagline || 'Hair | Skin | Makeup | Nails';

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');

    if (isSetup) {
      if (password.length < 6) {
        setError('Password must be at least 6 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
    }

    setSubmitting(true);
    try {
      if (isSetup) {
        await apiRequest('/api/auth/setup', {
          method: 'POST',
          body: JSON.stringify({
            username: username.trim(),
            password,
            display_name: displayName.trim() || 'Admin',
          }),
        });
      } else {
        await apiRequest('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({
            username: username.trim(),
            password,
          }),
        });
      }
      await onAuthenticated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen w-full grid grid-cols-1 lg:grid-cols-2 bg-[#F9F7F6] text-[#292524]">
      {/* Left airy editorial panel */}
      <div className="relative hidden lg:flex flex-col justify-between p-12 overflow-hidden bg-[#EFEAE6] border-r border-[#EAE5E2]">
        {!imgError && (
          <img
            src={LIGHT_HERO_IMAGE}
            alt="MAKEUP GARAGE bright salon interior"
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="absolute inset-0 w-full h-full object-cover"
          />
        )}
        <div
          className="absolute inset-0 bg-gradient-to-t from-white/90 via-white/35 to-white/65"
          aria-hidden="true"
        />

        <div className="relative z-10 flex items-center gap-3.5">
          <BrandLogo logoDataUrl={branding.logo_data_url} salonName={salonName} size="md" />
          <div>
            <div className="font-display text-2xl font-semibold tracking-wide text-[#292524] leading-none">
              {salonName}
            </div>
            <div className="text-sm font-medium text-[#B58B62] mt-1">{brandTagline}</div>
          </div>
        </div>

        <div className="relative z-10 max-w-md space-y-3">
          <p className="text-xs font-semibold tracking-[0.2em] text-[#B58B62]">{businessType}</p>
          <h1 className="font-display text-5xl font-semibold text-[#292524] leading-[1.08] text-balance">
            Simple, calm billing for your salon desk.
          </h1>
          <p className="text-sm text-[#57534E] leading-relaxed">
            {servicesTagline}. Create clean invoices, manage clients, track expenses, and view daily
            sales in one place.
          </p>
        </div>
      </div>

      {/* Right clean white form panel */}
      <div className="flex items-center justify-center p-6 sm:p-12 bg-white">
        <div className="w-full max-w-md space-y-8">
          <div className="flex lg:hidden items-center gap-3">
            <BrandLogo logoDataUrl={branding.logo_data_url} salonName={salonName} size="md" />
            <div>
              <div className="font-display text-2xl font-semibold tracking-wide text-[#292524] leading-none">
                {salonName}
              </div>
              <div className="text-xs font-medium text-[#B58B62] mt-1">{brandTagline}</div>
            </div>
          </div>

          <div className="space-y-2">
            <h2 className="font-display text-4xl font-semibold text-[#292524]">
              {isSetup ? 'Create Admin Account' : 'Sign In'}
            </h2>
            <p className="text-sm text-[#78716C] leading-relaxed">
              {isSetup
                ? 'First-time setup: create your administrator username and password to secure your salon billing desk.'
                : 'Enter your administrator username and password to continue.'}
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="px-4 py-3 rounded-lg bg-[#FEF2F2] border border-[#DC2626]/25 text-sm text-[#991B1B]"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-5">
            {isSetup && (
              <div>
                <label htmlFor="admin-name" className="block text-sm font-medium text-[#292524] mb-1.5">
                  Display Name
                </label>
                <input
                  id="admin-name"
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  required
                  placeholder="Jezy"
                  className="w-full px-4 py-2.5 rounded-lg bg-white border border-[#EAE5E2] text-[#292524] placeholder:text-[#A8A29E] focus:outline-none focus:border-[#C58D87]"
                />
              </div>
            )}

            <div>
              <label htmlFor="login-username" className="block text-sm font-medium text-[#292524] mb-1.5">
                Username
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-[#78716C] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="login-username"
                  type="text"
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  required
                  placeholder="Enter username"
                  className="w-full pl-10 pr-4 py-2.5 rounded-lg bg-white border border-[#EAE5E2] text-[#292524] placeholder:text-[#A8A29E] focus:outline-none focus:border-[#C58D87]"
                />
              </div>
            </div>

            <div>
              <label htmlFor="login-password" className="block text-sm font-medium text-[#292524] mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#78716C] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="login-password"
                  type="password"
                  autoComplete={isSetup ? 'new-password' : 'current-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  placeholder={isSetup ? 'At least 6 characters' : 'Enter password'}
                  className="w-full pl-10 pr-4 py-2.5 rounded-lg bg-white border border-[#EAE5E2] text-[#292524] placeholder:text-[#A8A29E] focus:outline-none focus:border-[#C58D87]"
                />
              </div>
            </div>

            {isSetup && (
              <div>
                <label
                  htmlFor="login-confirm-password"
                  className="block text-sm font-medium text-[#292524] mb-1.5"
                >
                  Confirm Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#78716C] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="login-confirm-password"
                    type="password"
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    required
                    placeholder="Re-enter password"
                    className="w-full pl-10 pr-4 py-2.5 rounded-lg bg-white border border-[#EAE5E2] text-[#292524] placeholder:text-[#A8A29E] focus:outline-none focus:border-[#C58D87]"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 px-6 rounded-lg bg-[#C58D87] hover:bg-[#B67B75] text-white text-sm font-medium transition-colors disabled:opacity-60"
            >
              {submitting
                ? isSetup
                  ? 'Creating Account...'
                  : 'Signing In...'
                : isSetup
                  ? 'Save Admin Account & Enter'
                  : 'Sign In'}
            </button>
          </form>

          <p className="text-xs text-[#78716C] text-center">
            {salonName} · {brandTagline}
          </p>
        </div>
      </div>
    </div>
  );
}
