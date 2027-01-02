import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateBillTotals,
  canonicalPhoneKey,
  derivePaymentStatus,
  escapeCsvCell,
  extractIndianMobileDigits,
  formatCurrency,
  formatIndianMobile,
  formatInvoiceNumber,
  fromPaise,
  isValidIndianMobile,
  normalizePhone,
  toPaise,
  toStoredIndianMobile,
} from './billing';

test('toPaise and fromPaise handle decimals cleanly without floating point drift', () => {
  assert.equal(toPaise(199.99), 19999);
  assert.equal(toPaise('1250.5'), 125050);
  assert.equal(toPaise('invalid'), 0);
  assert.equal(fromPaise(125050), 1250.5);
});

test('formatCurrency formats INR amounts cleanly', () => {
  assert.equal(formatCurrency(150000, '₹'), '₹1,500');
  assert.equal(formatCurrency(12550, '₹'), '₹125.50');
  assert.equal(formatCurrency(0, '₹'), '₹0');
});

test('calculateBillTotals computes subtotal, discount, final total and paid status', () => {
  const result = calculateBillTotals({
    items: [
      { unit_price_paise: 80000, quantity: 1 },
      { unit_price_paise: 150000, quantity: 2 },
    ],
    discount_paise: 30000,
    requested_status: 'Paid',
  });
  assert.equal(result.subtotal_paise, 380000);
  assert.equal(result.discount_paise, 30000);
  assert.equal(result.total_paise, 350000);
  assert.equal(result.amount_paid_paise, 350000);
  assert.equal(result.balance_paise, 0);
  assert.equal(result.payment_status, 'Paid');
});

test('calculateBillTotals clamps discount to subtotal and computes partial balance', () => {
  const partial = calculateBillTotals({
    items: [{ unit_price_paise: 500000, quantity: 1 }],
    discount_paise: 50000,
    requested_status: 'Partial',
    amount_paid_paise: 200000,
  });
  assert.equal(partial.total_paise, 450000);
  assert.equal(partial.amount_paid_paise, 200000);
  assert.equal(partial.balance_paise, 250000);
  assert.equal(partial.payment_status, 'Partial');

  const overDiscount = calculateBillTotals({
    items: [{ unit_price_paise: 10000, quantity: 1 }],
    discount_paise: 99999,
    requested_status: 'Unpaid',
  });
  assert.equal(overDiscount.discount_paise, 10000);
  assert.equal(overDiscount.total_paise, 0);
  assert.equal(overDiscount.payment_status, 'Paid');
});

test('calculateBillTotals handles unpaid and auto-upgrade from partial to paid', () => {
  const unpaid = calculateBillTotals({
    items: [{ unit_price_paise: 120000, quantity: 1 }],
    discount_paise: 0,
    requested_status: 'Unpaid',
  });
  assert.equal(unpaid.amount_paid_paise, 0);
  assert.equal(unpaid.balance_paise, 120000);
  assert.equal(unpaid.payment_status, 'Unpaid');

  const fullPartial = calculateBillTotals({
    items: [{ unit_price_paise: 120000, quantity: 1 }],
    discount_paise: 0,
    requested_status: 'Partial',
    amount_paid_paise: 150000,
  });
  assert.equal(fullPartial.amount_paid_paise, 120000);
  assert.equal(fullPartial.balance_paise, 0);
  assert.equal(fullPartial.payment_status, 'Paid');
});

test('derivePaymentStatus returns accurate status', () => {
  assert.equal(derivePaymentStatus(10000, 0), 'Unpaid');
  assert.equal(derivePaymentStatus(10000, 4000), 'Partial');
  assert.equal(derivePaymentStatus(10000, 10000), 'Paid');
  assert.equal(derivePaymentStatus(10000, 12000), 'Paid');
});

test('normalizePhone, formatInvoiceNumber, and escapeCsvCell work safely', () => {
  assert.equal(normalizePhone(' +91 98765-43210 '), '+919876543210');
  assert.equal(formatInvoiceNumber(2026, 7), 'MG-2026-0007');
  assert.equal(escapeCsvCell('Bridal, Makeup'), '"Bridal, Makeup"');
  assert.equal(escapeCsvCell('=SUM(A1:A2)'), "'=SUM(A1:A2)");
});

test('Indian mobile validation and normalization match duplicate formats consistently', () => {
  assert.equal(extractIndianMobileDigits('9876543210'), '9876543210');
  assert.equal(extractIndianMobileDigits('+91 98765 43210'), '9876543210');
  assert.equal(extractIndianMobileDigits('91-9876543210'), '9876543210');
  assert.equal(extractIndianMobileDigits('09876543210'), '9876543210');

  assert.equal(isValidIndianMobile('5123456789'), false);
  assert.equal(isValidIndianMobile('98765'), false);
  assert.equal(isValidIndianMobile('9876543210123'), false);
  assert.equal(isValidIndianMobile('abcdefghij'), false);
  assert.equal(isValidIndianMobile('6000000001'), true);

  assert.equal(toStoredIndianMobile('98765 43210'), '+919876543210');
  assert.equal(formatIndianMobile('+919876543210'), '+91 98765 43210');
  assert.equal(canonicalPhoneKey('+91 98765-43210'), canonicalPhoneKey('09876543210'));
  assert.equal(canonicalPhoneKey('9876543210'), '9876543210');
});
