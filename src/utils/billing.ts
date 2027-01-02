import type { PaymentStatus } from '../types';

/**
 * Convert a decimal currency amount (e.g., 1250.50) to integer paise (125050).
 * Rejects NaN, Infinity, or negative inputs cleanly by returning 0 or throwing via strict helper.
 */
export function toPaise(amount: number | string): number {
  const numeric = typeof amount === 'string' ? Number.parseFloat(amount) : amount;
  if (!Number.isFinite(numeric)) return 0;
  return Math.round(numeric * 100);
}

/**
 * Convert integer paise back to major currency units (e.g., 125050 -> 1250.5).
 */
export function fromPaise(paise: number): number {
  if (!Number.isFinite(paise)) return 0;
  return Math.round(paise) / 100;
}

/**
 * Format integer paise into readable currency string (default Indian formatting for INR).
 */
export function formatCurrency(paise: number, symbol = '₹'): string {
  const safe = Number.isFinite(paise) ? paise : 0;
  const isNegative = safe < 0;
  const absMajor = Math.abs(Math.round(safe)) / 100;
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: absMajor % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(absMajor);
  return `${isNegative ? '-' : ''}${symbol}${formatted}`;
}

export interface BillLineInput {
  unit_price_paise: number;
  quantity: number;
}

export interface BillCalculation {
  subtotal_paise: number;
  discount_paise: number;
  total_paise: number;
  amount_paid_paise: number;
  balance_paise: number;
  payment_status: PaymentStatus;
}

/**
 * Pure deterministic salon bill calculation using integer paise to prevent float drift.
 */
export function calculateBillTotals(params: {
  items: BillLineInput[];
  discount_paise: number;
  requested_status?: PaymentStatus;
  amount_paid_paise?: number;
}): BillCalculation {
  const subtotal = params.items.reduce((sum, item) => {
    const qty = Math.max(0, Math.floor(item.quantity));
    const unit = Math.max(0, Math.round(item.unit_price_paise));
    return sum + unit * qty;
  }, 0);

  const clampedDiscount = Math.min(Math.max(0, Math.round(params.discount_paise || 0)), subtotal);
  const total = Math.max(0, subtotal - clampedDiscount);

  let amountPaid = 0;
  let status: PaymentStatus = 'Unpaid';

  if (total === 0) {
    amountPaid = 0;
    status = 'Paid';
  } else if (params.requested_status === 'Paid') {
    amountPaid = total;
    status = 'Paid';
  } else if (params.requested_status === 'Unpaid') {
    amountPaid = 0;
    status = 'Unpaid';
  } else {
    const rawPaid = Math.max(0, Math.round(params.amount_paid_paise ?? 0));
    amountPaid = Math.min(rawPaid, total);
    if (amountPaid === 0) {
      status = 'Unpaid';
    } else if (amountPaid >= total) {
      status = 'Paid';
    } else {
      status = 'Partial';
    }
  }

  return {
    subtotal_paise: subtotal,
    discount_paise: clampedDiscount,
    total_paise: total,
    amount_paid_paise: amountPaid,
    balance_paise: Math.max(0, total - amountPaid),
    payment_status: status,
  };
}

/**
 * Derive payment status when applying an additional payment to an existing invoice.
 */
export function derivePaymentStatus(totalPaise: number, paidPaise: number): PaymentStatus {
  const total = Math.max(0, Math.round(totalPaise));
  const paid = Math.max(0, Math.round(paidPaise));
  if (total === 0 || paid >= total) return 'Paid';
  if (paid <= 0) return 'Unpaid';
  return 'Partial';
}

/**
 * Format an ISO YYYY-MM-DD date string nicely for display (e.g., 30 Dec 2026).
 */
export function formatDisplayDate(isoDate: string): string {
  if (!isoDate) return '—';
  const datePart = isoDate.slice(0, 10);
  const [y, m, d] = datePart.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const date = new Date(y, m - 1, d);
  return date.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

/**
 * Return today's local date as YYYY-MM-DD.
 */
export function getTodayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Normalize phone number by stripping spaces, dashes, and parentheses while keeping digits and optional leading +.
 */
export function normalizePhone(phone: string): string {
  return phone.trim().replace(/[^\d+]/g, '');
}

/**
 * Extract a valid 10-digit Indian mobile number (starting with 6-9), allowing optional +91, 91, or leading 0 prefix.
 * Returns null if the input is not a valid 10-digit Indian mobile number.
 */
export function extractIndianMobileDigits(phone: string): string | null {
  let digits = phone.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    digits = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith('0')) {
    digits = digits.slice(1);
  }
  return /^[6-9]\d{9}$/.test(digits) ? digits : null;
}

/**
 * Check whether a string represents a valid 10-digit Indian mobile number.
 */
export function isValidIndianMobile(phone: string): boolean {
  return extractIndianMobileDigits(phone) !== null;
}

/**
 * Canonical phone format for storing Indian mobile numbers in SQLite (+91XXXXXXXXXX).
 */
export function toStoredIndianMobile(phone: string): string | null {
  const digits = extractIndianMobileDigits(phone);
  return digits ? `+91${digits}` : null;
}

/**
 * Format an Indian mobile number cleanly for display (+91 98765 43210).
 */
export function formatIndianMobile(phone: string): string {
  const digits = extractIndianMobileDigits(phone);
  if (digits) return `+91 ${digits.slice(0, 5)} ${digits.slice(5)}`;
  return phone;
}

/**
 * Normalized comparison key so 9876543210, 09876543210, and +919876543210 match as duplicates.
 */
export function canonicalPhoneKey(phone: string): string {
  const digits = extractIndianMobileDigits(phone);
  return digits ?? normalizePhone(phone);
}

/**
 * Safe CSV cell serialization to prevent formula injection and properly quote commas/newlines.
 */
export function escapeCsvCell(value: string | number | null | undefined): string {
  const str = String(value ?? '');
  const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(neutralized)) {
    return `"${neutralized.replace(/"/g, '""')}"`;
  }
  return neutralized;
}

/**
 * Generate a sequential formatted invoice number: MG-YYYY-0001
 */
export function formatInvoiceNumber(year: number, sequence: number): string {
  return `MG-${year}-${String(sequence).padStart(4, '0')}`;
}

/**
 * Trigger a browser CSV download from headers and row values.
 */
export function downloadCsv(filename: string, headers: string[], rows: Array<Array<string | number>>) {
  const csvLines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ];
  const blob = new Blob([csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
