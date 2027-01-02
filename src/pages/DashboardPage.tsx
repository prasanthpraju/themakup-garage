import { ArrowRight, FilePlus2, Printer } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { DashboardData, PageRoute, SalonSettings } from '../types';
import { apiRequest } from '../utils/api';
import { formatCurrency, formatDisplayDate } from '../utils/billing';
import { SalesChart } from '../components/SalesChart';

interface DashboardPageProps {
  settings: SalonSettings;
  onNavigate: (route: PageRoute, invoiceId?: number) => void;
  onError: (msg: string) => void;
}

export function DashboardPage({ settings, onNavigate, onError }: DashboardPageProps) {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const sym = settings.currency_symbol || '₹';

  const loadDashboard = async () => {
    setLoading(true);
    try {
      const res = await apiRequest<DashboardData>('/api/dashboard');
      setData(res);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to load dashboard.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadDashboard();
  }, []);

  if (loading && !data) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-9 w-48 rounded bg-[#EAE5E2]" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-24 rounded-xl bg-white border border-[#EAE5E2]" />
          ))}
        </div>
        <div className="h-72 rounded-xl bg-white border border-[#EAE5E2]" />
      </div>
    );
  }

  if (!data) {
    return (
      <div className="rounded-xl bg-white border border-[#EAE5E2] p-10 text-center space-y-3">
        <p className="text-[#292524] font-medium">Unable to load dashboard summary.</p>
        <button
          type="button"
          onClick={() => void loadDashboard()}
          className="px-4 py-2 text-sm font-medium rounded-lg bg-[#C58D87] text-white"
        >
          Retry
        </button>
      </div>
    );
  }

  const { summary } = data;
  const kpis = [
    {
      label: "Today's Sales",
      value: formatCurrency(summary.today_sales_paise, sym),
      accent: true,
    },
    {
      label: "Today's Bills",
      value: String(summary.today_bills_count),
    },
    {
      label: 'Total Customers',
      value: String(summary.total_customers),
    },
    {
      label: 'Monthly Sales',
      value: formatCurrency(summary.month_revenue_paise, sym),
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#292524]">
            Dashboard
          </h1>
          <p className="text-sm text-[#78716C] mt-0.5">
            {settings.salon_name} · {settings.services_tagline}
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('billing')}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-[#C58D87] hover:bg-[#B67B75] text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0"
        >
          <FilePlus2 className="w-4 h-4" />
          New Bill
        </button>
      </div>

      {/* 4 Summary Cards */}
      <section aria-label="Salon summary metrics" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {kpis.map((kpi) => (
          <div
            key={kpi.label}
            className="rounded-xl bg-white border border-[#EAE5E2] shadow-[0_1px_2px_rgba(41,37,36,0.04)] p-5"
          >
            <p className="text-sm text-[#78716C]">{kpi.label}</p>
            <p
              className={`text-2xl sm:text-3xl font-semibold tracking-tight tabular-nums mt-2 ${
                kpi.accent ? 'text-[#C58D87]' : 'text-[#292524]'
              }`}
            >
              {kpi.value}
            </p>
          </div>
        ))}
      </section>

      {/* Today's Sales Overview & Monthly Sales Chart */}
      <section className="rounded-xl bg-white border border-[#EAE5E2] shadow-[0_1px_2px_rgba(41,37,36,0.04)] p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#EAE5E2]">
          <div>
            <h2 className="font-display text-2xl font-semibold text-[#292524]">
              Today&apos;s Sales Overview
            </h2>
            <p className="text-xs text-[#78716C] mt-0.5 tabular-nums">
              Collected today:{' '}
              <span className="font-medium text-[#16A34A]">
                {formatCurrency(summary.today_collected_paise, sym)}
              </span>{' '}
              · Expenses today:{' '}
              <span className="font-medium text-[#292524]">
                {formatCurrency(summary.today_expenses_paise, sym)}
              </span>{' '}
              · Pending balance:{' '}
              <span className="font-medium text-[#B58B62]">
                {formatCurrency(summary.pending_balance_paise, sym)}
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('reports')}
            className="inline-flex items-center gap-1 text-xs font-medium text-[#C58D87] hover:text-[#B67B75] whitespace-nowrap"
          >
            View Reports
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <SalesChart
          data={data.monthly_sales.map((m) => ({
            label: m.label,
            primary_paise: m.sales_paise,
            secondary_paise: m.expenses_paise,
          }))}
          currencySymbol={sym}
          primaryLabel="Monthly Sales"
          secondaryLabel="Expenses"
        />
      </section>

      {/* Recent Bills & Recent Customers */}
      <section className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2 rounded-xl bg-white border border-[#EAE5E2] shadow-[0_1px_2px_rgba(41,37,36,0.04)] overflow-hidden">
          <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-[#EAE5E2]">
            <h2 className="font-display text-2xl font-semibold text-[#292524]">Recent Bills</h2>
            <button
              type="button"
              onClick={() => onNavigate('history')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#C58D87] hover:text-[#B67B75] whitespace-nowrap"
            >
              Billing History
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {data.recent_invoices.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#78716C]">
              No bills yet. Click &ldquo;New Bill&rdquo; to create your first invoice.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-[#78716C] border-b border-[#EAE5E2] bg-[#F9F7F6]">
                    <th className="py-3 px-6 font-medium">Invoice</th>
                    <th className="py-3 px-4 font-medium">Customer</th>
                    <th className="py-3 px-4 font-medium">Date</th>
                    <th className="py-3 px-4 font-medium">Status</th>
                    <th className="py-3 px-6 font-medium text-right">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {data.recent_invoices.map((inv) => (
                    <tr
                      key={inv.id}
                      className="border-b border-[#EAE5E2] last:border-b-0 hover:bg-[#F9F7F6]/70 transition-colors"
                    >
                      <td className="py-3 px-6">
                        <button
                          type="button"
                          onClick={() => onNavigate('invoice', inv.id)}
                          className="inline-flex items-center gap-1.5 font-mono text-xs text-[#B58B62] hover:underline tabular-nums"
                        >
                          {inv.invoice_number}
                          <Printer className="w-3 h-3" />
                        </button>
                      </td>
                      <td className="py-3 px-4 font-medium text-[#292524]">{inv.customer_name}</td>
                      <td className="py-3 px-4 text-[#78716C] tabular-nums whitespace-nowrap">
                        {formatDisplayDate(inv.invoice_date)}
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
                      <td className="py-3 px-6 text-right font-mono text-[#292524] tabular-nums">
                        {formatCurrency(inv.total_paise, sym)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="rounded-xl bg-white border border-[#EAE5E2] shadow-[0_1px_2px_rgba(41,37,36,0.04)] overflow-hidden">
          <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-[#EAE5E2]">
            <h2 className="font-display text-2xl font-semibold text-[#292524]">Recent Customers</h2>
            <button
              type="button"
              onClick={() => onNavigate('customers')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#C58D87] hover:text-[#B67B75] whitespace-nowrap"
            >
              View All
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          {data.recent_customers.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#78716C]">No customers added yet.</div>
          ) : (
            <div className="divide-y divide-[#EAE5E2]">
              {data.recent_customers.map((c) => (
                <div key={c.id} className="px-6 py-3.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#292524] truncate">{c.name}</p>
                    <p className="text-xs text-[#78716C] font-mono tabular-nums truncate">
                      {c.phone}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-sm font-mono text-[#292524] tabular-nums">
                      {formatCurrency(c.total_spent_paise ?? 0, sym)}
                    </p>
                    <p className="text-xs text-[#78716C] tabular-nums">
                      {c.bill_count ?? 0} {(c.bill_count ?? 0) === 1 ? 'bill' : 'bills'}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
