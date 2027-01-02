import { Eye, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import type { Customer, CustomerDetail, PageRoute, SalonSettings } from '../types';
import { apiRequest } from '../utils/api';
import { formatCurrency, formatDisplayDate } from '../utils/billing';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { Modal } from '../components/Modal';

interface CustomersPageProps {
  settings: SalonSettings;
  onNavigate: (route: PageRoute, invoiceId?: number) => void;
  onSuccess: (msg: string) => void;
  onError: (msg: string) => void;
}

export function CustomersPage({ settings, onNavigate, onSuccess, onError }: CustomersPageProps) {
  const sym = settings.currency_symbol || '₹';
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [detail, setDetail] = useState<CustomerDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Customer | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // Only Customer Name (required), Phone Number (required), Notes (optional)
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [notes, setNotes] = useState('');

  const fetchCustomers = async () => {
    setLoading(true);
    try {
      const qs = search.trim() ? `?search=${encodeURIComponent(search.trim())}` : '';
      const res = await apiRequest<Customer[]>(`/api/customers${qs}`);
      setCustomers(res);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to load customers.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const t = window.setTimeout(() => {
      void fetchCustomers();
    }, 150);
    return () => window.clearTimeout(t);
  }, [search]);

  const openAdd = () => {
    setEditing(null);
    setName('');
    setPhone('');
    setNotes('');
    setFormOpen(true);
  };

  const openEdit = (c: Customer) => {
    setEditing(c);
    setName(c.name);
    setPhone(c.phone);
    setNotes(c.notes);
    setFormOpen(true);
  };

  const openDetail = async (id: number) => {
    setDetailLoading(true);
    try {
      const res = await apiRequest<CustomerDetail>(`/api/customers/${id}`);
      setDetail(res);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to load customer details.');
    } finally {
      setDetailLoading(false);
    }
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editing) {
        await apiRequest(`/api/customers/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify({
            name: name.trim(),
            phone: phone.trim(),
            email: editing.email || '',
            address: editing.address || '',
            notes: notes.trim(),
          }),
        });
        onSuccess('Customer updated successfully.');
      } else {
        await apiRequest('/api/customers', {
          method: 'POST',
          body: JSON.stringify({
            name: name.trim(),
            phone: phone.trim(),
            notes: notes.trim(),
          }),
        });
        onSuccess('Customer added successfully.');
      }
      setFormOpen(false);
      await fetchCustomers();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to save customer.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiRequest(`/api/customers/${deleteTarget.id}`, { method: 'DELETE' });
      onSuccess(`Deleted "${deleteTarget.name}".`);
      setDeleteTarget(null);
      await fetchCustomers();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to delete customer.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#292524]">
            Customers
          </h1>
          <p className="text-sm text-[#78716C] mt-0.5">
            Search clients, add new profiles, and view billing history.
          </p>
        </div>
        <button
          type="button"
          onClick={openAdd}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-[#C58D87] hover:bg-[#B67B75] text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          Add Customer
        </button>
      </div>

      {/* Search */}
      <div className="relative w-full sm:w-80">
        <Search className="w-4 h-4 text-[#78716C] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by name or phone..."
          aria-label="Search customers by name or phone"
          className="w-full pl-10 pr-4 py-2.5 rounded-lg bg-white border border-[#EAE5E2] text-sm text-[#292524] placeholder:text-[#A8A29E] focus:outline-none focus:border-[#C58D87]"
        />
      </div>

      {/* Table */}
      <div className="rounded-xl bg-white border border-[#EAE5E2] shadow-[0_1px_2px_rgba(41,37,36,0.04)] overflow-hidden">
        {loading ? (
          <div className="p-8 space-y-3 animate-pulse">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="h-11 rounded bg-[#F9F7F6]" />
            ))}
          </div>
        ) : customers.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <p className="text-[#292524] font-medium">No customers found.</p>
            <button
              type="button"
              onClick={openAdd}
              className="px-4 py-2 text-sm font-medium rounded-lg bg-[#C58D87] text-white"
            >
              Add First Customer
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-[#78716C] border-b border-[#EAE5E2] bg-[#F9F7F6]">
                  <th className="py-3 px-6 font-medium">Customer Name</th>
                  <th className="py-3 px-4 font-medium">Phone Number</th>
                  <th className="py-3 px-4 font-medium">Notes</th>
                  <th className="py-3 px-4 font-medium text-right">Bills</th>
                  <th className="py-3 px-4 font-medium text-right">Total Spent</th>
                  <th className="py-3 px-6 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {customers.map((c) => (
                  <tr
                    key={c.id}
                    className="border-b border-[#EAE5E2] last:border-b-0 hover:bg-[#F9F7F6]/70 transition-colors"
                  >
                    <td className="py-3 px-6">
                      <button
                        type="button"
                        onClick={() => void openDetail(c.id)}
                        className="font-medium text-[#292524] hover:text-[#C58D87] text-left transition-colors"
                      >
                        {c.name}
                      </button>
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-[#57534E] tabular-nums">
                      {c.phone}
                    </td>
                    <td className="py-3 px-4 text-[#78716C] max-w-xs truncate">
                      {c.notes || '—'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-[#57534E] tabular-nums">
                      {c.bill_count ?? 0}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-medium text-[#292524] tabular-nums">
                      {formatCurrency(c.total_spent_paise ?? 0, sym)}
                    </td>
                    <td className="py-3 px-6 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void openDetail(c.id)}
                          aria-label={`View billing history for ${c.name}`}
                          className="p-2 rounded-lg text-[#78716C] hover:text-[#292524] hover:bg-[#F9F7F6]"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEdit(c)}
                          aria-label={`Edit ${c.name}`}
                          className="p-2 rounded-lg text-[#78716C] hover:text-[#292524] hover:bg-[#F9F7F6]"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(c)}
                          aria-label={`Delete ${c.name}`}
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
        open={formOpen}
        title={editing ? 'Edit Customer' : 'Add Customer'}
        onClose={() => setFormOpen(false)}
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label htmlFor="cust-name" className="block text-sm font-medium text-[#292524] mb-1.5">
              Customer Name
            </label>
            <input
              id="cust-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              placeholder="Full name"
              className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-[#EAE5E2] text-[#292524] placeholder:text-[#A8A29E] focus:outline-none focus:border-[#C58D87]"
            />
          </div>
          <div>
            <label htmlFor="cust-phone" className="block text-sm font-medium text-[#292524] mb-1.5">
              Phone Number
            </label>
            <input
              id="cust-phone"
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              required
              placeholder="+91 98765 43210"
              className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-[#EAE5E2] text-[#292524] font-mono placeholder:text-[#A8A29E] focus:outline-none focus:border-[#C58D87]"
            />
          </div>
          <div>
            <label htmlFor="cust-notes" className="block text-sm font-medium text-[#292524] mb-1.5">
              Notes (Optional)
            </label>
            <textarea
              id="cust-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Preferences or skin notes"
              className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-[#EAE5E2] text-[#292524] placeholder:text-[#A8A29E] focus:outline-none focus:border-[#C58D87] resize-none"
            />
          </div>
          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="px-4 py-2 text-sm font-medium text-[#57534E] border border-[#EAE5E2] rounded-lg hover:bg-[#F9F7F6]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-sm font-medium text-white bg-[#C58D87] hover:bg-[#B67B75] rounded-lg disabled:opacity-60"
            >
              {saving ? 'Saving...' : editing ? 'Save Changes' : 'Add Customer'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Customer Billing History Modal */}
      <Modal
        open={Boolean(detail) || detailLoading}
        title={detail?.name || 'Customer Billing History'}
        subtitle={detail ? detail.phone : ''}
        onClose={() => setDetail(null)}
        maxWidthClass="max-w-2xl"
      >
        {detailLoading && !detail ? (
          <div className="py-8 text-center text-sm text-[#78716C]">Loading billing history...</div>
        ) : detail ? (
          <div className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="p-4 rounded-lg bg-[#F9F7F6] border border-[#EAE5E2]">
                <p className="text-xs text-[#78716C]">Total Billed</p>
                <p className="font-mono text-lg font-semibold text-[#292524] tabular-nums mt-1">
                  {formatCurrency(detail.total_billed_paise, sym)}
                </p>
              </div>
              <div className="p-4 rounded-lg bg-[#F9F7F6] border border-[#EAE5E2]">
                <p className="text-xs text-[#78716C]">Total Paid</p>
                <p className="font-mono text-lg font-semibold text-[#16A34A] tabular-nums mt-1">
                  {formatCurrency(detail.total_paid_paise, sym)}
                </p>
              </div>
              <div className="p-4 rounded-lg bg-[#F9F7F6] border border-[#EAE5E2]">
                <p className="text-xs text-[#78716C]">Balance Due</p>
                <p className="font-mono text-lg font-semibold text-[#B58B62] tabular-nums mt-1">
                  {formatCurrency(detail.total_balance_paise, sym)}
                </p>
              </div>
            </div>

            {detail.notes && (
              <p className="text-sm text-[#57534E] border-b border-[#EAE5E2] pb-3">
                <span className="font-medium text-[#292524]">Notes: </span>
                {detail.notes}
              </p>
            )}

            <div>
              <h3 className="font-display text-xl font-semibold text-[#292524] mb-3">
                Billing History ({detail.invoices.length})
              </h3>
              {detail.invoices.length === 0 ? (
                <p className="text-sm text-[#78716C]">No bills recorded for this customer yet.</p>
              ) : (
                <div className="divide-y divide-[#EAE5E2] border border-[#EAE5E2] rounded-lg overflow-hidden">
                  {detail.invoices.map((inv) => (
                    <div
                      key={inv.id}
                      className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-white"
                    >
                      <div>
                        <button
                          type="button"
                          onClick={() => {
                            setDetail(null);
                            onNavigate('invoice', inv.id);
                          }}
                          className="font-mono text-xs text-[#B58B62] hover:underline tabular-nums"
                        >
                          {inv.invoice_number}
                        </button>
                        <p className="text-xs text-[#78716C] tabular-nums mt-0.5">
                          {formatDisplayDate(inv.invoice_date)} · {inv.payment_status}
                        </p>
                      </div>
                      <div className="text-right font-mono text-sm tabular-nums">
                        <div className="text-[#292524]">{formatCurrency(inv.total_paise, sym)}</div>
                        {inv.balance_paise > 0 && (
                          <div className="text-xs text-[#B58B62]">
                            Due: {formatCurrency(inv.balance_paise, sym)}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : null}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Customer"
        description={
          deleteTarget
            ? `Are you sure you want to delete "${deleteTarget.name}"? Past invoices will be preserved.`
            : ''
        }
        loading={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void handleDelete()}
      />
    </div>
  );
}
