import { Banknote, Eye, Printer, Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { Invoice, SalonSettings } from '../types';
import { apiRequest } from '../utils/api';
import { formatCurrency, formatDisplayDate, getTodayISO } from '../utils/billing';
import { RecordPaymentModal } from '../components/RecordPaymentModal';

interface BillHistoryPageProps {
  settings: SalonSettings;
  onViewInvoice: (invoiceId: number, autoPrint?: boolean) => void;
  onSuccess: (msg: string) => void;
  onError: (msg: string) => void;
}

type DatePreset = 'all' | 'today' | 'week' | 'month' | 'custom';

function getPresetBounds(preset: DatePreset): { from: string; to: string } {
  const today = getTodayISO();
  const now = new Date();
  const fmt = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  if (preset === 'today') return { from: today, to: today };
  if (preset === 'week') {
    const start = new Date(now);
    const diff = now.getDay() === 0 ? 6 : now.getDay() - 1;
    start.setDate(now.getDate() - diff);
    return { from: fmt(start), to: today };
  }
  if (preset === 'month') {
    const start = new Date(now.getFullYear(), now.getMonth(), 1);
    return { from: fmt(start), to: today };
  }
  return { from: '', to: '' };
}

export function BillHistoryPage({
  settings,
  onViewInvoice,
  onSuccess,
  onError,
}: BillHistoryPageProps) {
  const sym = settings.currency_symbol || '₹';
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [datePreset, setDatePreset] = useState<DatePreset>('all');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [payTarget, setPayTarget] = useState<Invoice | null>(null);

  const fetchInvoices = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set('search', search.trim());
      if (datePreset === 'custom') {
        if (customFrom) qs.set('from', customFrom);
        if (customTo) qs.set('to', customTo);
      } else if (datePreset !== 'all') {
        const bounds = getPresetBounds(datePreset);
        if (bounds.from) qs.set('from', bounds.from);
        if (bounds.to) qs.set('to', bounds.to);
      }

      const res = await apiRequest<Invoice[]>(`/api/invoices?${qs.toString()}`);
      setInvoices(res);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to load billing history.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const t = window.setTimeout(() => {
      void fetchInvoices();
    }, 150);
    return () => window.clearTimeout(t);
  }, [search, datePreset, customFrom, customTo]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#292524]">
          Billing History
        </h1>
        <p className="text-sm text-[#78716C] mt-0.5">
          View past invoices, print copies, and record pending payments.
        </p>
      </div>

      {/* Filters */}
      <div className="rounded-xl bg-white border border-[#EAE5E2] shadow-[0_1px_2px_rgba(41,37,36,0.04)] p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#F9F7F6] border border-[#EAE5E2] w-fit">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'today', label: 'Today' },
                { id: 'week', label: 'This Week' },
                { id: 'month', label: 'This Month' },
                { id: 'custom', label: 'Custom Date Range' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setDatePreset(opt.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  datePreset === opt.id
                    ? 'bg-white text-[#292524] shadow-xs'
                    : 'text-[#78716C] hover:text-[#292524]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="relative w-full lg:w-72">
            <Search className="w-4 h-4 text-[#78716C] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search invoice # or customer..."
              aria-label="Search by invoice number or customer name"
              className="w-full pl-9 pr-3 py-2 rounded-lg bg-white border border-[#EAE5E2] text-sm text-[#292524] placeholder:text-[#A8A29E] focus:outline-none focus:border-[#C58D87]"
            />
          </div>
        </div>

        {datePreset === 'custom' && (
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <div className="flex items-center gap-2 text-xs text-[#78716C]">
              <label htmlFor="hist-from">From</label>
              <input
                id="hist-from"
                type="date"
                value={customFrom}
                onChange={(e) => setCustomFrom(e.target.value)}
                className="px-3 py-1.5 rounded-lg bg-white border border-[#EAE5E2] text-sm text-[#292524] focus:outline-none focus:border-[#C58D87]"
              />
            </div>
            <div className="flex items-center gap-2 text-xs text-[#78716C]">
              <label htmlFor="hist-to">To</label>
              <input
                id="hist-to"
                type="date"
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
                className="px-3 py-1.5 rounded-lg bg-white border border-[#EAE5E2] text-sm text-[#292524] focus:outline-none focus:border-[#C58D87]"
              />
            </div>
          </div>
        )}
      </div>

      {/* Table */}
      <div className="rounded-xl bg-white border border-[#EAE5E2] shadow-[0_1px_2px_rgba(41,37,36,0.04)] overflow-hidden">
        {loading ? (
          <div className="p-8 space-y-3 animate-pulse">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="h-11 rounded bg-[#F9F7F6]" />
            ))}
          </div>
        ) : invoices.length === 0 ? (
          <div className="p-12 text-center space-y-1">
            <p className="text-[#292524] font-medium">No invoices found.</p>
            <p className="text-sm text-[#78716C]">Try changing your date filter or search.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-[#78716C] border-b border-[#EAE5E2] bg-[#F9F7F6]">
                  <th className="py-3 px-6 font-medium">Invoice Number</th>
                  <th className="py-3 px-4 font-medium">Date</th>
                  <th className="py-3 px-4 font-medium">Customer</th>
                  <th className="py-3 px-4 font-medium text-right">Total</th>
                  <th className="py-3 px-4 font-medium text-right">Paid</th>
                  <th className="py-3 px-4 font-medium text-right">Balance</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-6 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {invoices.map((inv) => (
                  <tr
                    key={inv.id}
                    className="border-b border-[#EAE5E2] last:border-b-0 hover:bg-[#F9F7F6]/70 transition-colors"
                  >
                    <td className="py-3 px-6 font-mono text-xs text-[#B58B62] tabular-nums whitespace-nowrap">
                      {inv.invoice_number}
                    </td>
                    <td className="py-3 px-4 text-[#57534E] tabular-nums whitespace-nowrap">
                      {formatDisplayDate(inv.invoice_date)}
                    </td>
                    <td className="py-3 px-4 font-medium text-[#292524]">{inv.customer_name}</td>
                    <td className="py-3 px-4 text-right font-mono text-[#292524] tabular-nums">
                      {formatCurrency(inv.total_paise, sym)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-[#57534E] tabular-nums">
                      {formatCurrency(inv.amount_paid_paise, sym)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-[#292524]">
                      {formatCurrency(inv.balance_paise, sym)}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`text-xs font-medium ${
                          inv.payment_status === 'Paid'
                            ? 'text-[#16A34A]'
                            : inv.payment_status === 'Partial'
                              ? 'text-[#B58B62]'
                              : 'text-[#DC2626]'
                        }`}
                      >
                        {inv.payment_status}
                      </span>
                    </td>
                    <td className="py-3 px-6 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onViewInvoice(inv.id, false)}
                          title="View"
                          aria-label={`View invoice ${inv.invoice_number}`}
                          className="p-2 rounded-lg text-[#78716C] hover:text-[#292524] hover:bg-[#F9F7F6]"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onViewInvoice(inv.id, true)}
                          title="Print"
                          aria-label={`Print invoice ${inv.invoice_number}`}
                          className="p-2 rounded-lg text-[#78716C] hover:text-[#C58D87] hover:bg-[#F7EEEC]"
                        >
                          <Printer className="w-4 h-4" />
                        </button>
                        {inv.balance_paise > 0 && (
                          <button
                            type="button"
                            onClick={() => setPayTarget(inv)}
                            title="Record Payment"
                            aria-label={`Record payment for ${inv.invoice_number}`}
                            className="p-2 rounded-lg text-[#B58B62] hover:bg-[#F6F0E9]"
                          >
                            <Banknote className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <RecordPaymentModal
        invoice={payTarget}
        currencySymbol={sym}
        onClose={() => setPayTarget(null)}
        onSuccess={(updated) => {
          setPayTarget(null);
          onSuccess(`Recorded payment for ${updated.invoice_number}.`);
          void fetchInvoices();
        }}
        onError={onError}
      />
    </div>
  );
}
