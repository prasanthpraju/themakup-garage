export type ServiceCategory = 'Hair' | 'Skin' | 'Makeup' | 'Nails';
export type ServiceStatus = 'active' | 'inactive';

export type PaymentMethod = 'Cash' | 'UPI' | 'Card' | 'Bank Transfer';
export type PaymentStatus = 'Paid' | 'Partial' | 'Unpaid';

export type ExpenseCategory =
  | 'Rent'
  | 'Electricity'
  | 'Products'
  | 'Salary'
  | 'Maintenance'
  | 'Other';

export interface AuthUser {
  id: number;
  username: string;
  displayName: string;
}

export interface AuthStatus {
  authenticated: boolean;
  needsSetup: boolean;
  envAuthEnabled: boolean;
  user: AuthUser | null;
}

export interface SalonSettings {
  salon_name: string;
  brand_tagline: string;
  business_type: string;
  services_tagline: string;
  audience_tagline: string;
  owner_name: string;
  phone: string;
  instagram: string;
  address: string;
  invoice_footer: string;
  currency_code: string;
  currency_symbol: string;
  logo_data_url: string;
  updated_at?: string;
}

export interface ServiceItem {
  id: number;
  name: string;
  category: ServiceCategory;
  description: string;
  price_paise: number;
  status: ServiceStatus;
  created_at: string;
  updated_at: string;
}

export interface Customer {
  id: number;
  name: string;
  phone: string;
  email: string;
  address: string;
  notes: string;
  created_at: string;
  updated_at: string;
  bill_count?: number;
  total_spent_paise?: number;
}

export interface InvoiceItem {
  id?: number;
  invoice_id?: number;
  service_id: number | null;
  service_name: string;
  category: string;
  quantity: number;
  unit_price_paise: number;
  line_total_paise: number;
}

export interface PaymentRecord {
  id: number;
  invoice_id: number;
  amount_paise: number;
  method: PaymentMethod;
  payment_date: string;
  notes: string;
  created_at: string;
  invoice_number?: string;
  customer_name?: string;
}

export interface Invoice {
  id: number;
  invoice_number: string;
  invoice_date: string;
  customer_id: number | null;
  customer_name: string;
  customer_phone: string;
  subtotal_paise: number;
  discount_paise: number;
  total_paise: number;
  amount_paid_paise: number;
  balance_paise: number;
  payment_method: PaymentMethod;
  payment_status: PaymentStatus;
  notes: string;
  created_at: string;
  updated_at: string;
  items?: InvoiceItem[];
  payments?: PaymentRecord[];
}

export interface CustomerDetail extends Customer {
  invoices: Invoice[];
  total_billed_paise: number;
  total_paid_paise: number;
  total_balance_paise: number;
}

export interface Expense {
  id: number;
  title: string;
  category: ExpenseCategory;
  amount_paise: number;
  expense_date: string;
  description: string;
  created_at: string;
  updated_at: string;
}

export interface DashboardData {
  summary: {
    today_sales_paise: number;
    today_collected_paise: number;
    today_bills_count: number;
    total_customers: number;
    month_revenue_paise: number;
    month_collected_paise: number;
    today_expenses_paise: number;
    month_expenses_paise: number;
    pending_balance_paise: number;
  };
  recent_invoices: Invoice[];
  recent_customers: Customer[];
  monthly_sales: Array<{
    month: string;
    label: string;
    sales_paise: number;
    collected_paise: number;
    expenses_paise: number;
    bills: number;
  }>;
  payment_summary: Array<{
    method: PaymentMethod;
    amount_paise: number;
    count: number;
  }>;
}

export interface ReportsData {
  range: {
    from: string;
    to: string;
  };
  summary: {
    daily_sales_paise: number;
    weekly_sales_paise: number;
    monthly_sales_paise: number;
    range_billed_paise: number;
    range_paid_revenue_paise: number;
    range_expenses_paise: number;
    outstanding_payments_paise?: number;
    net_income_paise: number;
    invoice_count: number;
  };
  daily_series: Array<{
    date: string;
    label: string;
    sales_paise: number;
    paid_paise: number;
    expenses_paise: number;
  }>;
  popular_services: Array<{
    service_name: string;
    category: string;
    quantity: number;
    revenue_paise: number;
  }>;
  customer_billing: Array<{
    customer_name: string;
    customer_phone: string;
    bill_count: number;
    total_billed_paise: number;
    total_paid_paise: number;
    balance_paise: number;
  }>;
  sales_records: Invoice[];
  expense_records: Expense[];
}

export type PageRoute =
  | 'dashboard'
  | 'billing'
  | 'history'
  | 'invoice'
  | 'services'
  | 'customers'
  | 'expenses'
  | 'reports'
  | 'settings';
