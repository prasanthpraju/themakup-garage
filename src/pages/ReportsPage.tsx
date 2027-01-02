import { Download } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { ReportsData, SalonSettings } from '../types';
import { apiRequest } from '../utils/api';
import { downloadCsv, formatCurrency, fromPaise, getTodayISO } from '../utils/billing';
import { SalesChart } from '../components/SalesChart';

interface ReportsPageProps {
  settings: SalonSettings;
  onError: (msg: string) => void;
}

function getMonthStartISO(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
}

export function ReportsPage({ settings, onError }: ReportsPageProps) {
  const sym = settings.currency_symbol || '₹';
  const [fromDate, setFromDate] = useState(getMonthStartISO());
  const [toDate, setToDate] = useState(getTodayISO());
  const [data, setData] = useState<ReportsData | null>(null);
  const [loading, setLoading] = useState(true);

  const loadReports = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ from: fromDate, to: toDate });
      const res = await apiRequest<ReportsData>(`/api/reports?${qs.toString()}`);
      setData(res);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to load reports.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadReports();
  }, [fromDate, toDate]);

  const exportSalesCsv = () => {
    if (!data) return;
    downloadCsv(
      `makeup-garage-sales-${fromDate}-to-${toDate}.csv`,
      [
        'Invoice Number',
        'Date',
        'Customer Name',
        'Phone',
        'Subtotal',
        'Discount',
        'Total',
        'Paid',
        'Balance',
        'Payment Method',
        'Status',
      ],
      data.sales_records.map((r) => [
        r.invoice_number,
        r.invoice_date,
        r.customer_name,
        r.customer_phone,
        fromPaise(r.subtotal_paise),
        fromPaise(r.discount_paise),
        fromPaise(r.total_paise),
        fromPaise(r.amount_paid_paise),
        fromPaise(r.balance_paise),
        r.payment_method,
        r.payment_status,
      ]),
    );
  };

  const exportExpensesCsv = () => {
    if (!data) return;
    downloadCsv(
      `makeup-garage-expenses-${fromDate}-to-${toDate}.csv`,
      ['Date', 'Expense Name', 'Category', 'Amount'],
      data.expense_records.map((e) => [
        e.expense_date,
        e.title,
        e.category,
        fromPaise(e.amount_paise),
      ]),
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#292524]">
            Reports
          </h1>
          <p className="text-sm text-[#78716C] mt-0.5">
            Simple sales, expenses, outstanding payments, and popular services.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!data || data.sales_records.length === 0}
            onClick={exportSalesCsv}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#C58D87] hover:bg-[#B67B75] text-white text-xs font-medium disabled:opacity-40 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export Sales CSV
          </button>
          <button
            type="button"
            disabled={!data || data.expense_records.length === 0}
            onClick={exportExpensesCsv}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[#EAE5E2] bg-white text-[#292524] hover:bg-[#F9F7F6] text-xs font-medium disabled:opacity-40 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export Expenses CSV
          </button>
        </div>
      </div>

      {/* Date Range */}
      <div className="rounded-xl bg-white border border-[#EAE5E2] shadow-[0_1px_2px_rgba(41,37,36,0.04)] p-4 flex flex-wrap items-center gap-4">
        <div className="flex items-center gap-2 text-xs text-[#78716C]">
          <label htmlFor="rep-from">From</label>
          <input
            id="rep-from"
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="px-3 py-1.5 rounded-lg bg-white border border-[#EAE5E2] text-sm text-[#292524] focus:outline-none focus:border-[#C58D87]"
          />
        </div>
        <div className="flex items-center gap-2 text-xs text-[#78716C]">
          <label htmlFor="rep-to">To</label>
          <input
            id="rep-to"
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="px-3 py-1.5 rounded-lg bg-white border border-[#EAE5E2] text-sm text-[#292524] focus:outline-none focus:border-[#C58D87]"
          />
        </div>
      </div>

      {loading && !data ? (
        <div className="space-y-4 animate-pulse">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="h-24 rounded-xl bg-white border border-[#EAE5E2]" />
            ))}
          </div>
          <div className="h-72 rounded-xl bg-white border border-[#EAE5E2]" />
        </div>
      ) : data ? (
        <>
          {/* 5 Requested Simple KPIs */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            <div className="rounded-xl bg-white border border-[#EAE5E2] shadow-[0_1px_2px_rgba(41,37,36,0.04)] p-5">
              <p className="text-xs text-[#78716C]">Daily Sales</p>
              <p className="text-2xl font-semibold tracking-tight text-[#292524] tabular-nums mt-1.5">
                {formatCurrency(data.summary.daily_sales_paise, sym)}
              </p>
            </div>
            <div className="rounded-xl bg-white border border-[#EAE5E2] shadow-[0_1px_2px_rgba(41,37,36,0.04)] p-5">
              <p className="text-xs text-[#78716C]">Monthly Sales</p>
              <p className="text-2xl font-semibold tracking-tight text-[#C58D87] tabular-nums mt-1.5">
                {formatCurrency(data.summary.monthly_sales_paise, sym)}
              </p>
            </div>
            <div className="rounded-xl bg-white border border-[#EAE5E2] shadow-[0_1px_2px_rgba(41,37,36,0.04)] p-5">
              <p className="text-xs text-[#78716C]">Total Bills</p>
              <p className="text-2xl font-semibold tracking-tight text-[#292524] tabular-nums mt-1.5">
                {data.summary.invoice_count}
              </p>
            </div>
            <div className="rounded-xl bg-white border border-[#EAE5E2] shadow-[0_1px_2px_rgba(41,37,36,0.04)] p-5">
              <p className="text-xs text-[#78716C]">Total Expenses</p>
              <p className="text-2xl font-semibold tracking-tight text-[#292524] tabular-nums mt-1.5">
                {formatCurrency(data.summary.range_expenses_paise, sym)}
              </p>
            </div>
            <div className="rounded-xl bg-white border border-[#EAE5E2] shadow-[0_1px_2px_rgba(41,37,36,0.04)] p-5">
              <p className="text-xs text-[#78716C]">Outstanding Payments</p>
              <p className="text-2xl font-semibold tracking-tight text-[#B58B62] tabular-nums mt-1.5">
                {formatCurrency(data.summary.outstanding_payments_paise ?? 0, sym)}
              </p>
            </div>
          </div>

          {/* Chart */}
          <div className="rounded-xl bg-white border border-[#EAE5E2] shadow-[0_1px_2px_rgba(41,37,36,0.04)] p-6">
            <h2 className="font-display text-2xl font-semibold text-[#292524] mb-4">
              Sales &amp; Expenses Overview
            </h2>
            <SalesChart
              data={data.daily_series.map((d) => ({
                label: d.label,
                primary_paise: d.sales_paise,
                secondary_paise: d.expenses_paise,
              }))}
              currencySymbol={sym}
              primaryLabel="Sales"
              secondaryLabel="Expenses"
              emptyMessage="No transactions recorded between these dates."
            />
          </div>

          {/* Most Popular Services */}
          <div className="rounded-xl bg-white border border-[#EAE5E2] shadow-[0_1px_2px_rgba(41,37,36,0.04)] overflow-hidden">
            <div className="px-6 py-4 border-b border-[#EAE5E2]">
              <h2 className="font-display text-2xl font-semibold text-[#292524]">
                Most Popular Services
              </h2>
            </div>
            {data.popular_services.length === 0 ? (
              <p className="p-8 text-center text-sm text-[#78716C]">
                No services billed in this date range.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs text-[#78716C] border-b border-[#EAE5E2] bg-[#F9F7F6]">
                      <th className="py-3 px-6 font-medium">Service</th>
                      <th className="py-3 px-4 font-medium">Category</th>
                      <th className="py-3 px-4 font-medium text-right">Quantity Sold</th>
                      <th className="py-3 px-6 font-medium text-right">Revenue</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.popular_services.map((s) => (
                      <tr
                        key={`${s.service_name}-${s.category}`}
                        className="border-b border-[#EAE5E2] last:border-b-0"
                      >
                        <td className="py-3 px-6 text-[#292524] font-medium">{s.service_name}</td>
                        <td className="py-3 px-4 text-[#57534E]">{s.category}</td>
                        <td className="py-3 px-4 text-right font-mono text-[#57534E] tabular-nums">
                          {s.quantity}
                        </td>
                        <td className="py-3 px-6 text-right font-mono font-medium text-[#292524] tabular-nums">
                          {formatCurrency(s.revenue_paise, sym)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      ) : null}
    </div>
  );
}
