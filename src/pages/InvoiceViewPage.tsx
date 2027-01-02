import { ArrowLeft, Banknote, Printer } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { Invoice, SalonSettings } from '../types';
import { apiRequest } from '../utils/api';
import { InvoiceDocument } from '../components/InvoiceDocument';
import { RecordPaymentModal } from '../components/RecordPaymentModal';

interface InvoiceViewPageProps {
  invoiceId: number;
  settings: SalonSettings;
  autoPrint?: boolean;
  onBack: () => void;
  onSuccess: (msg: string) => void;
  onError: (msg: string) => void;
}

export function InvoiceViewPage({
  invoiceId,
  settings,
  autoPrint = false,
  onBack,
  onSuccess,
  onError,
}: InvoiceViewPageProps) {
  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [loading, setLoading] = useState(true);
  const [payModalOpen, setPayModalOpen] = useState(false);

  const loadInvoice = async () => {
    setLoading(true);
    try {
      const res = await apiRequest<Invoice>(`/api/invoices/${invoiceId}`);
      setInvoice(res);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to load invoice.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadInvoice();
  }, [invoiceId]);

  useEffect(() => {
    if (autoPrint && invoice) {
      const timer = window.setTimeout(() => {
        window.print();
      }, 450);
      return () => window.clearTimeout(timer);
    }
  }, [autoPrint, invoice]);

  if (loading && !invoice) {
    return (
      <div className="py-16 text-center text-sm text-[#78716C]">Loading invoice preview...</div>
    );
  }

  if (!invoice) {
    return (
      <div className="rounded-xl bg-white border border-[#EAE5E2] p-10 text-center space-y-4">
        <p className="text-[#292524]">Invoice not found.</p>
        <button
          type="button"
          onClick={onBack}
          className="px-4 py-2 rounded-lg bg-[#C58D87] text-white text-sm font-medium"
        >
          Back to Billing History
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm text-[#57534E] hover:text-[#292524] w-fit"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Billing History
        </button>

        <div className="flex flex-wrap items-center gap-2.5">
          {invoice.balance_paise > 0 && (
            <button
              type="button"
              onClick={() => setPayModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[#B58B62] text-[#B58B62] hover:bg-[#F6F0E9] text-sm font-medium"
            >
              <Banknote className="w-4 h-4" />
              Record Payment
            </button>
          )}
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-[#C58D87] hover:bg-[#B67B75] text-white text-sm font-medium"
          >
            <Printer className="w-4 h-4" />
            Print Invoice / Save PDF
          </button>
        </div>
      </div>

      <div className="print-only-container py-2">
        <InvoiceDocument invoice={invoice} settings={settings} />
      </div>

      <RecordPaymentModal
        invoice={payModalOpen ? invoice : null}
        currencySymbol={settings.currency_symbol || '₹'}
        onClose={() => setPayModalOpen(false)}
        onSuccess={(updated) => {
          setInvoice(updated);
          setPayModalOpen(false);
          onSuccess(`Payment recorded for ${updated.invoice_number}.`);
        }}
        onError={onError}
      />
    </div>
  );
}
