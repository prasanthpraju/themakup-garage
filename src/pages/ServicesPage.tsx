import { Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import type { SalonSettings, ServiceCategory, ServiceItem, ServiceStatus } from '../types';
import { apiRequest } from '../utils/api';
import { formatCurrency, fromPaise, toPaise } from '../utils/billing';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { Modal } from '../components/Modal';

interface ServicesPageProps {
  settings: SalonSettings;
  onSuccess: (msg: string) => void;
  onError: (msg: string) => void;
}

const CATEGORIES: Array<'All' | ServiceCategory> = ['All', 'Hair', 'Skin', 'Makeup', 'Nails'];
const FORM_CATEGORIES: ServiceCategory[] = ['Hair', 'Skin', 'Makeup', 'Nails'];

export function ServicesPage({ settings, onSuccess, onError }: ServicesPageProps) {
  const sym = settings.currency_symbol || '₹';
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'All' | ServiceCategory>('All');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ServiceItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ServiceItem | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const [name, setName] = useState('');
  const [category, setCategory] = useState<ServiceCategory>('Hair');
  const [price, setPrice] = useState('');
  const [status, setStatus] = useState<ServiceStatus>('active');

  const fetchServices = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set('search', search.trim());
      if (categoryFilter !== 'All') qs.set('category', categoryFilter);
      const res = await apiRequest<ServiceItem[]>(`/api/services?${qs.toString()}`);
      setServices(res);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to load services.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const t = window.setTimeout(() => {
      void fetchServices();
    }, 150);
    return () => window.clearTimeout(t);
  }, [search, categoryFilter]);

  const openAdd = () => {
    setEditing(null);
    setName('');
    setCategory(categoryFilter === 'All' ? 'Hair' : categoryFilter);
    setPrice('');
    setStatus('active');
    setModalOpen(true);
  };

  const openEdit = (svc: ServiceItem) => {
    setEditing(svc);
    setName(svc.name);
    setCategory(svc.category);
    setPrice(String(fromPaise(svc.price_paise)));
    setStatus(svc.status);
    setModalOpen(true);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    const pricePaise = toPaise(price);
    if (!name.trim()) {
      onError('Service name is required.');
      return;
    }
    if (pricePaise < 0 || Number.isNaN(Number(price))) {
      onError('Please enter a valid price.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        category,
        description: editing?.description || '',
        price_paise: pricePaise,
        status,
      };
      if (editing) {
        await apiRequest(`/api/services/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        onSuccess('Service updated successfully.');
      } else {
        await apiRequest('/api/services', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        onSuccess('New service added.');
      }
      setModalOpen(false);
      await fetchServices();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to save service.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (svc: ServiceItem) => {
    const nextStatus: ServiceStatus = svc.status === 'active' ? 'inactive' : 'active';
    try {
      await apiRequest(`/api/services/${svc.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          name: svc.name,
          category: svc.category,
          description: svc.description,
          price_paise: svc.price_paise,
          status: nextStatus,
        }),
      });
      onSuccess(`${svc.name} marked as ${nextStatus}.`);
      await fetchServices();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to update status.');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiRequest(`/api/services/${deleteTarget.id}`, { method: 'DELETE' });
      onSuccess(`Deleted "${deleteTarget.name}".`);
      setDeleteTarget(null);
      await fetchServices();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to delete service.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#292524]">
            Services
          </h1>
          <p className="text-sm text-[#78716C] mt-0.5">
            Manage salon services, categories, prices, and availability.
          </p>
        </div>
        <button
          type="button"
          onClick={openAdd}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-[#C58D87] hover:bg-[#B67B75] text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          Add Service
        </button>
      </div>

      {/* Category Tabs & Search */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div
          role="tablist"
          aria-label="Filter services by category"
          className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-white border border-[#EAE5E2] w-fit"
        >
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              role="tab"
              aria-selected={categoryFilter === cat}
              onClick={() => setCategoryFilter(cat)}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                categoryFilter === cat
                  ? 'bg-[#C58D87] text-white'
                  : 'text-[#57534E] hover:text-[#292524]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-72">
          <Search className="w-4 h-4 text-[#78716C] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search services..."
            aria-label="Search services"
            className="w-full pl-10 pr-4 py-2.5 rounded-lg bg-white border border-[#EAE5E2] text-sm text-[#292524] placeholder:text-[#A8A29E] focus:outline-none focus:border-[#C58D87]"
          />
        </div>
      </div>

      {/* Services Table */}
      <div className="rounded-xl bg-white border border-[#EAE5E2] shadow-[0_1px_2px_rgba(41,37,36,0.04)] overflow-hidden">
        {loading ? (
          <div className="p-8 space-y-3 animate-pulse">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="h-11 rounded bg-[#F9F7F6]" />
            ))}
          </div>
        ) : services.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <p className="text-[#292524] font-medium">No services found.</p>
            <button
              type="button"
              onClick={openAdd}
              className="px-4 py-2 text-sm font-medium rounded-lg bg-[#C58D87] text-white"
            >
              Add First Service
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-[#78716C] border-b border-[#EAE5E2] bg-[#F9F7F6]">
                  <th className="py-3 px-6 font-medium">Service Name</th>
                  <th className="py-3 px-4 font-medium">Category</th>
                  <th className="py-3 px-4 font-medium text-right">Price</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-6 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {services.map((svc) => (
                  <tr
                    key={svc.id}
                    className="border-b border-[#EAE5E2] last:border-b-0 hover:bg-[#F9F7F6]/70 transition-colors"
                  >
                    <td className="py-3 px-6 font-medium text-[#292524]">{svc.name}</td>
                    <td className="py-3 px-4 text-[#57534E]">{svc.category}</td>
                    <td className="py-3 px-4 text-right font-mono font-medium text-[#292524] tabular-nums">
                      {formatCurrency(svc.price_paise, sym)}
                    </td>
                    <td className="py-3 px-4">
                      <button
                        type="button"
                        onClick={() => void handleToggleStatus(svc)}
                        className={`text-xs font-medium hover:underline ${
                          svc.status === 'active' ? 'text-[#16A34A]' : 'text-[#78716C]'
                        }`}
                      >
                        {svc.status === 'active' ? 'Active' : 'Inactive'}
                      </button>
                    </td>
                    <td className="py-3 px-6 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEdit(svc)}
                          aria-label={`Edit ${svc.name}`}
                          className="p-2 rounded-lg text-[#78716C] hover:text-[#292524] hover:bg-[#F9F7F6]"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(svc)}
                          aria-label={`Delete ${svc.name}`}
                          className="p-2 rounded-lg text-[#78716C] hover:text-[#DC2626] hover:bg-[#FEF2F2]"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add / Edit Modal */}
      <Modal
        open={modalOpen}
        title={editing ? 'Edit Service' : 'Add Service'}
        onClose={() => setModalOpen(false)}
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label htmlFor="svc-name" className="block text-sm font-medium text-[#292524] mb-1.5">
              Service Name
            </label>
            <input
              id="svc-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              placeholder="e.g. Bridal Makeup"
              className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-[#EAE5E2] text-[#292524] placeholder:text-[#A8A29E] focus:outline-none focus:border-[#C58D87]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="svc-category" className="block text-sm font-medium text-[#292524] mb-1.5">
                Category
              </label>
              <select
                id="svc-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as ServiceCategory)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-[#EAE5E2] text-[#292524] focus:outline-none focus:border-[#C58D87]"
              >
                {FORM_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="svc-price" className="block text-sm font-medium text-[#292524] mb-1.5">
                Price ({sym})
              </label>
              <input
                id="svc-price"
                type="number"
                step="0.01"
                min="0"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                required
                placeholder="1500"
                className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-[#EAE5E2] text-[#292524] font-mono tabular-nums focus:outline-none focus:border-[#C58D87]"
              />
            </div>
          </div>

          <div>
            <label htmlFor="svc-status" className="block text-sm font-medium text-[#292524] mb-1.5">
              Status
            </label>
            <select
              id="svc-status"
              value={status}
              onChange={(e) => setStatus(e.target.value as ServiceStatus)}
              className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-[#EAE5E2] text-[#292524] focus:outline-none focus:border-[#C58D87]"
            >
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 text-sm font-medium text-[#57534E] border border-[#EAE5E2] rounded-lg hover:bg-[#F9F7F6]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-sm font-medium text-white bg-[#C58D87] hover:bg-[#B67B75] rounded-lg disabled:opacity-60"
            >
              {saving ? 'Saving...' : editing ? 'Save Changes' : 'Add Service'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Service"
        description={
          deleteTarget
            ? `Are you sure you want to delete "${deleteTarget.name}"? Historical invoices keep their original service name and price.`
            : ''
        }
        loading={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void handleDelete()}
      />
    </div>
  );
}
