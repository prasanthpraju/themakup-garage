import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { Invoice, PaymentMethod } from '../types';
import { paymentService } from '../services/payment.service';
import { formatCurrency, fromPaise, getTodayISO, toPaise } from '../utils/billing';
import { Modal } from './Modal';

interface RecordPaymentModalProps {
  invoice: Invoice | null;
  currencySymbol: string;
  onClose: () => void;
  onSuccess: (updatedInvoice: Invoice) => void;
  onError: (msg: string) => void;
}

const METHODS: PaymentMethod[] = ['Cash', 'UPI', 'Card'];

export function RecordPaymentModal({
  invoice,
  currencySymbol,
  onClose,
  onSuccess,
  onError,
}: RecordPaymentModalProps) {
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('UPI');
  const [date, setDate] = useState(getTodayISO());
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const submittingRef = useRef(false);
  const idempotencyKeyRef = useRef<string>('');

  useEffect(() => {
    if (invoice) {
      setAmount(String(fromPaise(invoice.balance_paise)));
      setMethod(invoice.payment_method === 'Bank Transfer' ? 'UPI' : invoice.payment_method);
      setDate(getTodayISO());
      setNotes('');
      idempotencyKeyRef.current = `pay-${invoice.id}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    }
  }, [invoice]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!invoice || submittingRef.current) return;

    const amountPaise = toPaise(amount);
    if (amountPaise <= 0) {
      onError('Please enter a payment amount greater than zero.');
      return;
    }
    if (amountPaise > invoice.balance_paise) {
      onError('Payment amount cannot exceed the remaining balance due.');
      return;
    }

    submittingRef.current = true;
    setSaving(true);
    try {
      const res = await paymentService.record(
        {
          invoice_id: invoice.id,
          amount_paise: amountPaise,
          method,
          payment_date: date,
          notes,
        },
        idempotencyKeyRef.current,
      );
      onSuccess(res.invoice);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to record payment.');
    } finally {
      submittingRef.current = false;
      setSaving(false);
    }
  };

  return (
    <Modal
      open={Boolean(invoice)}
      title="Record Payment"
      subtitle={invoice ? `${invoice.invoice_number} · ${invoice.customer_name}` : ''}
      onClose={onClose}
      maxWidthClass="max-w-md"
    >
      {invoice && (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="flex items-center justify-between py-3 px-4 rounded-lg bg-[#F9F7F6] border border-[#EAE5E2] text-sm">
            <span className="text-[#78716C]">Remaining Balance Due</span>
            <span className="font-mono font-semibold text-[#292524] tabular-nums">
              {formatCurrency(invoice.balance_paise, currencySymbol)}
            </span>
          </div>

          <div>
            <label htmlFor="pay-amount" className="block text-sm font-medium text-[#292524] mb-1.5">
              Amount Received ({currencySymbol})
            </label>
            <input
              id="pay-amount"
              type="number"
              step="0.01"
              min="0.01"
              max={fromPaise(invoice.balance_paise)}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              required
              className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-[#EAE5E2] text-[#292524] font-mono tabular-nums focus:outline-none focus:border-[#C58D87]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="pay-method" className="block text-sm font-medium text-[#292524] mb-1.5">
                Payment Method
              </label>
              <select
                id="pay-method"
                value={method}
                onChange={(e) => setMethod(e.target.value as PaymentMethod)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-[#EAE5E2] text-[#292524] focus:outline-none focus:border-[#C58D87]"
              >
                {METHODS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="pay-date" className="block text-sm font-medium text-[#292524] mb-1.5">
                Payment Date
              </label>
              <input
                id="pay-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                required
                className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-[#EAE5E2] text-[#292524] focus:outline-none focus:border-[#C58D87]"
              />
            </div>
          </div>

          <div>
            <label htmlFor="pay-notes" className="block text-sm font-medium text-[#292524] mb-1.5">
              Notes (Optional)
            </label>
            <input
              id="pay-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Balance received via UPI"
              className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-[#EAE5E2] text-[#292524] placeholder:text-[#A8A29E] focus:outline-none focus:border-[#C58D87]"
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-[#57534E] border border-[#EAE5E2] rounded-lg hover:bg-[#F9F7F6]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-sm font-medium text-white bg-[#C58D87] hover:bg-[#B67B75] rounded-lg disabled:opacity-60"
            >
              {saving ? 'Saving...' : 'Save Payment'}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
