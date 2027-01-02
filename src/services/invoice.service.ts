import { apiClient } from '../utils/api';
import type { Invoice, PaymentMethod, PaymentStatus } from '../types';

export interface CreateInvoicePayload {
  invoice_date: string;
  customer_id: number | null;
  customer_name: string;
  customer_phone: string;
  items: Array<{
    service_id: number | null;
    quantity: number;
  }>;
  discount_paise: number;
  payment_method: PaymentMethod;
  payment_status: PaymentStatus;
  amount_paid_paise: number;
  notes?: string;
}

export const invoiceService = {
  async list(params?: {
    search?: string;
    status?: string;
    from?: string;
    to?: string;
  }): Promise<Invoice[]> {
    const { data } = await apiClient.get<Invoice[]>('/api/invoices', { params });
    return data;
  },
  async getById(id: number): Promise<Invoice> {
    const { data } = await apiClient.get<Invoice>(`/api/invoices/${id}`);
    return data;
  },
  async create(payload: CreateInvoicePayload): Promise<Invoice> {
    const { data } = await apiClient.post<Invoice>('/api/invoices', payload);
    return data;
  },
  async update(
    id: number,
    payload: Partial<Omit<CreateInvoicePayload, 'payment_status' | 'amount_paid_paise'>>,
  ): Promise<Invoice> {
    const { data } = await apiClient.put<Invoice>(`/api/invoices/${id}`, payload);
    return data;
  },
};
