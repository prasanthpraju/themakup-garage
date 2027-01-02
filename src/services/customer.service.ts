import { apiClient } from '../utils/api';
import type { Customer, Invoice } from '../types';

export interface CustomerDetail extends Customer {
  invoices: Invoice[];
  total_billed_paise: number;
  total_paid_paise: number;
  total_balance_paise: number;
}

export const customerService = {
  async list(search?: string): Promise<Customer[]> {
    const { data } = await apiClient.get<Customer[]>('/api/customers', {
      params: search ? { search } : undefined,
    });
    return data;
  },
  async getById(id: number): Promise<CustomerDetail> {
    const { data } = await apiClient.get<CustomerDetail>(`/api/customers/${id}`);
    return data;
  },
  async create(payload: {
    name: string;
    phone: string;
    email?: string;
    address?: string;
    notes?: string;
  }): Promise<Customer> {
    const { data } = await apiClient.post<Customer>('/api/customers', payload);
    return data;
  },
  async update(
    id: number,
    payload: {
      name: string;
      phone: string;
      email?: string;
      address?: string;
      notes?: string;
    },
  ): Promise<Customer> {
    const { data } = await apiClient.put<Customer>(`/api/customers/${id}`, payload);
    return data;
  },
  async remove(id: number): Promise<void> {
    await apiClient.delete(`/api/customers/${id}`);
  },
};
