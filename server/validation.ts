import { z } from 'zod';

export const serviceCategorySchema = z.enum(['Hair', 'Skin', 'Makeup', 'Nails']);
export const serviceStatusSchema = z.enum(['active', 'inactive']);
export const paymentMethodSchema = z.enum(['Cash', 'UPI', 'Card', 'Bank Transfer']);
export const paymentStatusSchema = z.enum(['Paid', 'Partial', 'Unpaid']);
export const expenseCategorySchema = z.enum([
  'Rent',
  'Electricity',
  'Products',
  'Salary',
  'Maintenance',
  'Other',
]);

const isoDateRegex = /^\d{4}-\d{2}-\d{2}$/;

export const setupAdminSchema = z.object({
  username: z.string().trim().min(3, 'Username must be at least 3 characters').max(40),
  password: z.string().min(6, 'Password must be at least 6 characters').max(128),
  display_name: z.string().trim().min(1).max(60).optional(),
});

export const loginSchema = z.object({
  username: z.string().trim().min(1, 'Username is required').max(60),
  password: z.string().min(1, 'Password is required').max(128),
});

export const serviceSchema = z.object({
  name: z.string().trim().min(1, 'Service name is required').max(100),
  category: serviceCategorySchema,
  description: z.string().trim().max(400).optional().default(''),
  price_paise: z.number().int().min(0, 'Price must be non-negative').max(100_000_000),
  status: serviceStatusSchema.optional().default('active'),
});

export const customerSchema = z.object({
  name: z.string().trim().min(1, 'Customer name is required').max(100),
  phone: z.string().trim().min(6, 'Valid phone number is required').max(25),
  email: z.string().trim().max(120).optional().default(''),
  address: z.string().trim().max(300).optional().default(''),
  notes: z.string().trim().max(500).optional().default(''),
});

export const invoiceItemInputSchema = z.object({
  service_id: z.number().int().positive().nullable().optional(),
  service_name: z.string().trim().min(1, 'Service name is required').max(120).optional(),
  category: z.string().trim().max(40).optional().default(''),
  quantity: z.number().int().min(1, 'Quantity must be at least 1').max(100),
  unit_price_paise: z.number().int().min(0).max(100_000_000).optional(),
});

export const createInvoiceSchema = z.object({
  invoice_date: z.string().regex(isoDateRegex, 'Invalid date format (YYYY-MM-DD)'),
  customer_id: z.number().int().positive().nullable().optional(),
  customer_name: z.string().trim().min(1, 'Customer name is required').max(100),
  customer_phone: z.string().trim().max(25).optional().default(''),
  items: z.array(invoiceItemInputSchema).min(1, 'Select at least one service'),
  discount_paise: z.number().int().min(0, 'Discount cannot be negative').max(100_000_000).default(0),
  payment_method: paymentMethodSchema,
  payment_status: paymentStatusSchema,
  amount_paid_paise: z.number().int().min(0, 'Amount paid cannot be negative').max(100_000_000).optional().default(0),
  notes: z.string().trim().max(500).optional().default(''),
});

export const updateInvoiceSchema = z.object({
  invoice_date: z.string().regex(isoDateRegex, 'Invalid date format (YYYY-MM-DD)').optional(),
  customer_id: z.number().int().positive().nullable().optional(),
  customer_name: z.string().trim().min(1).max(100).optional(),
  customer_phone: z.string().trim().max(25).optional(),
  items: z.array(invoiceItemInputSchema).min(1).optional(),
  discount_paise: z.number().int().min(0).max(100_000_000).optional(),
  payment_method: paymentMethodSchema.optional(),
  notes: z.string().trim().max(500).optional(),
});

export const createPaymentSchema = z.object({
  invoice_id: z.number().int().positive('Invoice ID is required'),
  amount_paise: z.number().int().positive('Payment amount must be greater than zero').max(100_000_000),
  method: paymentMethodSchema,
  payment_date: z.string().regex(isoDateRegex, 'Invalid date format (YYYY-MM-DD)'),
  notes: z.string().trim().max(300).optional().default(''),
  idempotency_key: z.string().trim().min(8).max(128).optional(),
});

export const expenseSchema = z.object({
  title: z.string().trim().min(1, 'Expense title is required').max(120),
  category: expenseCategorySchema,
  amount_paise: z.number().int().positive('Amount must be greater than zero').max(100_000_000),
  expense_date: z.string().regex(isoDateRegex, 'Invalid date format (YYYY-MM-DD)'),
  description: z.string().trim().max(500).optional().default(''),
});

const safeLogoUrlSchema = z
  .string()
  .max(700_000, 'Logo file is too large')
  .refine((val) => {
    if (!val) return true;
    if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(val)) return true;
    try {
      const parsed = new URL(val);
      return parsed.protocol === 'https:' || parsed.protocol === 'http:';
    } catch {
      return false;
    }
  }, 'Logo must be a valid image upload or http/https URL');

export const settingsSchema = z.object({
  salon_name: z.string().trim().min(1, 'Salon name is required').max(80),
  brand_tagline: z.string().trim().max(80).optional().default(''),
  business_type: z.string().trim().max(80).optional().default(''),
  services_tagline: z.string().trim().max(120).optional().default(''),
  audience_tagline: z.string().trim().max(60).optional().default(''),
  owner_name: z.string().trim().max(80).optional().default(''),
  phone: z.string().trim().max(40).optional().default(''),
  instagram: z.string().trim().max(80).optional().default(''),
  address: z.string().trim().max(300).optional().default(''),
  invoice_footer: z.string().trim().max(400).optional().default(''),
  currency_code: z.string().trim().min(2).max(6).optional().default('INR'),
  currency_symbol: z.string().trim().min(1).max(6).optional().default('₹'),
  logo_data_url: safeLogoUrlSchema.optional().default(''),
});

export function parsePositiveId(raw: string): number | null {
  if (!/^\d+$/.test(raw)) return null;
  const num = Number.parseInt(raw, 10);
  return Number.isSafeInteger(num) && num > 0 ? num : null;
}
