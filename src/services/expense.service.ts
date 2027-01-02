import { apiClient } from '../utils/api';
import type { Expense, ExpenseCategory } from '../types';

export const expenseService = {
  async list(params?: {
    from?: string;
    to?: string;
    category?: 'All' | ExpenseCategory;
  }): Promise<Expense[]> {
    const { data } = await apiClient.get<Expense[]>('/api/expenses', { params });
    return data;
  },
  async create(payload: {
    title: string;
    category: ExpenseCategory;
    amount_paise: number;
    expense_date: string;
    description?: string;
  }): Promise<Expense> {
    const { data } = await apiClient.post<Expense>('/api/expenses', payload);
    return data;
  },
  async update(
    id: number,
    payload: {
      title: string;
      category: ExpenseCategory;
      amount_paise: number;
      expense_date: string;
      description?: string;
    },
  ): Promise<Expense> {
    const { data } = await apiClient.put<Expense>(`/api/expenses/${id}`, payload);
    return data;
  },
  async remove(id: number): Promise<void> {
    await apiClient.delete(`/api/expenses/${id}`);
  },
};
