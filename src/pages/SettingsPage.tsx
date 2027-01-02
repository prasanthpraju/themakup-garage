import { Upload, X } from 'lucide-react';
import { useState, type ChangeEvent, type FormEvent } from 'react';
import type { SalonSettings } from '../types';
import { apiRequest } from '../utils/api';
import { BrandLogo } from '../components/BrandLogo';

interface SettingsPageProps {
  settings: SalonSettings;
  onSettingsUpdated: (next: SalonSettings) => void;
  onSuccess: (msg: string) => void;
  onError: (msg: string) => void;
}

export function SettingsPage({
  settings,
  onSettingsUpdated,
  onSuccess,
  onError,
}: SettingsPageProps) {
  const [form, setForm] = useState<SalonSettings>(settings);
  const [saving, setSaving] = useState(false);

  const handleField = (key: keyof SalonSettings, value: string) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const handleLogoUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      onError('Please upload a PNG, JPG, or WebP image file.');
      return;
    }
    if (file.size > 450 * 1024) {
      onError('Logo image must be under 450 KB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        handleField('logo_data_url', reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!form.salon_name.trim()) {
      onError('Salon name is required.');
      return;
    }
    setSaving(true);
    try {
      const updated = await apiRequest<SalonSettings>('/api/settings', {
        method: 'PUT',
        body: JSON.stringify(form),
      });
      onSettingsUpdated(updated);
      onSuccess('Salon settings saved.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to save settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#292524]">
          Settings
        </h1>
        <p className="text-sm text-[#78716C] mt-0.5">
          These details appear automatically in your sidebar and printed invoices.
        </p>
      </div>

      <form
        onSubmit={handleSave}
        className="rounded-xl bg-white border border-[#EAE5E2] shadow-[0_1px_2px_rgba(41,37,36,0.04)] p-6 space-y-5"
      >
        {/* Salon Logo */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-4 pb-5 border-b border-[#EAE5E2]">
          <BrandLogo logoDataUrl={form.logo_data_url} salonName={form.salon_name} size="lg" />
          <div className="space-y-1.5">
            <p className="text-sm font-medium text-[#292524]">Salon Logo</p>
            <p className="text-xs text-[#78716C]">Square PNG or JPG under 450 KB.</p>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#C58D87] text-[#C58D87] hover:bg-[#F7EEEC] text-xs font-medium cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                Upload Logo
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  onChange={handleLogoUpload}
                  className="hidden"
                />
              </label>
              {form.logo_data_url && (
                <button
                  type="button"
                  onClick={() => handleField('logo_data_url', '')}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-lg text-xs text-[#78716C] hover:text-[#292524] border border-[#EAE5E2]"
                >
                  <X className="w-3.5 h-3.5" />
                  Remove Logo
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="set-name" className="block text-sm font-medium text-[#292524] mb-1.5">
              Salon Name
            </label>
            <input
              id="set-name"
              type="text"
              value={form.salon_name}
              onChange={(e) => handleField('salon_name', e.target.value)}
              required
              className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-[#EAE5E2] text-[#292524] focus:outline-none focus:border-[#C58D87]"
            />
          </div>
          <div>
            <label htmlFor="set-brand" className="block text-sm font-medium text-[#292524] mb-1.5">
              Brand Name
            </label>
            <input
              id="set-brand"
              type="text"
              value={form.brand_tagline}
              onChange={(e) => handleField('brand_tagline', e.target.value)}
              placeholder="by Jezy"
              className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-[#EAE5E2] text-[#292524] focus:outline-none focus:border-[#C58D87]"
            />
          </div>

          <div>
            <label htmlFor="set-phone" className="block text-sm font-medium text-[#292524] mb-1.5">
              Phone Number
            </label>
            <input
              id="set-phone"
              type="text"
              value={form.phone}
              onChange={(e) => handleField('phone', e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-[#EAE5E2] text-[#292524] font-mono focus:outline-none focus:border-[#C58D87]"
            />
          </div>
          <div>
            <label htmlFor="set-insta" className="block text-sm font-medium text-[#292524] mb-1.5">
              Instagram Username
            </label>
            <input
              id="set-insta"
              type="text"
              value={form.instagram}
              onChange={(e) => handleField('instagram', e.target.value)}
              placeholder="@makeupgarage.jezy"
              className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-[#EAE5E2] text-[#292524] focus:outline-none focus:border-[#C58D87]"
            />
          </div>
        </div>

        <div>
          <label htmlFor="set-address" className="block text-sm font-medium text-[#292524] mb-1.5">
            Address
          </label>
          <textarea
            id="set-address"
            rows={2}
            value={form.address}
            onChange={(e) => handleField('address', e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-[#EAE5E2] text-[#292524] focus:outline-none focus:border-[#C58D87] resize-none"
          />
        </div>

        <div>
          <label htmlFor="set-footer" className="block text-sm font-medium text-[#292524] mb-1.5">
            Invoice Footer
          </label>
          <textarea
            id="set-footer"
            rows={2}
            value={form.invoice_footer}
            onChange={(e) => handleField('invoice_footer', e.target.value)}
            placeholder="Thank you for visiting MAKEUP GARAGE!"
            className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-[#EAE5E2] text-[#292524] focus:outline-none focus:border-[#C58D87] resize-none"
          />
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={saving}
            className="px-6 py-2.5 rounded-lg bg-[#C58D87] hover:bg-[#B67B75] text-white text-sm font-medium transition-colors disabled:opacity-60"
          >
            {saving ? 'Saving...' : 'Save Settings'}
          </button>
        </div>
      </form>
    </div>
  );
}
