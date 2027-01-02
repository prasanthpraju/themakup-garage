import type { Invoice, SalonSettings } from '../types';
import { formatCurrency, formatDisplayDate } from '../utils/billing';
import { BrandLogo } from './BrandLogo';

interface InvoiceDocumentProps {
  invoice: Invoice;
  settings: SalonSettings;
}

export function InvoiceDocument({ invoice, settings }: InvoiceDocumentProps) {
  const sym = settings.currency_symbol || '₹';
  const items = invoice.items || [];

  return (
    <article className="invoice-paper-a4 bg-white text-[#292524] mx-auto w-full max-w-[794px] p-8 sm:p-12 rounded-xl border border-[#EAE5E2] shadow-[0_1px_4px_rgba(41,37,36,0.05)]">
      {/* Subtle Muted Rose + Champagne Gold top accent line */}
      <div className="flex h-1 w-full mb-8 overflow-hidden rounded-full" aria-hidden="true">
        <div className="w-2/3 bg-[#C58D87]" />
        <div className="w-1/3 bg-[#B58B62]" />
      </div>

      {/* Header */}
      <header className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-6 pb-7 border-b border-[#EAE5E2]">
        <div className="flex items-start gap-4">
          <BrandLogo
            logoDataUrl={settings.logo_data_url}
            salonName={settings.salon_name}
            size="lg"
          />
          <div>
            <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-wide text-[#292524] leading-none">
              {settings.salon_name}
            </h1>
            <p className="text-sm font-medium text-[#C58D87] mt-1">{settings.brand_tagline}</p>
            <p className="text-xs font-semibold tracking-[0.18em] text-[#B58B62] mt-2">
              {settings.business_type}
            </p>
            <p className="text-xs text-[#78716C] mt-1">{settings.services_tagline}</p>
          </div>
        </div>

        <div className="sm:text-right text-sm space-y-1">
          <p className="font-display text-2xl font-semibold text-[#292524]">Invoice</p>
          <p className="font-mono text-sm font-semibold text-[#292524] tabular-nums">
            {invoice.invoice_number}
          </p>
          <p className="text-xs text-[#78716C] tabular-nums">
            Date: {formatDisplayDate(invoice.invoice_date)}
          </p>
        </div>
      </header>

      {/* Salon & Customer Information */}
      <section className="grid grid-cols-1 sm:grid-cols-2 gap-6 py-6 border-b border-[#EAE5E2] text-sm">
        <div>
          <p className="text-xs font-semibold text-[#B58B62] mb-1.5">Salon Details</p>
          <p className="font-semibold text-[#292524]">
            {settings.salon_name}
            {settings.brand_tagline ? (
              <span className="font-normal text-[#78716C]"> · {settings.brand_tagline}</span>
            ) : null}
          </p>
          {settings.address && (
            <p className="text-[#57534E] mt-1 max-w-xs leading-relaxed">{settings.address}</p>
          )}
          {settings.phone && (
            <p className="text-[#57534E] mt-1 tabular-nums">Phone: {settings.phone}</p>
          )}
          {settings.instagram && (
            <p className="text-[#57534E] mt-0.5">Instagram: {settings.instagram}</p>
          )}
        </div>

        <div className="sm:text-right">
          <p className="text-xs font-semibold text-[#B58B62] mb-1.5">Customer</p>
          <p className="font-semibold text-[#292524] text-base">{invoice.customer_name}</p>
          {invoice.customer_phone && (
            <p className="text-[#57534E] mt-1 font-mono text-xs tabular-nums">
              {invoice.customer_phone}
            </p>
          )}
        </div>
      </section>

      {/* Service Table */}
      <section className="py-6">
        <table className="w-full text-sm border-collapse">
          <thead>
            <tr className="border-b border-[#C58D87]/60 text-[#78716C] text-xs font-semibold">
              <th className="py-3 text-left">Service Name</th>
              <th className="py-3 text-center">Quantity</th>
              <th className="py-3 text-right">Price</th>
              <th className="py-3 text-right">Total</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item, idx) => (
              <tr key={item.id ?? idx} className="border-b border-[#EAE5E2]">
                <td className="py-3.5">
                  <div className="font-medium text-[#292524]">{item.service_name}</div>
                  {item.category && (
                    <div className="text-xs text-[#78716C]">{item.category}</div>
                  )}
                </td>
                <td className="py-3.5 text-center tabular-nums text-[#292524]">{item.quantity}</td>
                <td className="py-3.5 text-right font-mono tabular-nums text-[#57534E]">
                  {formatCurrency(item.unit_price_paise, sym)}
                </td>
                <td className="py-3.5 text-right font-mono font-medium tabular-nums text-[#292524]">
                  {formatCurrency(item.line_total_paise, sym)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {/* Payment Summary */}
      <section className="flex flex-col sm:flex-row justify-between gap-8 pt-2 pb-8 border-b border-[#EAE5E2]">
        <div className="flex-1 text-xs text-[#57534E] space-y-2">
          <div className="space-y-1">
            <p className="font-semibold text-[#B58B62]">Payment Details</p>
            <p>
              Method: <span className="font-medium text-[#292524]">{invoice.payment_method}</span>
            </p>
            <p>
              Status:{' '}
              <span
                className={`font-semibold ${
                  invoice.payment_status === 'Paid'
                    ? 'text-[#16A34A]'
                    : invoice.payment_status === 'Partial'
                      ? 'text-[#B58B62]'
                      : 'text-[#DC2626]'
                }`}
              >
                {invoice.payment_status}
              </span>
            </p>
          </div>
          {invoice.notes && (
            <div className="pt-2">
              <p className="font-semibold text-[#B58B62]">Notes</p>
              <p className="leading-relaxed">{invoice.notes}</p>
            </div>
          )}
        </div>

        <div className="w-full sm:w-72 space-y-2 text-sm">
          <div className="flex justify-between text-[#57534E]">
            <span>Subtotal</span>
            <span className="font-mono tabular-nums text-[#292524]">
              {formatCurrency(invoice.subtotal_paise, sym)}
            </span>
          </div>
          {invoice.discount_paise > 0 && (
            <div className="flex justify-between text-[#57534E]">
              <span>Discount</span>
              <span className="font-mono tabular-nums text-[#292524]">
                -{formatCurrency(invoice.discount_paise, sym)}
              </span>
            </div>
          )}
          <div className="flex justify-between pt-3 border-t border-[#C58D87]/60 text-base font-semibold text-[#292524]">
            <span>Final Amount</span>
            <span className="font-mono tabular-nums">
              {formatCurrency(invoice.total_paise, sym)}
            </span>
          </div>
          <div className="flex justify-between pt-1 text-[#57534E]">
            <span>Amount Received</span>
            <span className="font-mono tabular-nums font-medium text-[#16A34A]">
              {formatCurrency(invoice.amount_paid_paise, sym)}
            </span>
          </div>
          <div className="flex justify-between font-semibold text-[#292524]">
            <span>Balance</span>
            <span className="font-mono tabular-nums">
              {formatCurrency(invoice.balance_paise, sym)}
            </span>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="pt-6 text-center space-y-1">
        <p className="font-display text-xl text-[#292524]">
          {settings.invoice_footer || 'Thank you for visiting MAKEUP GARAGE!'}
        </p>
        <p className="text-xs text-[#78716C]">
          {settings.salon_name} · {settings.brand_tagline}
        </p>
      </footer>
    </article>
  );
}
