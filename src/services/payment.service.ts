import { apiClient } from '../utils/api';
import type { Invoice, PaymentMethod, PaymentRecord } from '../types';

export const paymentService = {
  async list(invoiceId?: number): Promise<PaymentRecord[]> {
    const { data } = await apiClient.get<PaymentRecord[]>('/api/payments', {
      params: invoiceId ? { invoice_id: invoiceId } : undefined,
    });
    return data;
  },
  async record(
    payload: {
      invoice_id: number;
      amount_paise: number;
      method: PaymentMethod;
      payment_date: string;
      notes?: string;
    },
    idempotencyKey?: string,
  ): Promise<{ invoice: Invoice; payment_id: number }> {
    const { data } = await apiClient.post<{ invoice: Invoice; payment_id: number }>(
      '/api/payments',
      { ...payload, ...(idempotencyKey ? { idempotency_key: idempotencyKey } : {}) },
      idempotencyKey ? { headers: { 'Idempotency-Key': idempotencyKey } } : undefined,
    );
    return data;
  },
};
